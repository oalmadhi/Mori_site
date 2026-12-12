/**
 * Words in card text that have their own description: shared keywords, an Awakener's own mechanics and the
 * cards a kit generates. One place decides the tooltip key and the colour, for the pages and for the tooltip data.
 */
import { keywordId, renderHtml, renderText, type Term, type TermResolver } from './describe.ts';
import { awakenerDetail, awakeners, keywords } from './game.ts';
import type { AwakenerDetail, Desc, TextColor } from './types.ts';

/** The game prints a keyword with no colour of its own in this one. */
const DEFAULT_COLOR: TextColor = 'misc';

export interface TipEntry {
  /** Name. */
  n: string;
  /** Description as plain text. */
  d: string;
  /** Colour family. */
  c?: string;
}

const MAX_TIP = 900;
const clip = (text: string) => (text.length > MAX_TIP ? `${text.slice(0, MAX_TIP - 20).trimEnd()}… (see the Glossary for the full text)` : text);

interface Known {
  key: string;
  entry: TipEntry;
}

const shared = new Map<string, Known>();
for (const keyword of keywords) {
  const text = renderText(keyword.desc);
  const color = keyword.color ?? DEFAULT_COLOR;
  const key = keywordId(keyword.name);
  // A keyword with no description still gets its colour, just no tooltip.
  const known: Known = { key: text ? key : '', entry: { n: keyword.name, d: clip(text), c: color } };
  if (!shared.has(key)) shared.set(key, known);
  for (const alias of keyword.aliases ?? []) if (!shared.has(keywordId(alias))) shared.set(keywordId(alias), { ...known, key: text ? keywordId(alias) : '' });
}

const own = new Map<string, { overlays: Map<string, Known>; cards: Map<string, Known> }>();

function ownTerms(slug: string) {
  const cached = own.get(slug);
  if (cached) return cached;
  const built = { overlays: new Map<string, Known>(), cards: new Map<string, Known>() };
  let detail: AwakenerDetail | undefined;
  try {
    detail = awakenerDetail(slug);
  } catch {
    detail = undefined;
  }
  for (const overlay of detail?.overlays ?? []) {
    const text = renderText(overlay.desc);
    const id = keywordId(overlay.name);
    if (!built.overlays.has(id)) built.overlays.set(id, { key: text ? `${slug}--${id}` : '', entry: { n: overlay.name, d: clip(text), c: overlay.color ?? DEFAULT_COLOR } });
  }
  for (const card of detail?.derivedSkills ?? []) {
    const text = renderText(card.desc as Desc | undefined);
    if (!text) continue;
    const cost = card.cost === undefined || card.cost === '' ? '' : `Generated card. Costs ${card.cost} Arithmetica.\n`;
    const known: Known = { key: `${slug}--card-${keywordId(card.name)}`, entry: { n: card.name, d: clip(`${cost}${text}`) } };
    if (!built.cards.has(keywordId(card.name))) built.cards.set(keywordId(card.name), known);
    built.cards.set(card.id, known);
  }
  own.set(slug, built);
  return built;
}

const asTerm = (known: Known | undefined): Term | undefined => (known ? { key: known.key || undefined, color: known.entry.c } : undefined);

/**
 * The resolver for one Awakener's text, or for shared text (wheels, Posses, Covenants) when no owner is given.
 * An Awakener's own mechanic wins over a shared keyword of the same name.
 */
export function termResolver(owner?: string): TermResolver {
  const mine = owner ? ownTerms(owner) : undefined;
  return (kind, name, id) => {
    const key = keywordId(name);
    if (kind === 'kw' || kind === 'overlay') return asTerm(mine?.overlays.get(key) ?? shared.get(key)) ?? (kind === 'kw' ? { color: DEFAULT_COLOR } : undefined);
    if (kind === 'derived') return asTerm((id ? mine?.cards.get(id) : undefined) ?? mine?.cards.get(key));
    return undefined;
  };
}

/** Everything a tooltip can show, by key. */
export function tipEntries(): Record<string, TipEntry> {
  const entries: Record<string, TipEntry> = {};
  for (const known of shared.values()) if (known.key) entries[known.key] ??= known.entry;
  for (const item of awakeners) {
    const mine = ownTerms(item.slug);
    for (const known of [...mine.overlays.values(), ...mine.cards.values()]) if (known.key) entries[known.key] ??= known.entry;
  }
  return entries;
}

/** A card's or Posse's full text as safe HTML, coloured and with tooltips. `owner` is the Awakener's slug. */
export function cardHtml(desc: object | undefined, owner?: string): string {
  return renderHtml(desc as Desc | undefined, { term: termResolver(owner) });
}
