/**
 * Says whether our written opinion on an Awakener still matches their current kit.
 *
 * Facts sync on their own every day. Opinions are reviewed by a person, so they can lag behind a balance patch
 * or a new release. Pages use this to say so instead of quietly showing a stale rating.
 */
import reviewedJson from '../data/knowledge/reviewed.json';
import { awakenerBySlug, awakenerDetail } from './game';
import { kitFingerprint } from './fingerprint.ts';
import { profileBySlug, ratings } from './knowledge';

export const reviewed = reviewedJson as unknown as { updated: string; gameDataVersion: string; kits: Record<string, string> };

/** `new`: no rating or write-up yet. `changed`: the kit was edited after our last review. */
export type ReviewState = 'current' | 'changed' | 'new';

const cache = new Map<string, ReviewState>();
export function reviewState(slug: string): ReviewState {
  let state = cache.get(slug);
  if (!state) {
    const known = reviewed.kits[slug];
    if (!profileBySlug.has(slug) || !ratings[slug]) state = 'new';
    else if (known && known !== kitFingerprint(awakenerDetail(slug))) state = 'changed';
    else state = 'current';
    cache.set(slug, state);
  }
  return state;
}

/** Display names of the given Awakeners whose kit changed after our last review. */
export function changedAmong(slugs: readonly string[]): string[] {
  return slugs.filter((slug) => reviewState(slug) === 'changed').map((slug) => awakenerBySlug.get(slug)?.displayName ?? slug);
}

/** "4 December 2026" */
export const reviewedOn = new Date(reviewed.updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
