/** Typed access to the editorial layer in `src/data/knowledge` (our own analysis, reviewed by a human). */
import profilesJson from '../data/knowledge/profiles.json';
import ratingsJson from '../data/knowledge/ratings.json';

export type Tier = 'S' | 'A' | 'B' | 'C' | 'D';
export const TIERS: Tier[] = ['S', 'A', 'B', 'C', 'D'];
export type Role = 'carry' | 'subdps' | 'support' | 'sustain' | 'battery' | 'keyflare' | 'control';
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
  provides: Record<string, Strength>;
  wants: Record<string, Strength>;
  avoids: string[];
  auto: { score: 1 | 2 | 3 | 4 | 5; reasons: string[] };
  keyCards: string[];
}

export interface ModeRating {
  /** As the team's main damage dealer. */
  carry?: Tier;
  /** As a support, sustain or utility pick. */
  support?: Tier;
}

export interface Rating {
  story: ModeRating;
  endgame: ModeRating;
  /** Investment level the ratings assume, e.g. "E2". */
  assumes?: string;
  /** How well our sources and our own analysis agree. */
  confidence: 'high' | 'medium' | 'low';
  note?: string;
}

export const profiles = profilesJson as unknown as Profile[];
export const profileBySlug = new Map(profiles.map((profile) => [profile.slug, profile]));
export const ratings = ratingsJson as unknown as Record<string, Rating>;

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

/** Best tier a unit holds in a mode, whatever the role. */
export function bestTier(rating: ModeRating | undefined): Tier | undefined {
  if (!rating) return undefined;
  const found = [rating.carry, rating.support].filter(Boolean) as Tier[];
  return found.sort((a, b) => TIERS.indexOf(a) - TIERS.indexOf(b))[0];
}
