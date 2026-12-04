/**
 * Team scoring.
 *
 * A team is one main damage dealer plus three supports. The score adds up:
 *   power     how strong each member is in its job for the chosen mode (from our ratings)
 *   coverage  whether the team has the things every team needs: Vulnerable, Weakness, Keyflare, sustain, card/energy flow
 *   synergy   how well the supports provide what the damage dealer's kit asks for, plus known pairings
 *   realm     realm rules: divine realms, pure-realm bonuses, Chaos symbiosis
 *   auto      (auto-battle only) how much of the team's value survives without planning
 * minus conflicts (for example Weakness on a carry whose kit removes it).
 *
 * Every weight lives in MODES and TUNING below, and is described on the site's method page.
 */
import {
  MECHANICS,
  type Context,
  type EngineData,
  type EngineUnit,
  type Mechanic,
  type ModeId,
  type NeedStatus,
  type RatingCell,
  type ScorePart,
  type TeamBreakdown,
} from './types.ts';
import { DIVINE_REALM_NAME, INVEST_NAME, MECHANIC_LABEL, MECHANIC_VERB, REALM_NAME, TIER_VALUE, tierOf, vulnerableBenefit } from './mechanics.ts';

export interface ModeConfig {
  id: ModeId;
  label: string;
  short: string;
  blurb: string;
  /** Which rating column the mode reads. */
  column: 'story' | 'endgame';
  /** Sustain points a team should reach (1 point is roughly one light source of shields or healing). */
  sustainTarget: number;
  weights: {
    carry: number;
    support: number;
    vulnerable: number;
    weakness: number;
    keyflare: number;
    sustain: number;
    resources: number;
    /** Bonus when the carry hits every enemy. */
    aoe: number;
    /** Bonus when the carry focuses one target. */
    single: number;
  };
  /** Score of an excellent team, used to turn scores into a 0-100 fit. */
  nominal: number;
}

export const MODES: Record<ModeId, ModeConfig> = {
  story: {
    id: 'story',
    label: 'Story and Investigation',
    short: 'Story',
    blurb: 'Main story chapters and Investigation runs. Fights are short to medium, so damage and smooth card flow matter most.',
    column: 'story',
    sustainTarget: 3,
    weights: { carry: 10, support: 2.5, vulnerable: 8, weakness: 4, keyflare: 6, sustain: 6, resources: 7, aoe: 2, single: 0 },
    nominal: 148,
  },
  farm: {
    id: 'farm',
    label: 'Daily dungeons and farming',
    short: 'Farming',
    blurb: 'Repeatable stages you clear every day. Speed and area damage matter, survival barely does.',
    column: 'story',
    sustainTarget: 1.5,
    weights: { carry: 10, support: 2, vulnerable: 6, weakness: 2, keyflare: 4, sustain: 3, resources: 7, aoe: 6, single: 0 },
    nominal: 138,
  },
  endgame: {
    id: 'endgame',
    label: 'D-Tide',
    short: 'D-Tide',
    blurb: 'The rotating endgame. Bosses have huge HP pools, so teams need lasting damage and real sustain.',
    column: 'endgame',
    sustainTarget: 6,
    weights: { carry: 10, support: 2.5, vulnerable: 8, weakness: 7, keyflare: 7, sustain: 12, resources: 7, aoe: 1, single: 2 },
    nominal: 153,
  },
  boss: {
    id: 'boss',
    label: 'Events and raids',
    short: 'Raids',
    blurb: 'Event bosses and raid-style fights against one big target over many turns.',
    column: 'endgame',
    sustainTarget: 5,
    weights: { carry: 10, support: 2.5, vulnerable: 8, weakness: 7, keyflare: 7, sustain: 10, resources: 6, aoe: 0, single: 4 },
    nominal: 149,
  },
};

export const MODE_LIST: ModeConfig[] = [MODES.story, MODES.farm, MODES.endgame, MODES.boss];

