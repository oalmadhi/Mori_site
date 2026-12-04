#!/usr/bin/env node
/**
 * The review list: what changed in the game since we last checked our opinions against it.
 *
 * Facts (cards, numbers, banners) sync and publish on their own. Opinions (ratings, write-ups, meta comps)
 * only change when a person approves them. This script is the bridge: it compares today's data with the
 * snapshot taken at the last review and says, in a few lines, what deserves a look.
 *
 *   node scripts/review.mjs               # print the report as Markdown
 *   node scripts/review.mjs --out file.md # write it to a file as well
 *   node scripts/review.mjs --mark        # record that every opinion was reviewed against today's data
 *
 * In GitHub Actions it also sets the outputs `needs_review` and `title`.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, awakenerDetails, game, hasKnowledge, knowledge } from './lib/load.mjs';
import { kitFingerprint } from '../src/lib/fingerprint.ts';

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const REVIEWED = path.join(ROOT, 'src/data/knowledge/reviewed.json');
const STEAM_NEWS = 'https://store.steampowered.com/news/app/3052450';
const REALM = { CHAOS: 'Chaos', AEQUOR: 'Aequor', CARO: 'Caro', ULTRA: 'Ultra' };

const meta = game('meta.json');
const details = awakenerDetails();
const today = new Date();
const day = (value) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const isoDay = (value) => new Date(value).toISOString().slice(0, 10);
/** Names come from upstream data and end up in a GitHub issue: no mentions, links or markup may survive. */
const plain = (value) => String(value ?? '').replace(/[@`<>[\]()|*_~#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
const list = (items, max = 12) => {
  const names = items.map(plain);
  return names.length > max ? `${names.slice(0, max).join(', ')} and ${names.length - max} more` : names.join(', ');
};

const kits = Object.fromEntries(details.map((detail) => [detail.slug, kitFingerprint(detail)]));

if (args.includes('--mark')) {
  const stamp = { updated: isoDay(today), gameDataVersion: meta.gameDataVersion, upstreamGeneratedAt: meta.upstream?.generatedAt, kits };
  fs.writeFileSync(REVIEWED, `${JSON.stringify(stamp, null, 2)}\n`);
  console.log(`Marked ${details.length} kits as reviewed against game data ${meta.gameDataVersion} on ${stamp.updated}.`);
  process.exit(0);
}

const reviewed = hasKnowledge('reviewed.json') ? knowledge('reviewed.json') : { kits: {} };
const profiles = new Set(knowledge('profiles.json').map((profile) => profile.slug));
const ratings = knowledge('ratings.json');
const comps = hasKnowledge('comps.json') ? knowledge('comps.json') : [];

// What needs a decision.
const fresh = details.filter((detail) => !(detail.slug in reviewed.kits) || !profiles.has(detail.slug) || !ratings[detail.slug]);
const freshSlugs = new Set(fresh.map((detail) => detail.slug));
const changed = details.filter((detail) => !freshSlugs.has(detail.slug) && reviewed.kits[detail.slug] !== kits[detail.slug]);
const changedSlugs = new Set(changed.map((detail) => detail.slug));
const touchedComps = comps.filter((comp) => comp.members.some((member) => changedSlugs.has(member.slug)));
const versionMoved = reviewed.gameDataVersion && reviewed.gameDataVersion !== meta.gameDataVersion;

// The validator's review list (low-rated comps, orphaned entries and so on) comes along unchanged.
const reportFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mori-review-')), 'validation.json');
spawnSync(process.execPath, [path.join(ROOT, 'scripts/validate-data.mjs'), '--json', reportFile], { encoding: 'utf8' });
const validation = fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')) : { errors: ['The validator did not run.'], warnings: [] };
const otherWarnings = validation.warnings.filter((line) => !/^no (written profile|tier rating) yet/.test(line));

// What moved in the game since the last review.
const since = reviewed.upstreamGeneratedAt ? Date.parse(reviewed.upstreamGeneratedAt) : 0;
const log = game('changes.json').filter((entry) => !entry.upstreamGeneratedAt || Date.parse(entry.upstreamGeneratedAt) > since);
const collect = (key, types) => [...new Set(log.flatMap((entry) => entry[key]).filter((item) => types.includes(item.type)).map((item) => item.name))];
const newGear = collect('added', ['wheel', 'covenant', 'posse']);
const removed = collect('removed', ['awakener', 'wheel', 'covenant', 'posse']);

// Official posts since the last review that may change how the game plays.
const lastReview = reviewed.updated ? Date.parse(reviewed.updated) : 0;
const posts = game('news.json').filter((item) => item.kind === 'update' && Date.parse(item.date) >= lastReview);

const seasons = game('dzone.json').seasons;
const season = seasons.find((item) => Date.parse(item.start) <= today && today <= Date.parse(item.end));
const nextSeason = seasons.find((item) => Date.parse(item.start) > today);
const timeline = game('timeline.json');
const live = (item) => item.start && item.end && Date.parse(item.start) <= today && today <= Date.parse(item.end);
const soon = (item) => item.start && Date.parse(item.start) > today && Date.parse(item.start) - today < 14 * 86_400_000;
const bannerLine = (banner) => {
  const names = [...new Set((banner.rateUps ?? []).map((entry) => entry.name).filter(Boolean))];
  return `${plain(banner.title)}${names.length ? ` (${list(names, 6)})` : ''}`;
};

const decisions = [];
if (validation.errors.length) decisions.push(`**The data check fails**, so nothing new can publish until this is fixed:\n${validation.errors.slice(0, 8).map((line) => `  - ${line.replace(/[@`<>[\]|]/g, '').slice(0, 300)}`).join('\n')}`);
if (fresh.length) {
  decisions.push(
    `**New Awakeners (${fresh.length}):** ${list(fresh.map((detail) => detail.name))}. They are already in the database and the builder, with roles estimated from their cards. Each needs a tier rating, a short write-up, and a look at whether a meta comp should include them.`,
  );
}
if (changed.length) {
  decisions.push(
    `**Kits changed since the last review (${changed.length}):** ${list(changed.map((detail) => detail.name))}. Their card text on the site is already current. Their ratings and write-ups may be out of date.` +
      (touchedComps.length ? ` Meta comps that use them: ${list(touchedComps.map((comp) => comp.name))}.` : ''),
  );
}
if (versionMoved) {
  decisions.push(
    `**The game moved from ${reviewed.gameDataVersion} to ${meta.gameDataVersion}.** Skim the [official patch notes](${STEAM_NEWS}) for rule or mode changes: the game mode pages and guides are written by hand.`,
  );
}
for (const line of otherWarnings) decisions.push(line.charAt(0).toUpperCase() + line.slice(1).replace(/[@`<>[\]|]/g, '').slice(0, 300));

const moved = [];
if (season) moved.push(`D-Tide: season ${season.period} (${REALM[season.realm] ?? season.realm ?? 'no realm'}) runs until ${day(season.end)}.${nextSeason ? ` Next: ${REALM[nextSeason.realm] ?? nextSeason.realm ?? 'not announced'}.` : ''}`);
const liveBanners = (timeline.banners ?? []).filter(live);
const soonBanners = (timeline.banners ?? []).filter(soon);
if (liveBanners.length) moved.push(`Banners now: ${liveBanners.map(bannerLine).join('. ')}.`);
if (soonBanners.length) moved.push(`Banners starting soon: ${soonBanners.map((banner) => `${bannerLine(banner)} on ${day(banner.start)}`).join('. ')}.`);
if (posts.length) moved.push(`Official posts since the last review: ${posts.slice(0, 6).map((item) => `[${plain(item.title)}](${item.url})`).join(', ')}.`);
if (newGear.length) moved.push(`New gear the builder already uses: ${list(newGear)}.`);
if (removed.length) moved.push(`Removed upstream: ${list(removed)}.`);
if (log.length) moved.push(`${log.length} fact update${log.length === 1 ? '' : 's'} published since the last review.`);

const needsReview = decisions.length > 0;
const title = `Weekly review: ${needsReview ? `${decisions.length} thing${decisions.length === 1 ? '' : 's'} to check` : 'nothing to do'} (${day(today)})`;
const lines = [
  `Game data **${meta.gameDataVersion}**, synced from SKeyDB on ${meta.upstream?.generatedAt ? day(meta.upstream.generatedAt) : 'an unknown date'}. Opinions were last reviewed on ${reviewed.updated ? day(reviewed.updated) : 'no recorded date'}.`,
  '',
  '### Needs a decision',
  '',
  ...(needsReview ? decisions.map((line) => `- ${line}`) : ['Nothing. Ratings, write-ups and comps still match the game data.']),
  '',
  '### In the game',
  '',
  ...(moved.length ? moved.map((line) => `- ${line}`) : ['- No changes since the last review.']),
  '',
  '### What to do',
  '',
  ...(needsReview
    ? [
        '1. Open Claude Code on this repository and say: **Do the weekly review.** It follows `docs/REVIEW.md`, updates the ratings, write-ups and comps, and opens a pull request with a short summary.',
        '2. Read the summary. Merge the pull request if you agree. The site updates a few minutes later.',
        '',
        'Until then nothing is wrong on the site: facts are current, and pages for changed Awakeners carry a note that our opinion is being re-checked.',
      ]
    : ['Nothing. You can close this.']),
  '',
];
const report = lines.join('\n');

const out = option('--out');
if (out) fs.writeFileSync(path.resolve(out), report);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `needs_review=${needsReview}\ntitle=${title}\n`);
console.log(`# ${title}\n\n${report}`);
