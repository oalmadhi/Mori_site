/** Names and short phrases for the mechanics the engine reasons about. */
import type { Invest, Mechanic, Role, Tier } from './types.ts';

/** "E2" to "Enlighten 2", for sentences the reader sees. */
export const INVEST_NAME: Record<Invest, string> = {
  E0: 'no dupes',
  E1: 'Enlighten 1',
  E2: 'Enlighten 2',
  E3: 'Enlighten 3',
  OE: 'Over-Exalt',
  AA: 'Absolute Axiom',
};

export const MECHANIC_LABEL: Record<Mechanic, string> = {
  vulnerable: 'Vulnerable',
  weakness: 'Weakness',
  keyflare: 'Keyflare',
  aliemus: 'Aliemus for teammates',
  arithmetica: 'Arithmetica',
  draw: 'Card draw',
  'card-copy': 'Card copies',
  str: 'STR',
  'str-down': 'Enemy STR down',
  crit: 'Crit buffs',
  'dmg-amp': 'DMG Amplification',
  'final-dmg': 'Final DMG',
  'strike-buff': 'Strike buffs',
  'exalt-buff': 'Exalt buffs',
  shield: 'Shields',
  heal: 'Healing',
  'death-resistance': 'Death Resistance',
  mitigation: 'Damage reduction',
  revive: 'Revive',
  'max-hp': 'Max HP',
  dispel: 'Dispel',
  poison: 'Poison',
  'poison-trigger': 'Poison triggers',
  counter: 'Counter',
  corrosion: 'Corrosion',
  bleed: 'Bleed',
  tentacle: 'Tentacles',
  embryo: 'Embryo Fusion',
  discard: 'Discard',
  stun: 'Stun',
  'shield-break': 'Shield break',
  lemurian: 'Lemurian synergy',
  posse: 'Posse synergy',
};

/** What a provider of the mechanic does, as a sentence fragment: "Aigis applies Vulnerable". */
export const MECHANIC_VERB: Record<Mechanic, string> = {
  vulnerable: 'applies Vulnerable',
  weakness: 'applies Weakness',
  keyflare: 'generates Keyflare',
  aliemus: 'feeds Aliemus to teammates',
  arithmetica: 'adds Arithmetica or cuts card costs',
  draw: 'draws or searches cards',
  'card-copy': 'copies cards',
  str: 'stacks STR',
  'str-down': 'lowers enemy STR',
  crit: 'buffs crit',
  'dmg-amp': 'adds DMG Amplification',
  'final-dmg': 'adds Final DMG',
  'strike-buff': 'buffs Strikes',
  'exalt-buff': 'buffs Exalts',
  shield: 'shields the team',
  heal: 'heals the team',
  'death-resistance': 'adds Death Resistance',
  mitigation: 'reduces damage taken',
  revive: 'can revive the team',
  'max-hp': 'raises Max HP',
  dispel: 'dispels debuffs',
  poison: 'stacks Poison',
  'poison-trigger': 'triggers Poison extra times',
  counter: 'stacks Counter',
  corrosion: 'applies Corrosion',
  bleed: 'applies Bleed',
  tentacle: 'adds Tentacles',
  embryo: 'builds Embryo Fusion',
  discard: 'discards cards',
  stun: 'stuns enemies',
  'shield-break': 'breaks enemy shields',
  lemurian: 'is a Lemurian',
  posse: 'gets extra value from the Posse',
};

export const ROLE_LABEL: Record<Role, string> = {
  carry: 'Main damage',
  subdps: 'Secondary damage',
  support: 'Support',
  sustain: 'Sustain',
  battery: 'Aliemus battery',
  keyflare: 'Keyflare source',
  control: 'Control',
};

export const AUTO_LABEL: Record<number, string> = {
  5: 'Plays itself',
  4: 'Good on auto',
  3: 'Fine on auto',
  2: 'Loses a lot on auto',
  1: 'Manual only',
};

export const TIER_VALUE: Record<Tier, number> = { S: 5, A: 4, B: 3, C: 2, D: 1 };

export function tierOf(value: number): Tier {
  if (value >= 4.5) return 'S';
  if (value >= 3.5) return 'A';
  if (value >= 2.5) return 'B';
  if (value >= 1.5) return 'C';
  return 'D';
}

/** Damage that Vulnerable multiplies (active and tentacle damage). */
const ACTIVE_TRAITS = new Set(['strike', 'multihit', 'aoe', 'single-target', 'crit', 'exalt', 'pursuit', 'tentacle', 'basedmg', 'hp-percent']);

/** How much of a damage profile benefits from Vulnerable: 1 for active damage, less for poison, counter and fixed damage. */
export function vulnerableBenefit(dmg: { source: string; profile: string[] }): number {
  if (dmg.source === 'none') return 0.5;
  if (dmg.profile.length === 0) return 0.75;
  const active = dmg.profile.filter((trait) => ACTIVE_TRAITS.has(trait)).length;
  if (active === 0) return 0.25;
  return dmg.source === 'passive' && active < dmg.profile.length ? 0.6 : 1;
}

export const REALM_NAME: Record<string, string> = { CHAOS: 'Chaos', AEQUOR: 'Aequor', CARO: 'Caro', ULTRA: 'Ultra' };
export const DIVINE_REALM_NAME: Record<string, string> = {
  CHAOS: 'Primordia: Chaos',
  AEQUOR: 'Benthos: Aequor',
  CARO: 'Propagation: Caro',
  ULTRA: 'Singularity: Ultra',
};