export const TUNING = {
  /** Weight of a want by importance (1, 2, 3). A kit-defining want counts far more than a nice-to-have. */
  want: [0, 2, 4.5, 8],
  /** Share of that weight for wants that coverage already rewards (Vulnerable, Weakness, Keyflare). */
  wantUniversal: 0.5,
  /**
   * A kit's wants are scored as a share: how much of what it asks for the teammates deliver.
   * Kits that ask for little are treated as partly satisfied already, up to this much want weight.
   */
  wantFloor: 8,
  /** Points when the damage dealer's wants are fully met. */
  synergyCap: 24,
  /** Points when all three supports' own wants are fully met. */
  secondaryCap: 8,
  pairCap: 6,
  /** Fit shown to players: this share of the best possible score maps to 0, the best possible score to 100. */
  fitFloor: 0.5,
  /** Any team can turn one support into a Keyflare source with the Life Drain set and Keyflare Regen wheels. */
  keyflareFromGear: 1.5,
  keyflareTarget: 3.5,
  resourcesTarget: 5,
  pureRealm: 3,
  divineRealm: 5,
  divinePure: 4,
  symbiosisPerChaos: 0.5,
  autoWeight: 8,
  autoRiskCarry: 6,
  autoRiskSupport: 3,
  conflictCarry: 5,
  conflictSupport: 2,
  /** D-Tide season ring: a Dimensional Image relic gives its owner 15 Aliemus every turn plus a personal bonus. */
  ringCarry: 3,
  ringSupport: 1.5,
  /** Astral Reign adds Keyflare Rouse, so Keyflare is worth more there. */
  astralKeyflare: 1.3,
  /** Rating discount on a fresh account when a tier assumes dupes. */
  investPenalty: { E0: 0, E1: 0.25, E2: 0.5, E3: 0.75, OE: 1, AA: 0.5 } as Record<string, number>,
};

const M = MECHANICS.length;
const IDX = Object.fromEntries(MECHANICS.map((id, index) => [id, index])) as Record<Mechanic, number>;
const REALMS = ['CHAOS', 'AEQUOR', 'CARO', 'ULTRA'] as const;
const UNIVERSAL = new Set<number>([IDX.vulnerable, IDX.weakness, IDX.keyflare]);

/** How much one point of each mechanic adds to a unit's sustain value. */
function sustainWeights(ctx: Context): Partial<Record<Mechanic, number>> {
  const astral = ctx.ruleset === 'astral';
  return {
    shield: 1,
    // Astral Reign cuts healing in long boss fights and turns Death Resistance into Max HP.
    heal: astral && (ctx.mode === 'endgame' || ctx.mode === 'boss') ? 0.7 : 1,
    mitigation: 0.8,
    'death-resistance': astral ? 0.25 : 0.5,
    revive: 0.7,
    'str-down': 0.5,
    'max-hp': 0.4,
    stun: 0.4,
  };
}

const RESOURCE_WEIGHTS: Partial<Record<Mechanic, number>> = { aliemus: 1, arithmetica: 1, draw: 0.75, 'card-copy': 0.5, posse: 0.4 };

export interface Prepared {
  data: EngineData;
  ctx: Context;
  mode: ModeConfig;
  n: number;
  units: EngineUnit[];
  index: Map<string, number>;
  carryVal: Float64Array;
  canCarry: Uint8Array;
  supVal: Float64Array;
  prov: Float64Array;
  provList: number[][];
  wantList: number[][];
  /** Total want weight per unit, the denominator of its synergy share. */
  wantTotal: Float64Array;
  avoidList: number[][];
  realm: Uint8Array;
  divine: Uint8Array;
  sustain: Float64Array;
  resources: Float64Array;
  vuln: Float64Array;
  trait: Float64Array;
  auto: Float64Array;
  group: Int16Array;
  pair: Float32Array;
  pairWhy: Map<number, string>;
  /** Index of the season ring realm, or -1. */
  ring: number;
}

function cellValue(cell: RatingCell | undefined, unit: EngineUnit, ctx: Context): number | undefined {
  if (!cell) return undefined;
  let value = TIER_VALUE[cell.tier];
  if (ctx.invest === 'low' && cell.at) {
    const penalty = TUNING.investPenalty[cell.at] ?? 0;
    value -= unit.rarity === 'SR' ? penalty / 2 : penalty;
  }
  return Math.max(0.5, value);
}

/**
 * Tier wording for a reason line. A fresh account counts a rating that needs dupes for less, so the line names both
 * tiers. Otherwise the badge on the portrait (the published tier) and the reason would disagree without a word why.
 */
function tierText(cell: RatingCell | undefined, value: number, ctx: Context, mode: string): string {
  const counted = tierOf(value);
  if (cell?.at && ctx.invest === 'low' && counted !== cell.tier) {
    return `${counted} tier for ${mode} without dupes, ${cell.tier} at ${INVEST_NAME[cell.at]}`;
  }
  return `${counted} tier for ${mode}`;
}

