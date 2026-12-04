/**
 * Team search: given one to three awakeners, try every legal way to fill the remaining slots and rank the results.
 * The pool is small (dozens of awakeners), so an exhaustive search is exact and still fast enough for a phone.
 */
import type { Context, EngineData, PartnerResult, SearchOptions, SearchResult, TeamResult } from './types.ts';
import { MODES, bestCarry, bitCount4, carryValue, explainTeam, fitOf, leadsByDefault, prepare, type Prepared } from './score.ts';

interface Hit {
  team: number[];
  carry: number;
  score: number;
}

export interface SearchProblem {
  message: string;
}

/** Why a set of locked awakeners cannot form a team, or undefined when it can. */
export function lockProblem(P: Prepared, locked: number[]): string | undefined {
  let mask = 0;
  const groups = new Set<number>();
  for (const i of locked) {
    mask |= 1 << (P.realm[i] as number);
    const group = P.group[i] as number;
    if (group >= 0) {
      if (groups.has(group)) return 'These two are the same character and cannot share a team.';
      groups.add(group);
    }
  }
  if (bitCount4(mask) > 2) return 'A team can hold at most two realms.';
  return undefined;
}

export function findTeamsPrepared(P: Prepared, options: Omit<SearchOptions, 'ctx'>): SearchResult & { problem?: string } {
  const limit = options.limit ?? 5;
  const locked = [...new Set(options.locked)].map((slug) => P.index.get(slug)).filter((i): i is number => i !== undefined);
  if (locked.length === 0 || locked.length > 4) return { teams: [], partners: [], evaluated: 0, problem: 'Pick at least one awakener.' };
  const problem = lockProblem(P, locked);
  if (problem) return { teams: [], partners: [], evaluated: 0, problem };
  const forced = options.carry !== undefined ? P.index.get(options.carry) : undefined;
  const forcedCarry = forced !== undefined && locked.includes(forced) ? forced : undefined;

  let lockedMask = 0;
  const lockedGroups = new Set<number>();
  for (const i of locked) {
    lockedMask |= 1 << (P.realm[i] as number);
    if ((P.group[i] as number) >= 0) lockedGroups.add(P.group[i] as number);
  }
  const pool = options.pool ? new Set(options.pool) : undefined;
  const excluded = new Set(options.exclude ?? []);
  const candidates: number[] = [];
  for (let i = 0; i < P.n; i += 1) {
    const slug = (P.units[i] as { slug: string }).slug;
    if (locked.includes(i) || excluded.has(slug)) continue;
    if (pool && !pool.has(slug)) continue;
    if ((P.group[i] as number) >= 0 && lockedGroups.has(P.group[i] as number)) continue;
    if (bitCount4(lockedMask | (1 << (P.realm[i] as number))) > 2) continue;
    candidates.push(i);
  }

  const free = 4 - locked.length;
  const keep = 400;
  let hits: Hit[] = [];
  let floor = -Infinity;
  const bestWith = new Float64Array(P.n).fill(-Infinity);
  const bestTeamWith = new Map<number, Hit>();
  // The best few scores per partner, highest first, to rank partners by more than one lucky team.
  const TOP = 6;
  const topWith = new Float64Array(P.n * TOP).fill(-Infinity);
  let evaluated = 0;
  const team = [...locked, 0, 0, 0].slice(0, 4);

  const consider = () => {
    evaluated += 1;
    const { carry, score } = bestCarry(P, team, forcedCarry);
    for (let k = locked.length; k < 4; k += 1) {
      const member = team[k] as number;
      if (score > (bestWith[member] as number)) {
        bestWith[member] = score;
        bestTeamWith.set(member, { team: [...team], carry, score });
      }
      const base = member * TOP;
      if (score > (topWith[base + TOP - 1] as number)) {
        let at = base + TOP - 1;
        while (at > base && (topWith[at - 1] as number) < score) {
          topWith[at] = topWith[at - 1] as number;
          at -= 1;
        }
        topWith[at] = score;
      }
    }
    if (score > floor || hits.length < keep) {
      hits.push({ team: [...team], carry, score });
      if (hits.length >= keep * 2) {
        hits.sort((a, b) => b.score - a.score);
        hits.length = keep;
        floor = (hits[keep - 1] as Hit).score;
      }
    }
  };

  const walk = (slot: number, start: number, mask: number, groups: number) => {
    if (slot === 4) {
      consider();
      return;
    }
    for (let k = start; k < candidates.length; k += 1) {
      const i = candidates[k] as number;
      const nextMask = mask | (1 << (P.realm[i] as number));
      if (bitCount4(nextMask) > 2) continue;
      const group = P.group[i] as number;
      // Exclusive groups are few, so a bit set is enough.
      if (group >= 0 && groups & (1 << group)) continue;
      team[slot] = i;
      walk(slot + 1, k + 1, nextMask, group >= 0 ? groups | (1 << group) : groups);
    }
  };
  if (free === 0) consider();
  else walk(locked.length, 0, lockedMask, 0);

  hits.sort((a, b) => b.score - a.score);
  const slugOf = (i: number) => (P.units[i] as { slug: string }).slug;
  const toResult = (hit: Hit): TeamResult => {
    const { breakdown } = explainTeam(P, hit.team, hit.carry);
    return { members: hit.team.map(slugOf), carry: slugOf(hit.carry), score: hit.score, fit: fitOf(P, hit.score), breakdown };
  };

  // Keep teams that differ from each other by at least two members, so the list shows real alternatives.
  const chosen: Hit[] = [];
  const minDifferent = free >= 2 ? 2 : 1;
  for (const hit of hits) {
    if (chosen.length >= limit) break;
    const distinct = chosen.every((other) => hit.team.filter((member) => !other.team.includes(member)).length >= minDifferent);
    if (distinct) chosen.push(hit);
  }
  for (const hit of hits) {
    if (chosen.length >= limit) break;
    if (!chosen.includes(hit)) chosen.push(hit);
  }
  chosen.sort((a, b) => b.score - a.score);

  const top = hits[0]?.score ?? 0;
  const partners: PartnerResult[] = [];
  for (const [member, hit] of bestTeamWith) {
    const { breakdown } = explainTeam(P, hit.team, hit.carry);
    const slug = slugOf(member);
    let sum = 0;
    let count = 0;
    for (let k = 0; k < TOP; k += 1) {
      const value = topWith[member * TOP + k] as number;
      if (value === -Infinity) break;
      sum += value;
      count += 1;
    }
    partners.push({
      slug,
      value: count ? sum / count : hit.score,
      score: hit.score,
      fit: fitOf(P, hit.score),
      gap: Math.max(0, top - hit.score),
      team: hit.team.map(slugOf),
      carry: slugOf(hit.carry),
      reasons: breakdown.reasons[slug] ?? [],
    });
  }
  partners.sort((a, b) => b.value - a.value || b.score - a.score);

  return { teams: chosen.map(toResult), partners, evaluated };
}

