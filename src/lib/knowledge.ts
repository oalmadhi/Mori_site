/** Typed access to the editorial layer in `src/data/knowledge` (our own analysis, reviewed by a human). */
import profilesJson from '../data/knowledge/profiles.json';
import ratingsJson from '../data/knowledge/ratings.json';
import rulesJson from '../data/knowledge/rules.json';
import compsJson from '../data/knowledge/comps.json';
import sourcesJson from '../data/knowledge/sources.json';
import calibrationJson from '../data/knowledge/calibration.json';
import glossaryJson from '../data/knowledge/glossary.json';
import type { FlowStep } from './flow.ts';
import { TIERS, type Invest, type Mechanic, type ModeId, type ModeRating, type PairEdge, type Rating, type RatingCell, type Role, type Ruleset, type Tier } from '../engine/types.ts';

export { TIERS };
export type { Tier, Role, Rating, ModeRating, RatingCell };
export { AUTO_LABEL, MECHANIC_LABEL, ROLE_LABEL } from '../engine/mechanics.ts';

export type Strength = 1 | 2 | 3;

export interface Profile {
  slug: string;
  summary: string;
  playstyle: string[];
  strengths: string[];
  weaknesses: string[];
  teamNote: string;
  investment: string;
  roles: Role[];
  damage: { source: 'command' | 'exalt' | 'mixed' | 'passive' | 'none'; profile: string[] };
  provides: Partial<Record<Mechanic, Strength>>;
  /** Effects in `provides` that only exist from an Enlighten level. */
  unlocks?: Partial<Record<Mechanic, Invest>>;
  wants: Partial<Record<Mechanic, Strength>>;
  avoids: Mechanic[];
  auto: { score: 1 | 2 | 3 | 4 | 5; reasons: string[] };
  keyCards: string[];
}

export const profiles = profilesJson as unknown as Profile[];
export const profileBySlug = new Map(profiles.map((profile) => [profile.slug, profile]));
export const ratings = ratingsJson as unknown as Record<string, Rating>;

export interface ExplorationWheel {
  slug: string;
  why: string;
}

export interface Rules {
  exclusive: string[][];
  pairs: PairEdge[];
  explorationWheels?: ExplorationWheel[];
}
export const rules = rulesJson as unknown as Rules;

/** Best reachable team score per situation, written by `npm run calibrate`. */
export const calibration = calibrationJson as unknown as { gameDataVersion: string; nominal: Record<string, number>; best: Record<string, string> };

export type Archetype = 'hypercarry' | 'stall' | 'poison' | 'counter' | 'tentacle' | 'exalt' | 'starter';

export const ARCHETYPE_LABEL: Record<Archetype, string> = {
  hypercarry: 'Hypercarry',
  stall: 'Stall',
  poison: 'Poison',
  counter: 'Counter',
  tentacle: 'Tentacle',
  exalt: 'Exalt burst',
  starter: 'Starter',
};

export const ARCHETYPE_HINT: Record<Archetype, string> = {
  hypercarry: 'One damage dealer, three supports feeding it',
  stall: 'Outlast the enemy behind shields and healing',
  poison: 'Stack Poison and trigger it',
  counter: 'Let enemies hit into Counter stacks',
  tentacle: 'Tentacles do the work',
  exalt: 'Charge Aliemus and fire big Exalts',
  starter: 'Built from free and permanent units',
};

export interface CompMember {
  slug: string;
  /** What this unit does in the comp, in a few words. */
  job: string;
  /** Other units that can take this slot, best first. */
  subs?: { slug: string; note?: string }[];
}

export interface Comp {
  id: string;
  name: string;
  tagline: string;
  archetype: Archetype;
  /** Modes we recommend it for, best first. */
  modes: ModeId[];
  ruleset: Ruleset | 'any';
  /** 1 = easy to pilot, 3 = needs practice. */
  difficulty: 1 | 2 | 3;
  /** Present when we recommend the comp for auto-battle. */
  auto?: { modes: ModeId[]; note: string };
  /** Damage dealer first. */
  members: CompMember[];
  /** Posse slug when we disagree with the engine's pick. */
  posse?: string;
  why: string[];
  /** The plan as a short row of cards, drawn above the written steps. */
  flow?: FlowStep[];
  howTo: string[];
  tips?: string[];
  budget?: string;
  updated: string;
}

export const comps = compsJson as unknown as Comp[];
export const compById = new Map(comps.map((comp) => [comp.id, comp]));

export interface GlossaryTerm {
  id: string;
  term: string;
  group: 'team' | 'resources' | 'cards' | 'status' | 'modes' | 'site';
  /** Our own plain-language explanation. */
  text: string;
  link?: string;
}
export const glossary = glossaryJson as unknown as GlossaryTerm[];

export interface Source {
  id: string;
  name: string;
  url: string;
  kind: 'data' | 'reference' | 'official';
  license?: string;
  use: string;
  checked?: string;
}
export const sources = sourcesJson as unknown as Source[];

/** Best tier a unit holds in a mode, whatever the role. */
export function bestTier(rating: ModeRating | undefined): Tier | undefined {
  if (!rating) return undefined;
  const found = [rating.carry?.tier, rating.support?.tier].filter(Boolean) as Tier[];
  return found.sort((a, b) => TIERS.indexOf(a) - TIERS.indexOf(b))[0];
}

/** "E2" -> "Enlighten 2", for tooltips. */
export { INVEST_NAME as INVEST_LABEL } from '../engine/mechanics.ts';