/** A unit's value as main damage dealer in this context, or undefined when it is not one. */
export function carryValue(unit: EngineUnit, ctx: Context, column: 'story' | 'endgame'): number | undefined {
  const other = column === 'story' ? 'endgame' : 'story';
  const own = cellValue(unit.rating?.[column]?.carry, unit, ctx);
  if (own !== undefined) return own;
  const fallback = cellValue(unit.rating?.[other]?.carry, unit, ctx);
  if (fallback !== undefined) return Math.max(1, fallback - 1);
  if (unit.roles[0] === 'carry') return unit.derived ? 3 : 2;
  if (unit.roles.includes('carry')) return 2;
  if (unit.roles.includes('subdps')) return 1.5;
  return undefined;
}

/** A unit's value in a support slot. */
export function supportValue(unit: EngineUnit, ctx: Context, column: 'story' | 'endgame'): number {
  const other = column === 'story' ? 'endgame' : 'story';
  const own = cellValue(unit.rating?.[column]?.support, unit, ctx);
  if (own !== undefined) return own;
  const fallback = cellValue(unit.rating?.[other]?.support, unit, ctx);
  if (fallback !== undefined) return Math.max(1, fallback - 0.5);
  if (unit.roles.some((role) => role !== 'carry' && role !== 'subdps')) return unit.derived ? 3 : 2.5;
  return unit.roles.includes('subdps') ? 1.5 : 1;
}

export function prepare(data: EngineData, ctx: Context): Prepared {
  const mode = MODES[ctx.mode];
  const units = data.units;
  const n = units.length;
  const index = new Map(units.map((unit, i) => [unit.slug, i]));
  const sustainW = sustainWeights(ctx);
  const P: Prepared = {
    data,
    ctx,
    mode,
    n,
    units,
    index,
    carryVal: new Float64Array(n),
    canCarry: new Uint8Array(n),
    supVal: new Float64Array(n),
    prov: new Float64Array(n * M),
    provList: [],
    wantList: [],
    wantTotal: new Float64Array(n),
    avoidList: [],
    realm: new Uint8Array(n),
    divine: new Uint8Array(n),
    sustain: new Float64Array(n),
    resources: new Float64Array(n),
    vuln: new Float64Array(n),
    trait: new Float64Array(n),
    auto: new Float64Array(n),
    group: new Int16Array(n).fill(-1),
    pair: new Float32Array(n * n),
    pairWhy: new Map(),
    ring: ctx.mode === 'endgame' && ctx.ring ? REALMS.indexOf(ctx.ring) : -1,
  };
  units.forEach((unit, i) => {
    const carry = carryValue(unit, ctx, mode.column);
    P.canCarry[i] = carry === undefined ? 0 : 1;
    P.carryVal[i] = carry ?? 0.5;
    P.supVal[i] = supportValue(unit, ctx, mode.column);
    P.realm[i] = Math.max(0, REALMS.indexOf(unit.realm));
    P.divine[i] = unit.divine ? 1 : 0;
    P.auto[i] = unit.auto;
    P.vuln[i] = vulnerableBenefit(unit.dmg);
    P.trait[i] =
      (unit.dmg.profile.includes('aoe') ? mode.weights.aoe : 0) + (unit.dmg.profile.includes('single-target') ? mode.weights.single : 0);
    const provList: number[] = [];
    let sustain = 0;
    let resources = 0;
    for (const [id, strength] of Object.entries(unit.provides) as [Mechanic, number][]) {
      const m = IDX[id];
      if (m === undefined || !strength) continue;
      // An effect that only exists from an Enlighten level is not there on an account without dupes.
      if (ctx.invest === 'low' && unit.unlocks?.[id]) continue;
      P.prov[i * M + m] = strength;
      provList.push(m, strength);
      sustain += (sustainW[id] ?? 0) * strength;
      resources += (RESOURCE_WEIGHTS[id] ?? 0) * strength;
    }
    P.provList.push(provList);
    P.sustain[i] = sustain;
    P.resources[i] = resources;
    const wantList: number[] = [];
    let wantTotal = 0;
    for (const [id, importance] of Object.entries(unit.wants) as [Mechanic, number][]) {
      const m = IDX[id];
      if (m === undefined || !importance) continue;
      wantList.push(m, importance);
      wantTotal += (TUNING.want[importance] ?? 0) * (UNIVERSAL.has(m) ? TUNING.wantUniversal : 1);
    }
    P.wantList.push(wantList);
    P.wantTotal[i] = wantTotal;
    P.avoidList.push(unit.avoids.map((id) => IDX[id]).filter((m) => m !== undefined));
  });
  data.rules.exclusive.forEach((slugs, groupId) => {
    for (const slug of slugs) {
      const i = index.get(slug);
      if (i !== undefined) P.group[i] = groupId;
    }
  });
  const addPair = (a: string, b: string, bonus: number, why: string) => {
    const i = index.get(a);
    const j = index.get(b);
    if (i === undefined || j === undefined || i === j) return;
    P.pair[i * n + j] += bonus;
    P.pair[j * n + i] += bonus;
    const key = Math.min(i, j) * n + Math.max(i, j);
    if (!P.pairWhy.has(key)) P.pairWhy.set(key, why);
  };
  for (const edge of data.rules.pairs) addPair(edge.a, edge.b, edge.bonus, edge.why);
  for (const unit of units) for (const other of unit.links) addPair(unit.slug, other, 1.5, 'Their kits name each other');
  return P;
}

