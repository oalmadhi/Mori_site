/** Search index for the site-wide search dialog. */
import type { APIRoute } from 'astro';
import { awakeners, covenants, equippablePosses, keywords, wheels } from '../lib/game';
import { REALM_LABEL, TYPE_LABEL, MAINSTAT_LABEL } from '../lib/labels';
import { getCollection } from 'astro:content';
import { compViews } from '../lib/comp-data';
import { glossary } from '../lib/knowledge';
import { gameModes } from '../lib/modes';
import { MODES } from '../engine/score.ts';

const PAGES = [
  { t: 'Tier list', u: '/tier-list/', a: 'best characters ranking strongest' },
  { t: 'Meta comps', u: '/comps/', a: 'teams best team comp' },
  { t: 'Auto-battle comps', u: '/comps/auto/', a: 'auto mode farming afk' },
  { t: 'Line-up builder', u: '/builder/', a: 'team builder planner partners synergy' },
  { t: 'D-Tide planner', u: '/builder/?m=endgame&tab=plan', a: 'd-effect zone five teams' },
  { t: 'Game modes', u: '/modes/', a: 'rulesets faded legacy astral reign' },
  { t: 'Glossary', u: '/guides/glossary/', a: 'keywords terms dictionary' },
  { t: 'Sources and method', u: '/about/', a: 'about credits how we rate' },
];

export const GET: APIRoute = async () => {
  const guides = await getCollection('guides');
  const entries = [
    ...PAGES.map((item) => ({ ...item, k: 'Page' })),
    ...compViews.map((view) => ({
      t: view.comp.name,
      u: `/comps/${view.comp.id}/`,
      k: 'Comp',
      s: `${view.comp.modes.map((mode) => MODES[mode].short).join(', ')} · ${view.comp.tagline}`,
      i: awakeners.find((item) => item.slug === view.lead)?.images.portrait,
      a: view.slugs.join(' '),
    })),
    ...guides.map((guide) => ({ t: guide.data.title, u: `/guides/${guide.id}/`, k: 'Guide', s: guide.data.description, a: guide.id.replace(/-/g, ' ') })),
    ...gameModes.map((mode) => ({ t: mode.name, u: `/modes/${mode.id}/`, k: 'Mode', s: mode.summary, a: mode.officialName ?? '' })),
    ...glossary.map((entry) => ({ t: entry.term, u: `/guides/glossary/#${entry.id}`, k: 'Term', s: entry.text })),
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