/** The highest score any legal team reaches in this situation. Slow (every team is scored), so it runs at calibration time only. */
export function bestPossibleScore(data: EngineData, ctx: Context): { score: number; members: string[]; carry: string } {
  const P = prepare(data, ctx);
  const team = [0, 0, 0, 0];
  let best = -Infinity;
  let bestTeam: number[] = [];
  let bestLead = 0;
  const walk = (slot: number, start: number, mask: number, groups: number) => {
    if (slot === 4) {
      const { carry, score } = bestCarry(P, team);
      if (score > best) {
        best = score;
        bestTeam = [...team];
        bestLead = carry;
      }
      return;
    }
    for (let i = start; i < P.n; i += 1) {
      const nextMask = mask | (1 << (P.realm[i] as number));
      if (bitCount4(nextMask) > 2) continue;
      const group = P.group[i] as number;
      if (group >= 0 && groups & (1 << group)) continue;
      team[slot] = i;
      walk(slot + 1, i + 1, nextMask, group >= 0 ? groups | (1 << group) : groups);
    }
  };
  walk(0, 0, 0, 0);
  const slugOf = (i: number) => (P.units[i] as { slug: string }).slug;
  return { score: best, members: bestTeam.map(slugOf), carry: slugOf(bestLead) };
}

/**
 * Which of the picked awakeners should be the team's damage dealer when the player has not said.
 * Damage dealers lead their own team. Supports return undefined, and the search then picks the best damage dealer for them.
 */
