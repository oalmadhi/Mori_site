/** Engine searches that pages run at build time. Results are cached, since several pages ask the same question. */
import { findTeamsPrepared } from '../engine/recommend.ts';
import { MODES, carryValue, prepare, type Prepared } from '../engine/score.ts';
import type { Context, ModeId, TeamResult } from '../engine/types.ts';
import { engineData } from './engine-data';

export const FREE_POOL = engineData.units
  .filter((unit) => unit.availability === 'PERMANENT' || unit.availability === 'WELFARE')
  .map((unit) => unit.slug);

/** The usual situation for a mode: Astral Reign rules for D-Tide and raids, Faded Legacy elsewhere, low investment. */
export function modeContext(mode: ModeId, auto = false): Context {
  return { mode, auto, ruleset: mode === 'endgame' || mode === 'boss' ? 'astral' : 'faded', invest: 'low' };
}

const preparedCache = new Map<string, Prepared>();
function prepared(ctx: Context): Prepared {
  const key = JSON.stringify(ctx);
  let hit = preparedCache.get(key);
  if (!hit) {
    hit = prepare(engineData, ctx);
    preparedCache.set(key, hit);
  }
  return hit;
}

const leadCache = new Map<string, TeamResult[]>();

/** The best team for every Awakener who can lead one, strongest first. */
export function bestTeamPerLead(mode: ModeId, options: { auto?: boolean; freeOnly?: boolean } = {}): TeamResult[] {
  const auto = options.auto ?? false;
  const freeOnly = options.freeOnly ?? false;
  const key = `${mode}|${auto}|${freeOnly}`;
  const cached = leadCache.get(key);
  if (cached) return cached;
  const ctx = modeContext(mode, auto);
  const P = prepared(ctx);
  const pool = freeOnly ? FREE_POOL : undefined;
  const rows: TeamResult[] = [];
  for (const unit of engineData.units) {
    if (pool && !pool.includes(unit.slug)) continue;
    if (carryValue(unit, ctx, MODES[mode].column) === undefined) continue;
    const team = findTeamsPrepared(P, { locked: [unit.slug], carry: unit.slug, pool, limit: 1 }).teams[0];
    if (team) rows.push(team);
  }
  rows.sort((a, b) => b.score - a.score);
  leadCache.set(key, rows);
  return rows;
}

const unitCache = new Map<string, TeamResult | undefined>();

/** The best team that includes one Awakener. Damage dealers lead it, supports get the best damage dealer for them. */
export function bestTeamFor(slug: string, mode: ModeId, options: { auto?: boolean; freeOnly?: boolean; lead?: string } = {}): TeamResult | undefined {
  const auto = options.auto ?? false;
  const freeOnly = options.freeOnly ?? false;
  const key = `${slug}|${mode}|${auto}|${freeOnly}|${options.lead ?? ''}`;
  if (unitCache.has(key)) return unitCache.get(key);
  const pool = freeOnly ? [...new Set([...FREE_POOL, slug])] : undefined;
  const team = findTeamsPrepared(prepared(modeContext(mode, auto)), { locked: [slug], carry: options.lead, pool, limit: 1 }).teams[0];
  unitCache.set(key, team);
  return team;
}

/** Builder link with a team loaded. */
export function builderLink(team: TeamResult, mode: ModeId, auto = false): string {
  const members = [team.carry, ...team.members.filter((slug) => slug !== team.carry)];
  return `/builder/?a=${members.join(',')}${mode !== 'story' ? `&m=${mode}` : ''}${auto ? '&auto=1' : ''}&c=${team.carry}`;
}