const sat = (value: number, target: number) => (value >= target ? 1 : value <= 0 ? 0 : value / target);

interface Detail {
  power: number;
  coverage: number;
  synergy: number;
  realm: number;
  auto: number;
  conflict: number;
  needs: NeedStatus[];
  realmLabel: string;
  realmNotes: string[];
  teamAuto: number;
  warnings: string[];
  wantHits: { m: number; importance: number; fill: number }[];
  conflicts: { member: number; m: number }[];
}

const totals = new Float64Array(M);

/**
 * Scores four members (indices into the unit list) with `c` as the main damage dealer.
 * Pass a detail object to also collect the explanation.
 */
function core(P: Prepared, team: readonly number[], c: number, detail: Detail | null): number {
  const { mode, ctx } = P;
  const W = mode.weights;
  totals.fill(0);
  let supports = 0;
  let sustain = 0;
  let resources = 0;
  let autoSum = 0;
  const realmCount = [0, 0, 0, 0];
  const divineRealm = [0, 0, 0, 0];
  let classicChaos = 0;
  for (const i of team) {
    const list = P.provList[i] as number[];
    for (let k = 0; k < list.length; k += 2) totals[list[k] as number] += list[k + 1] as number;
    sustain += P.sustain[i] as number;
    resources += P.resources[i] as number;
    const r = P.realm[i] as number;
    realmCount[r] = (realmCount[r] as number) + 1;
    if (P.divine[i]) divineRealm[r] = 1;
    else if (r === 0) classicChaos += 1;
    if (i !== c) {
      supports += P.supVal[i] as number;
      autoSum += P.auto[i] as number;
    }
  }
  let power = W.carry * (P.carryVal[c] as number) + W.support * supports;
  let ringMembers = 0;
  if (P.ring >= 0) {
    for (const i of team) {
      if ((P.realm[i] as number) !== P.ring) continue;
      ringMembers += 1;
      power += i === c ? TUNING.ringCarry : TUNING.ringSupport;
    }
  }

  // Realm rules.
  const primordia = divineRealm[0] === 1;
  const realmsPresent = realmCount.filter((count) => count > 0).length;
  const nonChaosPresent = (realmCount[1] ? 1 : 0) + (realmCount[2] ? 1 : 0) + (realmCount[3] ? 1 : 0);
  const pureChaos = realmsPresent === 1 && (realmCount[0] as number) > 0;
  const otherPure = nonChaosPresent === 1 && !primordia;
  let realmPts = 0;
  if (realmsPresent === 1) realmPts += TUNING.pureRealm;
  else if ((realmCount[0] as number) > 0 && otherPure) realmPts += TUNING.pureRealm + Math.min(1.5, TUNING.symbiosisPerChaos * classicChaos);
  for (let r = 0; r < 4; r += 1) {
    if (!divineRealm[r]) continue;
    realmPts += TUNING.divineRealm;
    if (r === 0 ? pureChaos : otherPure) realmPts += TUNING.divinePure;
  }
  let keyflare = (totals[IDX.keyflare] as number) + TUNING.keyflareFromGear;
  if (primordia) {
    keyflare += 4;
    // Primordia: Chaos fires the Posse for free on the first Rouse each turn. It is a realm effect, so it counts once.
    totals[IDX.posse] += 2;
    resources += 2 * (RESOURCE_WEIGHTS.posse ?? 0);
  } else if (pureChaos) {
    keyflare += 2;
    resources += 1;
  }
  if ((realmCount[0] as number) > 0) sustain += ctx.ruleset === 'faded' ? 0.75 : 0.25;
  if ((realmCount[1] as number) > 0) sustain += divineRealm[1] ? 1 : 0.5;
  if ((realmCount[2] as number) > 0) sustain += divineRealm[2] ? 1 : 0.75;

  // Coverage of what every team needs.
  const carryAvoidsWeakness = (P.avoidList[c] as number[]).includes(IDX.weakness);
  const sustainTarget = mode.sustainTarget * (ctx.auto ? 1.3 : 1);
  const vulnLevel = sat(totals[IDX.vulnerable] as number, 2);
  const weakLevel = sat(totals[IDX.weakness] as number, 2);
  const keyLevel = sat(keyflare, TUNING.keyflareTarget);
  const sustainLevel = sat(sustain, sustainTarget);
  const resLevel = sat(resources, TUNING.resourcesTarget);
  const vulnWeight = W.vulnerable * (P.vuln[c] as number);
  const weakWeight = carryAvoidsWeakness ? 0 : W.weakness;
  const keyWeight = W.keyflare * (ctx.ruleset === 'astral' ? TUNING.astralKeyflare : 1);
  const coverage =
    vulnWeight * vulnLevel + weakWeight * weakLevel + keyWeight * keyLevel + W.sustain * sustainLevel + W.resources * resLevel;

  // What the damage dealer's kit asks for.
  let met = 0;
  const wants = P.wantList[c] as number[];
  for (let k = 0; k < wants.length; k += 2) {
    const m = wants[k] as number;
    const importance = wants[k + 1] as number;
    const others = (totals[m] as number) - (P.prov[c * M + m] as number);
    const fill = sat(others, 3);
    met += (TUNING.want[importance] ?? 0) * (UNIVERSAL.has(m) ? TUNING.wantUniversal : 1) * fill;
    if (detail) detail.wantHits.push({ m, importance, fill });
  }
  const asked = P.wantTotal[c] as number;
  let synergy = (TUNING.synergyCap * (met + Math.max(0, TUNING.wantFloor - asked))) / Math.max(asked, TUNING.wantFloor);
  let secondary = 0;
  let pairs = 0;
  let conflict = 0;
  for (const i of team) {
    if (i !== c) {
      const list = P.wantList[i] as number[];
      let own = 0;
      for (let k = 0; k < list.length; k += 2) {
        const m = list[k] as number;
        const weight = (TUNING.want[list[k + 1] as number] ?? 0) * (UNIVERSAL.has(m) ? TUNING.wantUniversal : 1);
        own += weight * sat((totals[m] as number) - (P.prov[i * M + m] as number), 3);
      }
      const total = P.wantTotal[i] as number;
      secondary += (own + Math.max(0, TUNING.wantFloor - total)) / Math.max(total, TUNING.wantFloor);
    }
    for (const m of P.avoidList[i] as number[]) {
      if ((totals[m] as number) - (P.prov[i * M + m] as number) >= 2) {
        conflict += i === c ? TUNING.conflictCarry : TUNING.conflictSupport;
        if (detail) detail.conflicts.push({ member: i, m });
      }
    }
    for (const j of team) if (j > i) pairs += P.pair[i * P.n + j] as number;
  }
  synergy += (TUNING.secondaryCap * secondary) / 3 + Math.min(pairs, TUNING.pairCap) + (P.trait[c] as number);

  // Auto-battle estimate.
  const teamAuto = (2 * (P.auto[c] as number) + autoSum) / 5;
  let autoPts = 0;
  if (ctx.auto) {
    autoPts = TUNING.autoWeight * (teamAuto - 3);
    for (const i of team) if ((P.auto[i] as number) <= 2) autoPts -= i === c ? TUNING.autoRiskCarry : TUNING.autoRiskSupport;
  }

  if (detail) {
    detail.power = power;
    detail.coverage = coverage;
    detail.synergy = synergy;
    detail.realm = realmPts;
    detail.auto = autoPts;
    detail.conflict = conflict;
    detail.teamAuto = teamAuto;
    const name = (i: number) => (P.units[i] as EngineUnit).name;
    const providers = (m: number) =>
      team
        .filter((i) => (P.prov[i * M + m] as number) > 0)
        .sort((a, b) => (P.prov[b * M + m] as number) - (P.prov[a * M + m] as number))
        .map(name);
    const sustainers = team
      .filter((i) => (P.sustain[i] as number) >= 1)
      .sort((a, b) => (P.sustain[b] as number) - (P.sustain[a] as number))
      .map(name);
    const feeders = team
      .filter((i) => (P.resources[i] as number) >= 1)
      .sort((a, b) => (P.resources[b] as number) - (P.resources[a] as number))
      .map(name);
    const keyNote = primordia
      ? 'Primordia: Chaos starts every battle with 2,000 Keyflare'
      : pureChaos
        ? 'A pure Chaos team gains 250 Keyflare every turn'
        : (totals[IDX.keyflare] as number) >= 2
          ? undefined
          : 'Give one support the Life Drain set and Keyflare Regen wheels';
    // Members who would cover a need with dupes. Only said when the account setting leaves those effects out.
    const later = (id: Mechanic) => {
      if (ctx.invest !== 'low') return undefined;
      const byLevel = new Map<string, string[]>();
      for (const i of team) {
        const level = (P.units[i] as EngineUnit).unlocks?.[id];
        if (level) byLevel.set(INVEST_NAME[level], [...(byLevel.get(INVEST_NAME[level]) ?? []), name(i)]);
      }
      const found = [...byLevel].map(([level, names]) => `${names.join(' and ')} ${names.length > 1 ? 'add' : 'adds'} it at ${level}`);
      return found.length ? found.join('. ') : undefined;
    };
    detail.needs = [
      {
        key: 'vulnerable',
        label: 'Vulnerable',
        level: vulnLevel,
        by: providers(IDX.vulnerable),
        note: (P.vuln[c] as number) < 0.5 ? `${name(c)}'s damage gains little from Vulnerable` : later('vulnerable'),
      },
      {
        key: 'weakness',
        label: 'Weakness',
        level: weakLevel,
        by: providers(IDX.weakness),
        note: carryAvoidsWeakness ? `${name(c)} prefers enemies without Weakness` : later('weakness'),
      },
      { key: 'keyflare', label: 'Keyflare', level: keyLevel, by: providers(IDX.keyflare), note: keyNote },
      { key: 'sustain', label: 'Sustain', level: sustainLevel, by: sustainers },
      { key: 'resources', label: 'Aliemus, Arithmetica, cards', level: resLevel, by: feeders },
    ];

    // Realm wording.
    const present = REALMS.map((realm, r) => ({ realm, r })).filter(({ r }) => (realmCount[r] as number) > 0);
    detail.realmLabel = present.map(({ realm, r }) => (divineRealm[r] ? DIVINE_REALM_NAME[realm] : REALM_NAME[realm])).join(' + ');
    for (const { realm, r } of present) {
      if (!divineRealm[r]) continue;
      const doubled = r === 0 ? pureChaos : otherPure;
      detail.realmNotes.push(
        `${DIVINE_REALM_NAME[realm]} is active: +${doubled ? 100 : 50}% team DMG Amplification${doubled ? ' (doubled, the team is pure)' : ''}.`,
      );
    }
    if (realmsPresent === 1 && !divineRealm.some(Boolean)) {
      detail.realmNotes.push(`Pure ${REALM_NAME[(present[0] as { realm: string }).realm]} bonus is active.`);
    } else if (realmsPresent === 2 && (realmCount[0] as number) > 0 && !primordia) {
      const other = present.find(({ r }) => r !== 0);
      detail.realmNotes.push(
        `Classic Chaos members keep the Pure ${REALM_NAME[other?.realm ?? '']} bonus and add its Chaos Symbiosis effect.`,
      );
    } else if (realmsPresent === 2 && primordia) {
      detail.realmNotes.push("Primordia: Chaos switches off the other realm's pure bonus.");
    } else if (realmsPresent === 2) {
      detail.realmNotes.push('Two realms: both realm mechanics work, but neither pure bonus applies.');
    }
    if ((realmCount[0] as number) > 0 && ctx.ruleset === 'faded') {
      detail.realmNotes.push('A Chaos member adds Death Defiance: +100% Death Resistance.');
    }
    if (ringMembers > 0) {
      detail.realmNotes.push(
        `Season ring: ${ringMembers} ${REALM_NAME[REALMS[P.ring] as string]} ${ringMembers === 1 ? 'member gets a' : 'members get their'} Dimensional Image relic (15 Aliemus every turn).`,
      );
    }

    if (vulnLevel < 0.5 && (P.vuln[c] as number) >= 0.5) detail.warnings.push('No reliable source of Vulnerable. Active damage is 50% higher against Vulnerable enemies.');
    if (weakLevel < 0.5 && !carryAvoidsWeakness && W.weakness >= 4) detail.warnings.push('No reliable source of Weakness, so enemies hit at full strength.');
    if (sustainLevel < 0.6) detail.warnings.push(`Light on shields and healing for ${mode.short}.`);
    if (resLevel < 0.4) detail.warnings.push('Little Aliemus, Arithmetica or card draw support. Turns may feel slow.');
    for (const hit of detail.conflicts) {
      detail.warnings.push(`${name(hit.member)} works against ${MECHANIC_LABEL[MECHANICS[hit.m] as Mechanic]} from teammates.`);
    }
    if (ctx.auto) {
      for (const i of team) if ((P.auto[i] as number) <= 2) detail.warnings.push(`${name(i)} loses a lot of value on auto-battle.`);
    }
  }
  return power + coverage + synergy + realmPts + autoPts - conflict;
}

