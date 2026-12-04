/** Search index for the site-wide search dialog. */
import type { APIRoute } from 'astro';
import { awakeners, covenants, equippablePosses, keywords, wheels } from '../lib/game';
import { REALM_LABEL, TYPE_LABEL, MAINSTAT_LABEL } from '../lib/labels';

export const GET: APIRoute = () => {
  const entries = [
    ...awakeners.map((item) => ({
      t: item.displayName,
      u: `/awakeners/${item.slug}/`,
      k: 'Awakener',
      s: `${REALM_LABEL[item.realm]} · ${TYPE_LABEL[item.type]} · ${item.rarity}`,
      i: item.images.portrait,
    })),
    ...wheels.map((item) => ({
      t: item.name,
      u: `/wheels/${item.slug}/`,
      k: 'Wheel',
      s: `${item.rarity} · ${MAINSTAT_LABEL[item.mainstat]}`,
      i: item.images.mini,
    })),
    ...covenants.map((item) => ({ t: item.name, u: `/covenants/#${item.slug}`, k: 'Covenant', i: item.images.icon })),
    ...equippablePosses.map((item) => ({ t: item.name, u: `/posses/#${item.slug}`, k: 'Posse', i: item.images.icon })),
    ...keywords.map((item) => ({ t: item.name, u: `/guides/glossary/#${item.id.replace(/^overlay\.global\./, '')}`, k: 'Term', a: (item.aliases ?? []).join(' ') })),
  ];
  return new Response(JSON.stringify(entries), { headers: { 'Content-Type': 'application/json' } });
};
