/** Everything the line-up builder needs in the browser: the engine's data bundle and the recent D-Tide seasons. */
import type { APIRoute } from 'astro';
import { engineData } from '../../lib/engine-data';
import { dzone, meta } from '../../lib/game';

export const GET: APIRoute = () => {
  const seasons = dzone.seasons.slice(-4).map(({ period, name, start, end, realm }) => ({ period, name, start, end, realm }));
  return new Response(JSON.stringify({ engine: engineData, seasons, version: meta.gameDataVersion }), {
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
};