export function defaultLead(data: EngineData, locked: string[], ctx: Context): string | undefined {
  const column = MODES[ctx.mode].column;
  let best: string | undefined;
  let bestValue = -Infinity;
  for (const slug of locked) {
    const unit = data.units.find((item) => item.slug === slug);
    if (!unit || !leadsByDefault(unit, ctx)) continue;
    const value = carryValue(unit, ctx, column) ?? 0;
    if (value > bestValue) {
      bestValue = value;
      best = slug;
    }
  }
  return best;
}

export function findTeams(data: EngineData, options: SearchOptions): SearchResult & { problem?: string } {
  return findTeamsPrepared(prepare(data, options.ctx), options);
}

/** Scores and explains one fixed team. */
export function rateTeam(data: EngineData, members: string[], ctx: Context, carry?: string): TeamResult | undefined {
  const P = prepare(data, ctx);
  const team = members.map((slug) => P.index.get(slug)).filter((i): i is number => i !== undefined);
  if (team.length !== 4) return undefined;
  const forced = carry !== undefined ? P.index.get(carry) : undefined;
  const best = bestCarry(P, team, forced);
  const { breakdown } = explainTeam(P, team, best.carry);
  const slugOf = (i: number) => (P.units[i] as { slug: string }).slug;
  return { members: team.map(slugOf), carry: slugOf(best.carry), score: best.score, fit: fitOf(P, best.score), breakdown };
}

export interface PlanOptions {
  /** Awakeners the player can use. Defaults to everyone. */
  pool?: string[];
  /** How many teams to build. */
  teams: number;
  ctx: Context;
  /** Damage dealers to build around, in order. Missing entries are picked automatically. */
  carries?: string[];
}

/**
 * Builds several teams that share no awakener, strongest damage dealer first.
 * Greedy on purpose: the first team gets the best supports, which is how players staff multi-team modes.
 */
export function planTeams(data: EngineData, options: PlanOptions): TeamResult[] {
  const P = prepare(data, options.ctx);
  const available = new Set(options.pool ?? data.units.map((unit) => unit.slug));
  const out: TeamResult[] = [];
  const wanted = [...(options.carries ?? [])];
  for (let round = 0; round < options.teams; round += 1) {
    let anchor = wanted.shift();
    while (anchor !== undefined && !available.has(anchor)) anchor = wanted.shift();
    if (anchor === undefined) {
      let best = -Infinity;
      for (const slug of available) {
        const i = P.index.get(slug);
        if (i === undefined || !P.canCarry[i]) continue;
        const value = (P.carryVal[i] as number) + (P.auto[i] as number) * (options.ctx.auto ? 0.3 : 0);
        if (value > best) {
          best = value;
          anchor = slug;
        }
      }
    }
    if (anchor === undefined) break;
    const result = findTeamsPrepared(P, { locked: [anchor], pool: [...available], carry: anchor, limit: 1 });
    const team = result.teams[0];
    if (!team) {
      available.delete(anchor);
      continue;
    }
    out.push(team);
    for (const slug of team.members) {
      available.delete(slug);
      // The same character cannot appear twice across the plan either.
      for (const group of data.rules.exclusive) if (group.includes(slug)) for (const other of group) available.delete(other);
    }
  }
  return out;
}
