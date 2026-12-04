/** Turns our blended ratings into what the tier list and awakener pages show. */
import { awakeners } from './game';
import { profileBySlug, ratings, TIERS, type RatingCell, type Tier } from './knowledge';
import type { AwakenerLite } from './types';

export type TierMode = 'story' | 'endgame';
export type TierColumn = 'damage' | 'support' | 'sustain';

export const TIER_MODE_LABEL: Record<TierMode, string> = { story: 'Story', endgame: 'D-Tide' };
export const TIER_COLUMN_LABEL: Record<TierColumn, string> = { damage: 'Main damage', support: 'Support', sustain: 'Sustain' };
export const TIER_COLUMN_HINT: Record<TierColumn, string> = {
  damage: 'Awakeners the team is built around',
  support: 'Buffs, debuffs, Keyflare and card flow',
  sustain: 'Shields, healing and damage reduction',
};
export const TIER_HINT: Record<Tier, string> = {
  S: 'Defines the best teams',
  A: 'Strong in most teams',
  B: 'Good with the right partners',
  C: 'Works, but outclassed',
  D: 'Hard to recommend',
};

export interface Placement {
  awakener: AwakenerLite;
  column: TierColumn;
  cell: RatingCell;
}

const order = (tier: Tier) => TIERS.indexOf(tier);

/** A damage rating is only worth showing for awakeners that deal damage, or when it is at least B. */
function showsDamage(slug: string, cell: RatingCell | undefined): cell is RatingCell {
  if (!cell) return false;
  const roles = profileBySlug.get(slug)?.roles ?? [];
  return roles.includes('carry') || roles.includes('subdps') || order(cell.tier) <= order('B');
}

function isSustain(awakener: AwakenerLite): boolean {
  return awakener.type === 'WARDEN' || profileBySlug.get(awakener.slug)?.roles[0] === 'sustain';
}

/** Every rating we show for one mode. An awakener can appear in two columns. */
export function placements(mode: TierMode): Placement[] {
  const out: Placement[] = [];
  for (const awakener of awakeners) {
    const rating = ratings[awakener.slug]?.[mode];
    if (!rating) continue;
    if (showsDamage(awakener.slug, rating.carry)) out.push({ awakener, column: 'damage', cell: rating.carry });
    if (rating.support) out.push({ awakener, column: isSustain(awakener) ? 'sustain' : 'support', cell: rating.support });
  }
  return out;
}

export interface RatingEntry {
  mode: TierMode;
  column: TierColumn;
  label: string;
  cell: RatingCell;
}

/** The ratings shown on an awakener's page, story first. */
export function ratingEntries(slug: string): RatingEntry[] {
  const awakener = awakeners.find((item) => item.slug === slug);
  if (!awakener) return [];
  const out: RatingEntry[] = [];
  for (const mode of ['story', 'endgame'] as TierMode[]) {
    const rating = ratings[slug]?.[mode];
    if (!rating) continue;
    if (showsDamage(slug, rating.carry)) out.push({ mode, column: 'damage', label: `${TIER_MODE_LABEL[mode]} · main damage`, cell: rating.carry });
    if (rating.support) {
      const column: TierColumn = isSustain(awakener) ? 'sustain' : 'support';
      out.push({ mode, column, label: `${TIER_MODE_LABEL[mode]} · ${column}`, cell: rating.support });
    }
  }
  return out;
}

/** The single badge shown on tiles: the best tier in a mode, whatever the column. */
export function badgeTier(slug: string, mode: TierMode): Tier | undefined {
  const tiers = ratingEntries(slug)
    .filter((entry) => entry.mode === mode)
    .map((entry) => entry.cell.tier);
  return tiers.sort((a, b) => order(a) - order(b))[0];
}