/** Fast score for search loops. */
export function scoreTeam(P: Prepared, team: readonly number[], carry: number): number {
  return core(P, team, carry, null);
}

/** Members that can be the main damage dealer of this team (all of them when nobody qualifies). */
export function carryOptions(P: Prepared, team: readonly number[]): number[] {
  const able = team.filter((i) => P.canCarry[i]);
  return able.length ? able : [...team];
}

/** Best carry choice and score for a team. */
export function bestCarry(P: Prepared, team: readonly number[], forced?: number): { carry: number; score: number } {
  if (forced !== undefined) return { carry: forced, score: core(P, team, forced, null) };
  let best = -Infinity;
  let carry = team[0] as number;
  for (const option of carryOptions(P, team)) {
    const score = core(P, team, option, null);
    if (score > best) {
      best = score;
      carry = option;
    }
  }
  return { carry, score: best };
}

/** Key of a situation in the calibration table. */
export function nominalKey(ctx: Context): string {
  return `${ctx.mode}|${ctx.auto ? 'auto' : 'manual'}|${ctx.invest}`;
}

export function fitOf(P: Prepared, score: number): number {
  const nominal = P.data.nominal?.[nominalKey(P.ctx)] ?? P.mode.nominal;
  const floor = nominal * TUNING.fitFloor;
  return Math.max(0, Math.min(100, Math.round(((score - floor) / (nominal - floor)) * 100)));
}

