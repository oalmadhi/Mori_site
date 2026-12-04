/**
 * Types for the recommendation engine.
 *
 * The engine is plain TypeScript with no framework or build-tool dependencies, so the same code runs in the
 * browser (line-up builder), at build time (awakener and comp pages) and in Node (tests, validation).
 */
import type {
  Availability,
  AwakenerRarity,
  AwakenerType,
  Mainstat,
  PosseRealm,
  Realm,
  WheelRarity,
  WheelRealm,
  WheelTier,
} from '../lib/types.ts';

export type { Realm };

export const MECHANICS = [
  'vulnerable',
  'weakness',
  'keyflare',
  'aliemus',
  'arithmetica',
  'draw',
  'card-copy',
  'str',
  'str-down',
  'crit',
  'dmg-amp',
  'final-dmg',
  'strike-buff',
  'exalt-buff',
  'shield',
  'heal',
  'death-resistance',
  'mitigation',
  'revive',
  'max-hp',
  'dispel',
  'poison',
  'poison-trigger',
  'counter',
  'corrosion',
  'bleed',
  'tentacle',
  'embryo',
  'discard',
  'stun',
  'shield-break',
  'lemurian',
  'posse',
] as const;
export type Mechanic = (typeof MECHANICS)[number];

export const ROLES = ['carry', 'subdps', 'support', 'sustain', 'battery', 'keyflare', 'control'] as const;
export type Role = (typeof ROLES)[number];

export type Tier = 'S' | 'A' | 'B' | 'C' | 'D';
export const TIERS: Tier[] = ['S', 'A', 'B', 'C', 'D'];
export type Invest = 'E0' | 'E1' | 'E2' | 'E3' | 'OE' | 'AA';

export interface RatingCell {
  tier: Tier;
  /** Investment the tier assumes, when our sources tie the rating to a dupe breakpoint. */
  at?: Invest;
}
export interface ModeRating {
  /** As the team's main damage dealer. */
  carry?: RatingCell;
  /** As a support, sustain or utility pick. */
  support?: RatingCell;
}
export interface Rating {
  story: ModeRating;
  endgame: ModeRating;
  /** How well our sources agree with each other. */
  confidence: 'high' | 'medium' | 'low';
  note?: string;
}

export type Strengths = Partial<Record<Mechanic, number>>;

export interface EngineBuild {
  label: string;
  /** Which job this build is for. */
  kind: 'carry' | 'support' | 'any';
  covenants: string[];
  wheels: { tier: WheelTier; ids: string[] }[];
  mainstats?: string[];
  substats?: string[][];
}

export interface EngineUnit {
  id: string;
  slug: string;
  name: string;
  realm: Realm;
  /** Brings an upgraded ("divine") version of its realm. */
  divine: boolean;
  type: AwakenerType;
  rarity: AwakenerRarity;
  availability: Availability;
  released?: string;
  img?: string;
  roles: Role[];
  dmg: { source: 'command' | 'exalt' | 'mixed' | 'passive' | 'none'; profile: string[] };
  provides: Strengths;
  /** Effects in `provides` that only exist from an Enlighten level. They do not count for an account without dupes. */
  unlocks?: Partial<Record<Mechanic, Invest>>;
  wants: Strengths;
  avoids: Mechanic[];
  /** Auto-battle friendliness, 1 (manual only) to 5 (plays itself). */
  auto: number;
  autoReasons: string[];
  rating?: Rating;
  /** True when the profile was derived from kit text by rules and has not been reviewed yet. */
  derived?: boolean;
  builds: EngineBuild[];
  sigWheels: string[];
  posses: string[];
  /** Slugs of other awakeners this kit names. */
  links: string[];
  tags: string[];
  token?: string;
}

export interface EngineWheel {
  id: string;
  slug: string;
  name: string;
  rarity: WheelRarity;
  realm: WheelRealm;
  mainstat: Mainstat;
  availability: Availability;
  /** Slug of the awakener this wheel was made for. */
  owner?: string;
  /** Team-facing effects found in the text. */
  tags: Strengths;
  text: string;
  img?: string;
  token?: string;
}

