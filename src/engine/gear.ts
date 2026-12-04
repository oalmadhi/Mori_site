/**
 * Gear for a finished team: two wheels and a covenant set per awakener, plus the team's posse.
 *
 * Per-awakener picks start from the community builds in the open data. The engine then applies the rules that only
 * show up at team level: each wheel exists once, "Team Unique" sets work for one wielder per team, the team needs a
 * Keyflare plan, and the posse should cover what the four kits leave open.
 */
import type {
  Context,
  EngineBuild,
  EngineCovenant,
  EngineData,
  EnginePosse,
  EngineUnit,
  EngineWheel,
  Mechanic,
  NeedStatus,
  TeamResult,
} from './types.ts';
import { MECHANIC_LABEL, vulnerableBenefit } from './mechanics.ts';

export interface GearPick {
  id: string;
  why: string;
}

export type Job = 'carry' | 'keyflare' | 'support';

export interface MemberGear {
  slug: string;
  job: Job;
  /** Label of the community build the picks come from, when there is one. */
  build?: string;
  wheels: GearPick[];
  /** SR or free alternatives, when they differ from the main picks. */
  budget: GearPick[];
  covenant?: GearPick;
  covenantAlt?: GearPick;
  mainstats: string[];
  substats: string[][];
  notes: string[];
}

export interface TeamGear {
  members: MemberGear[];
  posse?: GearPick;
  posseAlts: GearPick[];
  keyflare: { plan: 'realm' | 'kit' | 'gear'; who?: string; text: string };
  /** R wheels worth slotting on supports for Faded Legacy exploration. */
  exploration: GearPick[];
  notes: string[];
}

export interface GearOptions {
  ctx: Context;
  /** Wheels and posses already taken by other teams of the same plan. */
  usedWheels?: Set<string>;
  usedPosses?: Set<string>;
}

const TIER_WHY: Record<string, string> = {
  BIS_SSR: 'Best SSR in the community build',
  ALT_SSR: 'Alternative SSR',
  BIS_SR: 'Best SR',
  GOOD: 'Also good',
};

interface Lookup {
  unit: Map<string, EngineUnit>;
  wheel: Map<string, EngineWheel>;
  covenant: Map<string, EngineCovenant>;
  covenantBySlug: Map<string, EngineCovenant>;
  posse: Map<string, EnginePosse>;
  /** Wheels ranked by how many builds use them, per job. */
  popular: Record<'carry' | 'support', string[]>;
  keyflareWheels: string[];
}

const lookups = new WeakMap<EngineData, Lookup>();