/** A short verdict for a fit value. */
export function fitLabel(fit: number): string {
  if (fit >= 90) return 'Top tier';
  if (fit >= 78) return 'Strong';
  if (fit >= 64) return 'Good';
  if (fit >= 48) return 'Workable';
  return 'Starter level';
}

/**
 * Whether a unit should lead the team as its damage dealer by default.
 * True for damage dealers by role, and for hybrids rated at least as high for damage as for support in this mode.
 */
export function leadsByDefault(unit: EngineUnit, ctx: Context): boolean {
  if (unit.roles[0] === 'carry') return true;
  if (!unit.roles.includes('carry') && !unit.roles.includes('subdps')) return false;
  const column = MODES[ctx.mode].column;
  const carry = unit.rating?.[column]?.carry;
  const support = unit.rating?.[column]?.support;
  if (!carry) return false;
  return !support || TIER_VALUE[carry.tier] >= TIER_VALUE[support.tier];
}

function partMax(P: Prepared): Record<ScorePart['key'], number> {
  const W = P.mode.weights;
  return {
    power: W.carry * 5 + W.support * 15,
    coverage: W.vulnerable + W.weakness + W.keyflare * (P.ctx.ruleset === 'astral' ? TUNING.astralKeyflare : 1) + W.sustain + W.resources,
    synergy: TUNING.synergyCap + TUNING.secondaryCap + TUNING.pairCap + Math.max(W.aoe, W.single),
    realm: TUNING.pureRealm + TUNING.divineRealm + TUNING.divinePure + 1.5,
    auto: TUNING.autoWeight * 2,
    conflict: 0,
  };
}