export interface EngineCovenant {
  id: string;
  slug: string;
  name: string;
  teamUnique: boolean;
  tags: Strengths;
  /** Three-piece stat line. */
  stat: string;
  /** Full-set effect. */
  text: string;
  source?: string;
  img?: string;
  token?: string;
}

export interface EnginePosse {
  id: string;
  slug: string;
  name: string;
  realm: PosseRealm;
  owner?: string;
  tags: Strengths;
  text: string;
  img?: string;
  token?: string;
}

export interface PairEdge {
  a: string;
  b: string;
  bonus: number;
  why: string;
}

export interface EngineData {
  version: string;
  units: EngineUnit[];
  wheels: EngineWheel[];
  covenants: EngineCovenant[];
  posses: EnginePosse[];
  rules: {
    /** Groups of awakeners that cannot share a team (same character). */
    exclusive: string[][];
    pairs: PairEdge[];
    /** R wheels worth holding on supports in Faded Legacy exploration, best first. */
    explorationWheels?: { slug: string; why: string }[];
  };
  /**
   * Score of the best possible team per situation, measured by `npm run calibrate`. Turns scores into a 0-100 fit.
   * Keys come from `nominalKey`.
   */
  nominal?: Record<string, number>;
}

export type ModeId = 'story' | 'farm' | 'endgame' | 'boss';
export type Ruleset = 'faded' | 'astral';

export interface Context {
  mode: ModeId;
  /** Score the team for auto-battle. */
  auto: boolean;
  ruleset: Ruleset;
  /** `low` discounts ratings that assume several dupes. */
  invest: 'low' | 'high';
  /** D-Tide only: the season's Realm Ring. Awakeners of that realm get their Dimensional Image relic. */
  ring?: Realm;
}

export const DEFAULT_CONTEXT: Context = { mode: 'story', auto: false, ruleset: 'faded', invest: 'low' };

export interface ScorePart {
  key: 'power' | 'coverage' | 'synergy' | 'realm' | 'auto' | 'conflict';
  label: string;
  value: number;
  max: number;
}

export interface NeedStatus {
  key: 'vulnerable' | 'weakness' | 'keyflare' | 'sustain' | 'resources';
  label: string;
  /** 0 to 1. */
  level: number;
  /** Who covers it, strongest first. */
  by: string[];
  note?: string;
}

export interface TeamBreakdown {
  parts: ScorePart[];
  needs: NeedStatus[];
  realm: { label: string; notes: string[] };
  /** Team auto-battle estimate, 1 to 5. */
  auto: number;
  warnings: string[];
  /** Reasons per member slug. */
  reasons: Record<string, string[]>;
}

export interface TeamResult {
  members: string[];
  carry: string;
  score: number;
  /** 0 to 100, relative to the best score a team can realistically reach in this mode. */
  fit: number;
  breakdown: TeamBreakdown;
}

export interface PartnerResult {
  slug: string;
  /** Ranking value: the average of the best few teams that include this partner. */
  value: number;
  /** Best team score that includes this partner. */
  score: number;
  fit: number;
  /** Points lost compared with the best team overall (0 for members of the best team). */
  gap: number;
  team: string[];
  carry: string;
  reasons: string[];
}

export interface SearchOptions {
  /** One to three slugs that must be on the team. */
  locked: string[];
  /** Restrict candidates to these slugs (for example, the awakeners a player owns). */
  pool?: string[];
  exclude?: string[];
  /** Force this member to be the main damage dealer. */
  carry?: string;
  ctx: Context;
  /** How many teams to return. */
  limit?: number;
}

export interface SearchResult {
  teams: TeamResult[];
  partners: PartnerResult[];
  /** Number of valid teams scored. */
  evaluated: number;
}
