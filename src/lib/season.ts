/** Works out the current D-Tide season, also when the synced data is a few weeks behind. */
import type { Realm } from './types.ts';

export interface SeasonLite {
  period: number;
  name?: string;
  start: string;
  end: string;
  realm?: Realm;
}

export interface SeasonNow extends SeasonLite {
  /** True when the season is past the synced data and was worked out from the ring rotation. */
  inferred: boolean;
}

/** The Realm Ring rotates in this order, one realm per two-week season. */
export const RING_ROTATION: Realm[] = ['CHAOS', 'CARO', 'ULTRA', 'AEQUOR'];
const SEASON_MS = 14 * 24 * 3600 * 1000;

export function seasonAt(seasons: SeasonLite[], now: number = Date.now()): SeasonNow | undefined {
  const sorted = [...seasons].sort((a, b) => a.period - b.period);
  for (const season of sorted) {
    if (Date.parse(season.start) <= now && now < Date.parse(season.end)) return { ...season, inferred: false };
  }
  const last = sorted[sorted.length - 1];
  if (!last?.realm) return undefined;
  const lastEnd = Date.parse(last.end);
  if (now < lastEnd) return undefined;
  const steps = Math.floor((now - lastEnd) / SEASON_MS) + 1;
  // Past a few seasons the guess is no longer worth showing.
  if (steps > 6) return undefined;
  const realm = RING_ROTATION[(RING_ROTATION.indexOf(last.realm) + steps) % RING_ROTATION.length];
  const start = lastEnd + (steps - 1) * SEASON_MS;
  return { period: last.period + steps, start: new Date(start).toISOString(), end: new Date(start + SEASON_MS).toISOString(), realm, inferred: true };
}

export function seasonAfter(season: SeasonNow): SeasonNow | undefined {
  if (!season.realm) return undefined;
  const realm = RING_ROTATION[(RING_ROTATION.indexOf(season.realm) + 1) % RING_ROTATION.length];
  const start = Date.parse(season.end);
  return { period: season.period + 1, start: new Date(start).toISOString(), end: new Date(start + SEASON_MS).toISOString(), realm, inferred: true };
}
