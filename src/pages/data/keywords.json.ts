/** Keyword, mechanic and generated-card definitions for tooltips, loaded on first hover. */
import type { APIRoute } from 'astro';
import { tipEntries } from '../../lib/terms.ts';

export const GET: APIRoute = () => new Response(JSON.stringify(tipEntries()), { headers: { 'Content-Type': 'application/json' } });
