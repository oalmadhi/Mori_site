#!/usr/bin/env node
/**
 * Pulls the latest official Morimens announcement headlines from the Steam Web API.
 *
 *   node scripts/sync-news.mjs                # fetch from Steam
 *   node scripts/sync-news.mjs --from x.json  # read a saved API response instead (tests, offline work)
 *
 * Only the headline, date and link are kept: the text of a post stays on Steam. If Steam cannot be reached, or
 * answers with something unexpected, the existing file is left alone and the script still succeeds, so a Steam
 * outage never blocks a game data update. Nothing is written when the headlines did not change.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib/load.mjs';

const APP_ID = 3052450;
const API = `https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${APP_ID}&count=40&maxlength=1&format=json`;
const HUB = `https://store.steampowered.com/news/app/${APP_ID}`;
const OUT = path.join(ROOT, 'src/data/game/news.json');
const KEEP = 12;
/** The developer's own announcement feed. Press coverage and other feeds are left out. */
const OFFICIAL_FEED = 'steam_community_announcements';
/** Steam's own redirect to the full post. Anything else is replaced by the news hub address. */
const OFFICIAL_LINK = /^https:\/\/steamstore-a\.akamaihd\.net\/news\/externalpost\/steam_community_announcements\/\d{6,24}$/;
/** Posts that usually change how the game plays. They are marked on the site and listed in the weekly review. */
const UPDATE = /maintenance|patch notes?|hot ?fix|update (?:notes?|announcement|preview)|version (?:outlook|update)|known issues?|bug ?fix|balance/i;

function cleanTitle(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/^[\p{Extended_Pictographic}️‍\s]+/u, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

export function normalize(payload) {
  const items = payload?.appnews?.newsitems;
  if (!Array.isArray(items)) throw new Error('unexpected response shape');
  const seen = new Set();
  return items
    .filter((item) => item?.feedname === OFFICIAL_FEED && /^\d{6,24}$/.test(String(item.gid)) && Number.isFinite(item.date))
    .map((item) => {
      const title = cleanTitle(item.title);
      return {
        id: String(item.gid),
        title,
        date: new Date(item.date * 1000).toISOString(),
        url: OFFICIAL_LINK.test(String(item.url)) ? item.url : HUB,
        kind: UPDATE.test(title) ? 'update' : 'news',
      };
    })
    .filter((item) => item.title)
    .sort((a, b) => b.date.localeCompare(a.date))
    // A daily countdown is one story, not seven: keep the newest post of a numbered series.
    // Version numbers stay as they are, so the notes for two different patches are two stories.
    .filter((item) => {
      const series = item.title
        .toLowerCase()
        .replace(/\d+(?:\.\d+)+|\d+/g, (number) => (number.includes('.') ? number : '#'))
        .replace(/s\b/g, '');
      if (seen.has(series)) return false;
      seen.add(series);
      return true;
    })
    .slice(0, KEEP);
}

async function load() {
  const from = process.argv.includes('--from') ? process.argv[process.argv.indexOf('--from') + 1] : undefined;
  if (from) return JSON.parse(fs.readFileSync(path.resolve(from), 'utf8'));
  const response = await fetch(API, { signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`Steam answered ${response.status}`);
  return response.json();
}

async function main() {
  let news;
  try {
    news = normalize(await load());
    if (news.length === 0) throw new Error('no official posts in the response');
  } catch (cause) {
    console.log(`Official news: left unchanged (${cause.message}).`);
    return;
  }
  const next = `${JSON.stringify(news, null, 2)}\n`;
  const previous = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (next === previous) {
    console.log(`Official news: no change (${news.length} headlines).`);
    return;
  }
  const known = new Set(previous ? JSON.parse(previous).map((item) => item.id) : []);
  const fresh = news.filter((item) => !known.has(item.id));
  fs.writeFileSync(OUT, next);
  console.log(`Official news: ${news.length} headlines${fresh.length ? `, new: ${fresh.map((item) => item.title).join(' | ')}` : ''}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(ROOT, 'scripts/sync-news.mjs')) await main();