function lookup(data: EngineData): Lookup {
  const cached = lookups.get(data);
  if (cached) return cached;
  const wheel = new Map(data.wheels.map((item) => [item.id, item]));
  const count: Record<'carry' | 'support', Map<string, number>> = { carry: new Map(), support: new Map() };
  for (const unit of data.units) {
    for (const build of unit.builds) {
      const job = build.kind === 'carry' || (build.kind === 'any' && unit.roles[0] === 'carry') ? 'carry' : 'support';
      build.wheels.forEach((group, groupIndex) => {
        for (const id of group.ids) {
          // Signature wheels are great for their owner and often nobody else.
          if (wheel.get(id)?.owner) continue;
          count[job].set(id, (count[job].get(id) ?? 0) + (4 - Math.min(3, groupIndex)));
        }
      });
    }
  }
  const ranked = (map: Map<string, number>) => [...map.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const rarityRank = { SSR: 0, SR: 1, R: 2, N: 3 } as Record<string, number>;
  const keyflareWheels = data.wheels
    .filter((item) => item.mainstat === 'KEYFLARE_REGEN' && (item.rarity === 'SSR' || item.rarity === 'SR') && !item.owner)
    .sort(
      (a, b) =>
        (b.tags.keyflare ?? 0) - (a.tags.keyflare ?? 0) || (rarityRank[a.rarity] ?? 9) - (rarityRank[b.rarity] ?? 9) || a.name.localeCompare(b.name),
    )
    .map((item) => item.id);
  const made: Lookup = {
    unit: new Map(data.units.map((item) => [item.slug, item])),
    wheel,
    covenant: new Map(data.covenants.map((item) => [item.id, item])),
    covenantBySlug: new Map(data.covenants.map((item) => [item.slug, item])),
    posse: new Map(data.posses.map((item) => [item.id, item])),
    popular: { carry: ranked(count.carry), support: ranked(count.support) },
    keyflareWheels,
  };
  lookups.set(data, made);
  return made;
}

function pickBuild(unit: EngineUnit, job: Job): EngineBuild | undefined {
  const wanted = job === 'carry' ? 'carry' : 'support';
  return unit.builds.find((build) => build.kind === wanted) ?? unit.builds.find((build) => build.kind === 'any') ?? unit.builds[0];
}

const isBudget = (wheel: EngineWheel | undefined) => !!wheel && (wheel.rarity === 'SR' || wheel.availability === 'WELFARE');

interface Candidate {
  id: string;
  why: string;
}

function wheelCandidates(L: Lookup, unit: EngineUnit, job: Job, build: EngineBuild | undefined, lifeDrain: boolean): Candidate[] {
  const out: Candidate[] = [];
  const seen = new Set<string>();
  const add = (id: string, why: string) => {
    if (seen.has(id) || !L.wheel.has(id)) return;
    seen.add(id);
    out.push({ id, why });
  };
  if (job === 'keyflare') {
    // Keep a wheel made for this unit, then chase the Keyflare Regen main stat, ideally on a wheel that also makes Keyflare.
    const own = (build?.wheels ?? []).flatMap((group) => group.ids).find((id) => L.wheel.get(id)?.owner === unit.slug);
    if (own) add(own, `Made for ${unit.name}`);
    for (const group of build?.wheels ?? []) {
      for (const id of group.ids) if (L.wheel.get(id)?.mainstat === 'KEYFLARE_REGEN') add(id, `Keyflare Regen main stat. ${TIER_WHY[group.tier] ?? ''}`.trim());
    }
    for (const id of L.keyflareWheels) {
      add(id, lifeDrain ? 'Keyflare Regen main stat, which Life Drain scales with' : 'Keyflare Regen main stat for more Posse uses');
    }
  }
  // Without a community build, the wheels made for the unit are the safest start.
  if (!build) for (const id of unit.sigWheels) add(id, `Made for ${unit.name}`);
  for (const group of build?.wheels ?? []) {
    for (const id of group.ids) add(id, L.wheel.get(id)?.owner === unit.slug ? `Made for ${unit.name}. ${TIER_WHY[group.tier] ?? ''}`.trim() : (TIER_WHY[group.tier] ?? 'Community pick'));
  }
  const generic = job === 'carry' ? L.popular.carry : L.popular.support;
  for (const id of generic.slice(0, 12)) add(id, job === 'carry' ? 'Popular damage wheel across builds' : 'Popular support wheel across builds');
  return out;
}

function covenantCandidates(L: Lookup, build: EngineBuild | undefined, job: Job, lifeDrain: boolean, unit: EngineUnit): Candidate[] {
  const out: Candidate[] = [];
  const add = (id: string | undefined, why: string) => {
    if (id && L.covenant.has(id) && !out.some((item) => item.id === id)) out.push({ id, why });
  };
  if (job === 'keyflare' && lifeDrain) add(L.covenantBySlug.get('life-drain')?.id, 'Turns Keyflare Regen into Keyflare every turn');
  (build?.covenants ?? []).forEach((id, index) => add(id, index === 0 ? 'First choice in the community build' : 'Listed in the community build'));
  const passive = unit.dmg.profile.some((trait) => trait === 'poison' || trait === 'counter');
  if (job === 'carry') {
    add(L.covenantBySlug.get('steppenwolf')?.id, passive ? 'More Poison and Counter, and it is not Team Unique' : '+20% Base DMG, and it is not Team Unique');
    add(L.covenantBySlug.get('crimson-pulse')?.id, 'Crit Rate after every Posse');
  } else {
    add(L.covenantBySlug.get('burial-grounds-sighs')?.id, 'Safe default for supports: Death Resistance and Aliemus');
    add(L.covenantBySlug.get('cursed-rabbit')?.id, 'More shields and healing');
  }
  return out;
}

function genericStats(unit: EngineUnit, job: Job): { mainstats: string[]; substats: string[][] } {
  if (job === 'keyflare') return { mainstats: ['KEYFLARE_REGEN'], substats: [['KEYFLARE_REGEN'], ['ALIEMUS_REGEN']] };
  if (job === 'carry') {
    const passive = unit.dmg.profile.some((trait) => trait === 'poison' || trait === 'counter') && !unit.dmg.profile.includes('crit');
    return passive
      ? { mainstats: ['DMG_AMP', 'REALM_MASTERY'], substats: [['DMG_AMP'], ['REALM_MASTERY'], ['KEYFLARE_REGEN']] }
      : { mainstats: ['CRIT_RATE', 'CRIT_DMG'], substats: [['CRIT_RATE'], ['CRIT_DMG'], ['DMG_AMP']] };
  }
  return { mainstats: ['KEYFLARE_REGEN', 'ALIEMUS_REGEN'], substats: [['KEYFLARE_REGEN'], ['ALIEMUS_REGEN'], ['DMG_AMP']] };
}

function needLevel(needs: NeedStatus[], key: NeedStatus['key']): number {
  return needs.find((need) => need.key === key)?.level ?? 1;
}

function ownerBonus(posse: EnginePosse, owner: EngineUnit): string {
  // Posse texts end with a line that only applies to the owner: "Vortice: she performs her Pursuit".
  const at = posse.text.lastIndexOf(`${owner.name}:`);
  if (at === -1) return `${owner.name}'s own Posse, with a bonus when ${owner.name} is on the team`;
  const bonus = posse.text
    .slice(at + owner.name.length + 1)
    .split(' / ')[0]
    ?.trim()
    .replace(/\.$/, '');
  return bonus ? `${owner.name}'s own Posse. Bonus: ${bonus}` : `${owner.name}'s own Posse`;
}

function choosePosse(data: EngineData, team: TeamResult, units: EngineUnit[], carry: EngineUnit, taken: Set<string> | undefined) {
  const needs = team.breakdown.needs;
  const realms = new Set(units.map((unit) => unit.realm as string));
  const vulnGap = (1 - needLevel(needs, 'vulnerable')) * vulnerableBenefit(carry.dmg);
  const weakGap = carry.avoids.includes('weakness') ? 0 : 1 - needLevel(needs, 'weakness');
  const sustainGap = 1 - needLevel(needs, 'sustain');
  const flowGap = 1 - needLevel(needs, 'resources');
  const exaltCarry = carry.dmg.source === 'exalt' || carry.dmg.source === 'mixed';
  const ranked = data.posses
    .filter((posse) => !taken?.has(posse.id))
    .map((posse) => {
      const tags = posse.tags;
      const parts: { why: string; value: number }[] = [];
      const owner = posse.owner ? units.find((unit) => unit.slug === posse.owner) : undefined;
      if (owner) parts.push({ why: ownerBonus(posse, owner), value: owner.slug === carry.slug ? 7 : 3.5 });
      const debuffs = (tags.vulnerable ? vulnGap * 6 : 0) + (tags.weakness ? weakGap * 4 : 0);
      if (debuffs > 0.5) {
        const names = [tags.vulnerable && vulnGap > 0.2 ? 'Vulnerable' : '', tags.weakness && weakGap > 0.2 ? 'Weakness' : ''].filter(Boolean);
        parts.push({ why: `Adds the ${names.join(' and ') || 'debuffs'} this team is missing`, value: debuffs });
      }
      const sustain = ((tags.shield ?? 0) + (tags.heal ?? 0) > 0 ? 1 : 0) * sustainGap * 6;
      if (sustain > 0.5) parts.push({ why: 'Extra shields or healing where the team is thin', value: sustain });
      const aliemus = (tags.aliemus ?? 0) * (exaltCarry ? 1.6 : 0.9) * (0.6 + flowGap * 0.6);
      if (aliemus > 0) parts.push({ why: exaltCarry ? `Aliemus on demand, so ${carry.name} Exalts more often` : 'Aliemus on demand for more Exalts', value: aliemus });
      const energy = ((tags.arithmetica ?? 0) * 1.4 + (tags.draw ?? 0) * 0.8) * (exaltCarry ? 0.6 : 1) * (0.6 + flowGap * 0.6);
      if (energy > 0) parts.push({ why: tags.arithmetica ? 'Extra Arithmetica for bigger turns' : 'Extra cards in hand', value: energy });
      let fit = 0;
      const fitNames: string[] = [];
      for (const [id, importance] of Object.entries(carry.wants) as [Mechanic, number][]) {
        if (id === 'vulnerable' || id === 'weakness' || id === 'aliemus' || id === 'arithmetica' || id === 'draw') continue;
        const strength = tags[id] ?? 0;
        if (strength > 0) {
          fit += importance * strength * 0.6;
          fitNames.push(MECHANIC_LABEL[id]);
        }
      }
      if (fit > 0) parts.push({ why: `Feeds ${carry.name}'s kit: ${fitNames.join(', ').toLowerCase()}`, value: fit });
      let score = parts.reduce((sum, part) => sum + part.value, 0);
      // A realm posse keeps its extra clause only when that realm is on the team.
      if (['CHAOS', 'AEQUOR', 'CARO', 'ULTRA'].includes(posse.realm) && !realms.has(posse.realm) && !owner) score -= 2;
      parts.sort((a, b) => b.value - a.value);
      return { id: posse.id, score, why: parts[0]?.why ?? 'General-purpose pick' };
    })
    .sort((a, b) => b.score - a.score);
  return ranked;
}

export function assignGear(data: EngineData, team: TeamResult, options: GearOptions): TeamGear {
  const L = lookup(data);
  const { ctx } = options;
  const units = team.members.map((slug) => L.unit.get(slug)).filter((unit): unit is EngineUnit => !!unit);
  const carry = units.find((unit) => unit.slug === team.carry) ?? (units[0] as EngineUnit);
  const notes: string[] = [];

  // Keyflare plan.
  const primordia = units.some((unit) => unit.realm === 'CHAOS' && unit.divine);
  const pureChaos = units.every((unit) => unit.realm === 'CHAOS');
  const hasCaro = units.some((unit) => unit.realm === 'CARO');
  const kitKeyflare = units.reduce((sum, unit) => sum + (unit.provides.keyflare ?? 0), 0);
  const supports = units.filter((unit) => unit.slug !== carry.slug);
  let keyflare: TeamGear['keyflare'];
  let bot: EngineUnit | undefined;
  if (primordia) {
    keyflare = {
      plan: 'realm',
      text: 'Primordia: Chaos starts every battle with 2,000 Keyflare and fires the Posse on your first Rouse each turn. No Keyflare gear needed.',
    };
  } else {
    const rank = (unit: EngineUnit) => {
      const build = pickBuild(unit, 'support');
      return (
        (unit.provides.keyflare ?? 0) * 2 +
        (build?.covenants.some((id) => L.covenant.get(id)?.slug === 'life-drain') ? 3 : 0) +
        (build?.mainstats?.[0] === 'KEYFLARE_REGEN' ? 1.5 : 0) -
        (unit.roles.includes('subdps') ? 2 : 0) -
        (unit.roles[0] === 'sustain' ? 1 : 0)
      );
    };
    bot = [...supports].sort((a, b) => rank(b) - rank(a))[0];
    const strongest = [...units].sort((a, b) => (b.provides.keyflare ?? 0) - (a.provides.keyflare ?? 0))[0];
    if (kitKeyflare >= 3 && strongest && (strongest.provides.keyflare ?? 0) >= 2) {
      // The kits already cover Keyflare, so nobody has to give up gear for it.
      bot = undefined;
      const also = units.filter((unit) => unit !== strongest && (unit.provides.keyflare ?? 0) >= 2).map((unit) => unit.name);
      keyflare = {
        plan: 'kit',
        who: strongest.slug,
        text: `${[strongest.name, ...also].join(' and ')} ${also.length ? 'generate' : 'generates'} Keyflare from the kit${pureChaos ? ', and a pure Chaos team adds 250 every turn' : ''}. Keyflare Regen substats on supports still bring the Posse back faster.`,
      };
    } else if (bot) {
      keyflare = {
        plan: 'gear',
        who: bot.slug,
        text: hasCaro
          ? `Nobody makes much Keyflare here. Stack Keyflare Regen on ${bot.name}'s wheels and substats. In a Caro team the Life Drain set feeds Embryo Fusion instead of Keyflare.`
          : `Nobody makes much Keyflare here. Make ${bot.name} the Keyflare source: Life Drain set plus Keyflare Regen wheels and substats.`,
      };
    } else {
      keyflare = { plan: 'gear', text: 'Add Keyflare Regen wheels to a support so the Posse comes back faster.' };
    }
  }
  const lifeDrain = !primordia && !hasCaro && keyflare.plan === 'gear';

  // Draft order: the damage dealer first, then the Keyflare source, then by support value.
  const order = [carry, ...supports.filter((unit) => unit === bot), ...supports.filter((unit) => unit !== bot)];
  const jobOf = (unit: EngineUnit): Job => (unit.slug === carry.slug ? 'carry' : unit === bot && !primordia ? 'keyflare' : 'support');

  const used = new Set(options.usedWheels ?? []);
  const gear = new Map<string, MemberGear>();
  const candidates = new Map<string, Candidate[]>();
  for (const unit of order) {
    const job = jobOf(unit);
    const build = pickBuild(unit, job);
    const stats = build?.mainstats?.length ? { mainstats: build.mainstats, substats: build.substats ?? [] } : genericStats(unit, job);
    const memberNotes: string[] = [];
    if (!unit.builds.length) memberNotes.push('No community build in the open data yet. These are general picks for the role.');
    if (unit.derived) memberNotes.push('Profile estimated automatically. Treat these picks as a starting point.');
    gear.set(unit.slug, {
      slug: unit.slug,
      job,
      build: build?.label,
      wheels: [],
      budget: [],
      mainstats: job === 'keyflare' ? ['KEYFLARE_REGEN'] : stats.mainstats,
      substats: job === 'keyflare' ? [['KEYFLARE_REGEN'], ...stats.substats.filter((group) => !group.includes('KEYFLARE_REGEN'))] : stats.substats,
      notes: memberNotes,
    });
    candidates.set(unit.slug, wheelCandidates(L, unit, job, build, lifeDrain));
  }
  // Two rounds, one wheel each, so nobody's first choice is taken by a teammate's second.
  for (let round = 0; round < 2; round += 1) {
    for (const unit of order) {
      const member = gear.get(unit.slug) as MemberGear;
      const list = candidates.get(unit.slug) ?? [];
      const pick = list.find((item) => !used.has(item.id));
      if (pick) {
        used.add(pick.id);
        member.wheels.push(pick);
      }
    }
  }
  // The easier-to-get version: free and SR wheels only, drafted the same way. A wheel a teammate already
  // has equipped is left alone, so swapping in any of these never puts one wheel on two Awakeners.
  const usedBudget = new Set(options.usedWheels ?? []);
  for (let round = 0; round < 2; round += 1) {
    for (const unit of order) {
      const member = gear.get(unit.slug) as MemberGear;
      const own = new Set(member.wheels.map((pick) => pick.id));
      const cheap = (candidates.get(unit.slug) ?? []).find(
        (item) => !usedBudget.has(item.id) && (own.has(item.id) || !used.has(item.id)) && isBudget(L.wheel.get(item.id)),
      );
      if (cheap) {
        usedBudget.add(cheap.id);
        member.budget.push({ id: cheap.id, why: L.wheel.get(cheap.id)?.availability === 'WELFARE' ? 'Free wheel' : 'SR wheel, easy to max' });
      }
    }
  }
  // List only what differs from the main picks.
  for (const member of gear.values()) {
    const own = new Set(member.wheels.map((pick) => pick.id));
    member.budget = member.budget.filter((pick) => !own.has(pick.id));
  }

  // Covenants: a Team Unique set only works for one wielder.
  const takenUnique = new Map<string, string>();
  for (const unit of order) {
    const member = gear.get(unit.slug) as MemberGear;
    const build = pickBuild(unit, member.job);
    const list = covenantCandidates(L, build, member.job, lifeDrain, unit);
    const free = list.filter((item) => {
      const covenant = L.covenant.get(item.id);
      if (!covenant) return false;
      if (covenant.slug === 'life-drain' && hasCaro && member.job !== 'carry' && !unit.wants.embryo && !unit.provides.embryo) return false;
      if (!covenant.teamUnique) return true;
      const holder = takenUnique.get(item.id);
      if (holder) {
        if (list[0]?.id === item.id) member.notes.push(`${covenant.name} is Team Unique and already works for ${L.unit.get(holder)?.name ?? holder}.`);
        return false;
      }
      return true;
    });
    const pick = free[0];
    if (pick) {
      member.covenant = pick;
      if (L.covenant.get(pick.id)?.teamUnique) takenUnique.set(pick.id, unit.slug);
      member.covenantAlt = free.find((item) => item.id !== pick.id && !takenUnique.has(item.id));
    }
  }

  // Posse.
  const rankedPosses = choosePosse(data, team, units, carry, options.usedPosses);
  const posse = rankedPosses[0];
  const posseAlts = rankedPosses.slice(1, 3).map(({ id, why }) => ({ id, why }));

  // Gaps a wheel can patch.
  const vulnGap = needLevel(team.breakdown.needs, 'vulnerable') < 0.5 && vulnerableBenefit(carry.dmg) >= 0.5;
  const weakGap = needLevel(team.breakdown.needs, 'weakness') < 0.5 && !carry.avoids.includes('weakness');
  if (vulnGap || weakGap) {
    const patch = data.wheels
      .filter((wheel) => !used.has(wheel.id) && (wheel.rarity === 'SSR' || wheel.rarity === 'SR') && ((vulnGap && wheel.tags.vulnerable) || (weakGap && wheel.tags.weakness)))
      .sort((a, b) => Number(isBudget(b)) - Number(isBudget(a)))
      .slice(0, 2);
    if (patch.length) {
      const what = [vulnGap ? 'Vulnerable' : '', weakGap ? 'Weakness' : ''].filter(Boolean).join(' and ');
      notes.push(`Short on ${what}: ${patch.map((wheel) => wheel.name).join(' or ')} on a support adds some at the start of battle.`);
    }
  }

  // Faded Legacy exploration: R wheels trade stats for a run-long bonus.
  const exploration: GearPick[] = [];
  if (ctx.ruleset === 'faded' && (ctx.mode === 'story' || ctx.mode === 'farm')) {
    for (const entry of data.rules.explorationWheels ?? []) {
      const wheel = data.wheels.find((item) => item.slug === entry.slug);
      if (wheel && !used.has(wheel.id)) exploration.push({ id: wheel.id, why: entry.why });
    }
  }

  return {
    members: team.members.map((slug) => gear.get(slug)).filter((member): member is MemberGear => !!member),
    posse: posse ? { id: posse.id, why: posse.why } : undefined,
    posseAlts,
    keyflare,
    exploration,
    notes,
  };
}

/** Gear for several teams of one plan: wheels and posses are not shared between teams. */
export function assignPlanGear(data: EngineData, teams: TeamResult[], ctx: Context): TeamGear[] {
  const usedWheels = new Set<string>();
  const usedPosses = new Set<string>();
  return teams.map((team) => {
    const gear = assignGear(data, team, { ctx, usedWheels, usedPosses });
    for (const member of gear.members) for (const pick of member.wheels) usedWheels.add(pick.id);
    if (gear.posse) usedPosses.add(gear.posse.id);
    return gear;
  });
}
