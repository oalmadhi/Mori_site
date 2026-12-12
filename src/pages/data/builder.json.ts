/** Everything the line-up builder needs in the browser: the engine's data bundle, the card kits for the play plan and the recent D-Tide seasons. */
import type { APIRoute } from 'astro';
import { engineData } from '../../lib/engine-data';
import { dzone, meta } from '../../lib/game';
import { playData } from '../../lib/play-data';

export const GET: APIRoute = () => {
  const seasons = dzone.seasons.slice(-4).map(({ period, name, start, end, realm }) => ({ period, name, start, end, realm }));
  return new Response(JSON.stringify({ engine: engineData, play: playData, seasons, version: meta.gameDataVersion }), {
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
};
