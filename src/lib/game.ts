/** Typed, build-time access to the synced game data. */
import awakenersJson from '../data/game/awakeners.json';
import wheelsJson from '../data/game/wheels.json';
import covenantsJson from '../data/game/covenants.json';
import possesJson from '../data/game/posses.json';
import keywordsJson from '../data/game/keywords.json';
import tagsJson from '../data/game/tags.json';
import metaJson from '../data/game/meta.json';
import dzoneJson from '../data/game/dzone.json';
import timelineJson from '../data/game/timeline.json';
import changesJson from '../data/game/changes.json';
import newsJson from '../data/game/news.json';
import type {
  AwakenerDetail,
  AwakenerLite,
  Covenant,
  DzoneData,
  GameMeta,
  Keyword,
  Posse,
  SearchTag,
  TimelineData,
  Wheel,
} from './types.ts';

export const awakeners = (awakenersJson as unknown as AwakenerLite[])
  .slice()
  .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
export const wheels = wheelsJson as unknown as Wheel[];
export const covenants = covenantsJson as unknown as Covenant[];
export const posses = possesJson as unknown as Posse[];
export const keywords = keywordsJson as unknown as Keyword[];
export const searchTags = tagsJson as unknown as SearchTag[];
export const meta = metaJson as unknown as GameMeta;
export const dzone = dzoneJson as unknown as DzoneData;
export const timeline = timelineJson as unknown as TimelineData;

export interface ChangeEntry {
  gameDataVersion: string;
  upstreamGeneratedAt?: string;
  added: { type: string; id: string; name: string }[];
  removed: { type: string; id: string; name: string }[];
  changed: { type: string; id: string; name: string }[];
}
export const changes = changesJson as unknown as ChangeEntry[];

/** An official announcement on Steam. Headline and link only: the text stays on Steam. */
export interface NewsItem {
  id: string;
  title: string;
  date: string;
  url: string;
  /** `update`: maintenance notes, version previews and other posts that change how the game plays. */
  kind: 'update' | 'news';
}
export const news = newsJson as unknown as NewsItem[];

const detailModules = import.meta.glob<{ default: AwakenerDetail }>('../data/game/awakeners/*.json', { eager: true });
const details = new Map<string, AwakenerDetail>();
for (const module of Object.values(detailModules)) details.set(module.default.slug, module.default);

export const awakenerById = new Map(awakeners.map((item) => [item.id, item]));
export const awakenerBySlug = new Map(awakeners.map((item) => [item.slug, item]));
export const wheelById = new Map(wheels.map((item) => [item.id, item]));
export const wheelBySlug = new Map(wheels.map((item) => [item.slug, item]));
export const covenantById = new Map(covenants.map((item) => [item.id, item]));
export const posseById = new Map(posses.map((item) => [item.id, item]));
export const tagById = new Map(searchTags.map((item) => [item.id, item]));

export function awakenerDetail(slug: string): AwakenerDetail {
  const detail = details.get(slug);
  if (!detail) throw new Error(`No awakener detail for "${slug}"`);
  return detail;
}

/** Posses that can actually be equipped in a line-up. */
export const equippablePosses = posses.filter((posse) => posse.equippable !== false);

/** Awakeners released within this many days count as new. */
const NEW_DAYS = 45;
export function isNew(releaseDate: string | undefined, now = new Date()): boolean {
  if (!releaseDate) return false;
  const age = now.getTime() - Date.parse(releaseDate);
  return age >= 0 && age < NEW_DAYS * 24 * 60 * 60 * 1000;
}

/** Which awakeners' community builds recommend each wheel, and at which tier. */
export interface GearUser {
  awakener: AwakenerLite;
  build: string;
  tier?: string;
  /** Position in the build's list (0 = first choice). */
  rank: number;
}

export const wheelUsers = new Map<string, GearUser[]>();
export const covenantUsers = new Map<string, GearUser[]>();
const TIER_RANK: Record<string, number> = { BIS_SSR: 0, BIS_SR: 1, ALT_SSR: 2, GOOD: 3 };

for (const awakener of awakeners) {
  const detail = details.get(awakener.slug);
  for (const build of detail?.builds ?? []) {
    for (const group of build.wheels ?? []) {
      for (const wheelId of group.wheelIds) {
        const list = wheelUsers.get(wheelId) ?? [];
        if (!list.some((user) => user.awakener.id === awakener.id)) {
          list.push({ awakener, build: build.label, tier: group.tier, rank: TIER_RANK[group.tier] ?? 9 });
        }
        wheelUsers.set(wheelId, list);
      }
    }
    (build.covenantIds ?? []).forEach((covenantId, index) => {
      const list = covenantUsers.get(covenantId) ?? [];
      const existing = list.find((user) => user.awakener.id === awakener.id);
      if (existing) existing.rank = Math.min(existing.rank, index);
      else list.push({ awakener, build: build.label, rank: index });
      covenantUsers.set(covenantId, list);
    });
  }
}
for (const list of [...wheelUsers.values(), ...covenantUsers.values()]) {
  list.sort((a, b) => a.rank - b.rank || a.awakener.name.localeCompare(b.awakener.name));
}

/** True when a covenant's full-set effect only works once per team. */
export function isTeamUnique(covenant: Covenant): boolean {
  return covenant.setEffects.some((effect) => effect.pieces === 6 && (effect.desc?.template ?? '').includes('{Team Unique}'));
}