/** Full explanation of a team's score. */
export function explainTeam(P: Prepared, team: readonly number[], carry: number): { score: number; breakdown: TeamBreakdown } {
  const detail: Detail = {
    power: 0,
    coverage: 0,
    synergy: 0,
    realm: 0,
    auto: 0,
    conflict: 0,
    needs: [],
    realmLabel: '',
    realmNotes: [],
    teamAuto: 3,
    warnings: [],
    wantHits: [],
    conflicts: [],
  };
  const score = core(P, team, carry, detail);
  const max = partMax(P);
  const parts: ScorePart[] = [
    { key: 'power', label: 'Unit strength', value: detail.power, max: max.power },
    { key: 'coverage', label: 'Team needs covered', value: detail.coverage, max: max.coverage },
    { key: 'synergy', label: 'Kit synergy', value: detail.synergy, max: max.synergy },
    { key: 'realm', label: 'Realm bonuses', value: detail.realm, max: max.realm },
  ];
  if (P.ctx.auto) parts.push({ key: 'auto', label: 'Auto-battle', value: detail.auto, max: max.auto });
  if (detail.conflict > 0) parts.push({ key: 'conflict', label: 'Conflicts', value: -detail.conflict, max: 0 });

  const reasons: Record<string, string[]> = {};
  const carryUnit = P.units[carry] as EngineUnit;
  /** What member `i` brings in this situation: effects the account has not unlocked are already left out. */
  const brings = (i: number, id: Mechanic) => P.prov[i * M + (IDX[id] as number)] as number;
  for (const i of team) {
    const unit = P.units[i] as EngineUnit;
    const found: { text: string; weight: number }[] = [];
    if (i === carry) {
      found.push({ text: `Main damage dealer (${tierText(unit.rating?.[P.mode.column]?.carry, P.carryVal[i] as number, P.ctx, P.mode.short)})`, weight: 100 });
      const self = (['vulnerable', 'weakness', 'keyflare'] as Mechanic[]).filter((id) => brings(i, id) >= 2);
      if (self.length) found.push({ text: `Also ${self.map((id) => MECHANIC_VERB[id]).join(' and ')}`, weight: 5 });
    } else {
      const W = P.mode.weights;
      const universal: [Mechanic, number][] = [
        ['vulnerable', W.vulnerable * (P.vuln[carry] as number)],
        ['weakness', W.weakness],
        ['keyflare', W.keyflare],
      ];
      for (const [id, weight] of universal) {
        const strength = brings(i, id);
        if (strength > 0) found.push({ text: capitalize(MECHANIC_VERB[id]), weight: weight * (strength / 3) + 2 });
      }
      const sustainIds = (['shield', 'heal', 'mitigation', 'revive', 'death-resistance'] as Mechanic[]).filter((id) => brings(i, id) >= 2);
      if (sustainIds.length && (P.sustain[i] as number) >= 1.5) {
        found.push({
          text: `Keeps the team alive: ${sustainIds.map((id) => MECHANIC_LABEL[id].toLowerCase()).join(', ')}`,
          weight: W.sustain * Math.min(1, (P.sustain[i] as number) / P.mode.sustainTarget) + 1,
        });
      }
      const flow = (['aliemus', 'arithmetica', 'draw'] as Mechanic[]).filter((id) => brings(i, id) >= 2);
      if (flow.length) {
        found.push({ text: capitalize(flow.map((id) => MECHANIC_VERB[id]).join(', ')), weight: W.resources * Math.min(1, (P.resources[i] as number) / 4) });
      }
      for (const hit of detail.wantHits) {
        const id = MECHANICS[hit.m] as Mechanic;
        const strength = P.prov[i * M + hit.m] as number;
        if (strength <= 0 || UNIVERSAL.has(hit.m)) continue;
        if (flow.includes(id) || sustainIds.includes(id)) continue;
        found.push({ text: `${capitalize(MECHANIC_VERB[id])}, which ${carryUnit.name} wants`, weight: hit.importance * strength * 1.2 });
      }
      const key = Math.min(i, carry) * P.n + Math.max(i, carry);
      const why = P.pairWhy.get(key);
      if (why && (P.pair[i * P.n + carry] as number) > 0) found.push({ text: `${why} (with ${carryUnit.name})`, weight: 6 });
      if (unit.divine) found.push({ text: `Brings ${DIVINE_REALM_NAME[unit.realm]}: +50% team DMG Amplification`, weight: 7 });
      else if (unit.realm === 'CHAOS' && carryUnit.realm !== 'CHAOS') found.push({ text: `Chaos member: fits without breaking the ${REALM_NAME[carryUnit.realm]} bonus`, weight: 2.5 });
      if (P.ctx.auto && unit.auto >= 4) found.push({ text: 'Value is mostly automatic on auto-battle', weight: 3 });
      if (!found.length) found.push({ text: `Solid ${P.mode.short} support (${tierOf(P.supVal[i] as number)} tier)`, weight: 1 });
    }
    reasons[unit.slug] = found
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 3)
      .map((reason) => reason.text);
  }

  return {
    score,
    breakdown: {
      parts,
      needs: detail.needs,
      realm: { label: detail.realmLabel, notes: detail.realmNotes },
      auto: Math.round(detail.teamAuto * 10) / 10,
      warnings: detail.warnings,
      reasons,
    },
  };
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Distinct realms in a set of member indices. */
export function realmMask(P: Prepared, team: readonly number[]): number {
  let mask = 0;
  for (const i of team) mask |= 1 << (P.realm[i] as number);
  return mask;
}

export const bitCount4 = (mask: number) => (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1);
