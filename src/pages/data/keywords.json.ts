/** Keyword definitions for tooltips, loaded on first hover. */
import type { APIRoute } from 'astro';
import { keywords } from '../../lib/game';
import { keywordId, renderText } from '../../lib/describe';

export const GET: APIRoute = () => {
  const entries: Record<string, { n: string; d: string }> = {};
  for (const keyword of keywords) {
    const text = renderText(keyword.desc);
    if (!text) continue;
    const entry = { n: keyword.name, d: text.length > 900 ? `${text.slice(0, 880).trimEnd()}… (see the Glossary for the full text)` : text };
    entries[keywordId(keyword.name)] = entry;
    for (const alias of keyword.aliases ?? []) entries[keywordId(alias)] ??= entry;
  }
  return new Response(JSON.stringify(entries), { headers: { 'Content-Type': 'application/json' } });
};
