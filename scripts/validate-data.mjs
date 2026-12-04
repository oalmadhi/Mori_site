#!/usr/bin/env node
/**
 * Checks the synced game data and our editorial layer before anything is published.
 *
 *   node scripts/validate-data.mjs                 # print the result
 *   node scripts/validate-data.mjs --json out.json # also write it for the workflows
 *
 * Errors stop a deploy: broken references, illegal teams, missing files. Warnings never do. They are the
 * review list, the things a person should look at (a new Awakener without a rating, for example), and the
 * weekly review picks them up from here.
 */
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { ROOT, awakenerDetails, engineSources, game, hasKnowledge, knowledge } from './lib/load.mjs';
import { MECHANICS, MODE_LIST, ROLES, TIERS, buildEngineData, nominalKey, rateTeam } from '../src/engine/index.ts';
import { FLOW_GOALS, findCard } from '../src/lib/flow.ts';

const errors = [];
const warnings = [];
const error = (message) => errors.push(message);
const warn = (message) => warnings.push(message);

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const REALMS = ['CHAOS', 'AEQUOR', 'CARO', 'ULTRA'];
const AVAILABILITY = ['PERMANENT', 'WELFARE', 'LIMITED_FADED_LEGACY', 'LIMITED_ASTRAL_REIGN', 'EVENT', 'BATTLE_PASS'];
const MAINSTATS = ['ALIEMUS_REGEN', 'CRIT_DMG', 'CRIT_RATE', 'DEATH_RESISTANCE', 'DMG_AMP', 'KEYFLARE_REGEN', 'REALM_MASTERY', 'SIGIL_YIELD'];
const MODE_IDS = MODE_LIST.map((mode) => mode.id);
const INVEST = ['E0', 'E1', 'E2', 'E3', 'OE', 'AA'];

const slug = z.string().regex(SLUG);
const text = z.string().trim().min(1);
const image = z.string().regex(/^assets\/game\/[a-z0-9/.-]+\.webp$/);
const desc = z.looseObject({ template: z.string(), args: z.record(z.string(), z.looseObject({ kind: z.enum(['fixed', 'scaling', 'linear', 'computed']) })).optional() });

/** Runs a schema over every item of a list and reports problems with the item's own name. */
function check(label, list, schema, nameOf = (item) => item?.slug ?? item?.id ?? '?') {
  if (!Array.isArray(list)) {
    error(`${label}: expected a list`);
    return [];
  }
  for (const item of list) {
    const result = schema.safeParse(item);
    if (result.success) continue;
    for (const issue of result.error.issues.slice(0, 4)) error(`${label} ${nameOf(item)}: ${issue.path.join('.') || '(root)'} ${issue.message}`);
  }
  return list;
}

function unique(label, list, key) {
  const seen = new Set();
  for (const item of list) {
    const value = item?.[key];
    if (seen.has(value)) error(`${label}: duplicate ${key} "${value}"`);
    seen.add(value);
  }
  return seen;
}

/** A file under src/data must parse. Returns undefined (and records the error) when it does not. */
function load(reader, name) {
  try {
    return reader(name);
  } catch (cause) {
    error(`${name}: cannot be read (${cause.message})`);
    return undefined;
  }
}

// ---------------------------------------------------------------------------------------------- game data

const meta = load(game, 'meta.json') ?? {};
const awakeners = check(
  'awakener',
  load(game, 'awakeners.json'),
  z.looseObject({
    id: z.string().regex(/^awakener-\d+$/),
    slug,
    name: text,
    displayName: text,
    realm: z.enum(REALMS),
    rarity: z.enum(['Genesis', 'SSR', 'SR']),
    type: z.enum(['ASSAULT', 'CHORUS', 'WARDEN']),
    availability: z.enum(AVAILABILITY),
    releaseDate: z.string().regex(DATE).optional(),
    tags: z.array(z.string()).default([]),
    images: z.looseObject({ card: image.optional(), portrait: image.optional() }),
    signatureWheelIds: z.array(z.string()).optional(),
    posseIds: z.array(z.string()).optional(),
  }),
);
const wheels = check(
  'wheel',
  load(game, 'wheels.json'),
  z.looseObject({
    id: z.string().regex(/^wheel-\d+$/),
    slug,
    name: text,
    rarity: z.enum(['SSR', 'SR', 'R', 'N']),
    realm: z.enum([...REALMS, 'NEUTRAL']),
    mainstat: z.enum(MAINSTATS),
    availability: z.enum(AVAILABILITY),
    ownerAwakenerId: z.string().optional(),
    images: z.looseObject({ art: image.optional(), mini: image.optional() }),
    desc: desc.optional(),
    skeydbUrl: z.url(),
  }),
);
const covenants = check(
  'covenant',
  load(game, 'covenants.json'),
  z.looseObject({
    id: z.string().regex(/^covenant-\d+$/),
    slug,
    name: text,
    images: z.looseObject({ icon: image.optional() }),
    setEffects: z.array(z.looseObject({ pieces: z.number().int().positive(), desc: desc.optional() })).min(1),
    skeydbUrl: z.url(),
  }),
);
const posses = check(
  'posse',
  load(game, 'posses.json'),
  z.looseObject({
    id: z.string().regex(/^posse-\d+$/),
    slug,
    name: text,
    realm: z.enum([...REALMS, 'OTHER', 'FADED_LEGACY']),
    ownerAwakenerId: z.string().optional(),
    images: z.looseObject({ icon: image.optional() }),
    desc: desc.optional(),
    skeydbUrl: z.url(),
  }),
);
const keywords = check('keyword', load(game, 'keywords.json'), z.looseObject({ id: z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/), name: text, desc: desc.optional() }));
check('search tag', load(game, 'tags.json'), z.looseObject({ id: z.string().min(1), label: text }));

const awakenerIds = unique('awakeners', awakeners, 'id');
const awakenerSlugs = unique('awakeners', awakeners, 'slug');
const wheelIds = unique('wheels', wheels, 'id');
const wheelSlugs = unique('wheels', wheels, 'slug');
const covenantIds = unique('covenants', covenants, 'id');
unique('covenants', covenants, 'slug');
const posseIds = unique('posses', posses, 'id');
const posseSlugs = unique('posses', posses, 'slug');
unique('keywords', keywords, 'id');

for (const [key, list] of Object.entries({ awakeners, wheels, covenants, posses, keywords })) {
  if (meta.counts?.[key] !== list.length) error(`meta.json: counts.${key} is ${meta.counts?.[key]}, the file has ${list.length}`);
  if (list.length === 0) error(`${key}: the list is empty`);
}
if (typeof meta.gameDataVersion !== 'string' || !/^[0-9A-Za-z][0-9A-Za-z._-]{0,39}$/.test(meta.gameDataVersion)) error('meta.json: gameDataVersion is missing or not a plain version string');

// References between records.
for (const wheel of wheels) {
  if (wheel.ownerAwakenerId && !awakenerIds.has(wheel.ownerAwakenerId)) error(`wheel ${wheel.slug}: unknown owner ${wheel.ownerAwakenerId}`);
}
for (const posse of posses) {
  if (posse.ownerAwakenerId && !awakenerIds.has(posse.ownerAwakenerId)) error(`posse ${posse.slug}: unknown owner ${posse.ownerAwakenerId}`);
}
for (const awakener of awakeners) {
  for (const id of awakener.signatureWheelIds ?? []) if (!wheelIds.has(id)) error(`awakener ${awakener.slug}: unknown signature wheel ${id}`);
  for (const id of awakener.posseIds ?? []) if (!posseIds.has(id)) error(`awakener ${awakener.slug}: unknown posse ${id}`);
}

// One detail file per awakener, and nothing else in the folder.
const detailDir = path.join(ROOT, 'src/data/game/awakeners');
const detailFiles = fs.existsSync(detailDir) ? fs.readdirSync(detailDir).filter((name) => name.endsWith('.json')) : [];
for (const name of detailFiles) {
  if (!awakenerSlugs.has(name.replace(/\.json$/, ''))) error(`awakeners/${name}: no such awakener in awakeners.json`);
}
let details = [];
try {
  details = awakenerDetails();
} catch (cause) {
  error(`awakener details: ${cause.message}`);
}
const detailSchema = z.looseObject({
  skeydbUrl: z.url(),
  skills: z.array(z.looseObject({ id: z.string(), name: text, slot: z.string(), desc: desc.optional() })).min(1),
  talents: z.array(z.looseObject({ id: z.string(), name: text, desc: desc.optional() })).optional(),
  enlightens: z.array(z.looseObject({ id: z.string(), name: text, slot: z.string(), desc: desc.optional() })).optional(),
  builds: z
    .array(
      z.looseObject({
        id: z.string(),
        label: text,
        covenantIds: z.array(z.string()).optional(),
        wheels: z.array(z.looseObject({ tier: z.enum(['BIS_SSR', 'ALT_SSR', 'BIS_SR', 'GOOD']), wheelIds: z.array(z.string()) })).optional(),
      }),
    )
    .optional(),
});
check('awakener detail', details, detailSchema);
for (const [index, detail] of details.entries()) {
  const lite = awakeners[index];
  if (detail.id !== lite.id || detail.slug !== lite.slug) error(`awakeners/${lite.slug}.json: does not match its entry in awakeners.json`);
  for (const build of detail.builds ?? []) {
    for (const id of build.covenantIds ?? []) if (!covenantIds.has(id)) error(`awakener ${detail.slug}: build "${build.label}" names unknown covenant ${id}`);
    for (const entry of build.wheels ?? []) for (const id of entry.wheelIds) if (!wheelIds.has(id)) error(`awakener ${detail.slug}: build "${build.label}" names unknown wheel ${id}`);
  }
}

// Every picture a page points at must exist.
const imageRefs = [
  ...awakeners.flatMap((item) => [item.images?.card, item.images?.portrait]),
  ...wheels.flatMap((item) => [item.images?.art, item.images?.mini]),
  ...covenants.map((item) => item.images?.icon),
  ...posses.map((item) => item.images?.icon),
].filter(Boolean);
const missingImages = [...new Set(imageRefs)].filter((file) => !fs.existsSync(path.join(ROOT, 'public', file)));
for (const file of missingImages.slice(0, 10)) error(`image missing on disk: public/${file}`);
if (missingImages.length > 10) error(`...and ${missingImages.length - 10} more missing images`);
for (const item of awakeners) if (!item.images?.portrait) warn(`awakener ${item.slug} has no portrait yet`);

// D-Tide seasons and the banner timeline.
const dzone = load(game, 'dzone.json') ?? {};
const seasons = check(
  'D-Tide season',
  dzone.seasons,
  z.looseObject({ id: z.string(), period: z.number().int(), name: text, start: z.iso.datetime(), end: z.iso.datetime(), realm: z.enum(REALMS).optional() }),
);
for (const [index, season] of seasons.entries()) {
  if (!(Date.parse(season.end) > Date.parse(season.start))) error(`D-Tide season ${season.id}: ends before it starts`);
  if (index > 0 && Date.parse(season.start) < Date.parse(seasons[index - 1].start)) error(`D-Tide season ${season.id}: seasons are out of order`);
}
if (!Array.isArray(dzone.details)) error('dzone.json: details missing');
else for (const detail of dzone.details) if (!seasons.some((season) => season.id === detail.id)) error(`dzone.json: details for unknown season ${detail.id}`);
const now = Date.now();
if (seasons.length && !seasons.some((season) => Date.parse(season.start) <= now && now <= Date.parse(season.end))) {
  warn('no D-Tide season covers today: the season list from upstream is behind');
}
const timeline = load(game, 'timeline.json') ?? {};
const timed = z.looseObject({ id: z.string(), title: text, start: z.iso.datetime().optional(), end: z.iso.datetime().optional() });
check('banner', timeline.banners, timed);
check('event', timeline.events, timed);
check('patch', timeline.patches, timed);
check(
  'change log entry',
  load(game, 'changes.json'),
  z.looseObject({ gameDataVersion: z.string(), added: z.array(z.object({ type: z.string(), id: z.string(), name: z.string() })), removed: z.array(z.any()), changed: z.array(z.any()) }),
  (item) => item?.gameDataVersion,
);
check(
  'news item',
  load(game, 'news.json'),
  z.strictObject({
    id: z.string().regex(/^\d{6,24}$/),
    title: text.max(140),
    date: z.iso.datetime(),
    url: z.string().regex(/^https:\/\/(?:steamstore-a\.akamaihd\.net\/news\/externalpost\/steam_community_announcements\/\d{6,24}|store\.steampowered\.com\/news\/app\/\d+)$/),
    kind: z.enum(['update', 'news']),
  }),
  (item) => item?.id,
);
const upstreamAge = meta.upstream?.generatedAt ? (now - Date.parse(meta.upstream.generatedAt)) / 86_400_000 : undefined;
if (upstreamAge !== undefined && upstreamAge > 45) warn(`game data was last exported upstream ${Math.round(upstreamAge)} days ago: check that SKeyDB is still maintained`);

// ---------------------------------------------------------------------------------------------- our analysis

const strength = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const mechanics = z.partialRecord(z.enum(MECHANICS), strength);
const profiles = check(
  'profile',
  load(knowledge, 'profiles.json'),
  z.strictObject({
    slug,
    summary: text,
    playstyle: z.array(text).min(1),
    strengths: z.array(text).min(1),
    weaknesses: z.array(text).min(1),
    teamNote: text,
    investment: text,
    roles: z.array(z.enum(ROLES)).min(1),
    damage: z.strictObject({ source: z.enum(['command', 'exalt', 'mixed', 'passive', 'none']), profile: z.array(z.string()) }),
    provides: mechanics,
    // Effects in `provides` that only exist from an Enlighten level, such as { "vulnerable": "E1" }.
    unlocks: z.partialRecord(z.enum(MECHANICS), z.enum(['E1', 'E2', 'E3', 'OE', 'AA'])).optional(),
    wants: mechanics,
    avoids: z.array(z.enum(MECHANICS)),
    auto: z.strictObject({ score: z.number().int().min(1).max(5), reasons: z.array(text).min(1) }),
    keyCards: z.array(z.string()),
  }),
);
unique('profiles', profiles, 'slug');
for (const profile of profiles) if (!awakenerSlugs.has(profile.slug)) warn(`profile "${profile.slug}" has no awakener: upstream renamed or removed it`);
for (const profile of profiles) {
  for (const id of Object.keys(profile.unlocks ?? {})) {
    if (!profile.provides[id]) error(`profile ${profile.slug}: "unlocks" names ${id}, which is not in "provides"`);
  }
}

const cell = z.strictObject({ tier: z.enum(TIERS), at: z.enum(INVEST).optional() });
const modeRating = z.strictObject({ carry: cell.optional(), support: cell.optional() }).refine((value) => value.carry || value.support, 'needs a carry or support rating');
const ratingSchema = z.strictObject({ story: modeRating, endgame: modeRating, confidence: z.enum(['high', 'medium', 'low']), note: z.string().optional() });
const ratings = load(knowledge, 'ratings.json') ?? {};
for (const [key, value] of Object.entries(ratings)) {
  const result = ratingSchema.safeParse(value);
  if (!result.success) for (const issue of result.error.issues.slice(0, 3)) error(`rating ${key}: ${issue.path.join('.')} ${issue.message}`);
  if (!awakenerSlugs.has(key)) warn(`rating "${key}" has no awakener: upstream renamed or removed it`);
}

const profiled = new Set(profiles.map((profile) => profile.slug));
const needProfile = awakeners.filter((item) => !profiled.has(item.slug)).map((item) => item.name);
const needRating = awakeners.filter((item) => !ratings[item.slug]).map((item) => item.name);
if (needProfile.length) warn(`no written profile yet (roles are estimated from the cards): ${needProfile.join(', ')}`);
if (needRating.length) warn(`no tier rating yet: ${needRating.join(', ')}`);

const rules = load(knowledge, 'rules.json') ?? { exclusive: [], pairs: [] };
const rulesOk = z
  .strictObject({
    exclusive: z.array(z.array(slug).min(2)),
    pairs: z.array(z.strictObject({ a: slug, b: slug, bonus: z.number(), why: text })),
    explorationWheels: z.array(z.strictObject({ slug, why: text })).optional(),
  })
  .safeParse(rules);
if (!rulesOk.success) for (const issue of rulesOk.error.issues) error(`rules.json: ${issue.path.join('.')} ${issue.message}`);
for (const group of rules.exclusive ?? []) for (const item of group) if (!awakenerSlugs.has(item)) error(`rules.json: exclusive group names unknown awakener "${item}"`);
for (const pair of rules.pairs ?? []) for (const item of [pair.a, pair.b]) if (!awakenerSlugs.has(item)) error(`rules.json: pair names unknown awakener "${item}"`);
for (const item of rules.explorationWheels ?? []) if (!wheelSlugs.has(item.slug)) error(`rules.json: unknown exploration wheel "${item.slug}"`);

const sources = check('source', load(knowledge, 'sources.json'), z.strictObject({ id: slug, name: text, url: z.url(), kind: z.enum(['data', 'reference', 'official']), license: z.string().optional(), use: text, checked: z.string().regex(DATE).optional() }), (item) => item?.id);
const sourceIds = unique('sources', sources, 'id');

const glossary = check('glossary term', load(knowledge, 'glossary.json'), z.strictObject({ id: slug, term: text, group: z.enum(['team', 'resources', 'cards', 'status', 'modes', 'site']), text, link: z.string().startsWith('/').optional() }), (item) => item?.id);
unique('glossary', glossary, 'id');

// Meta comps: every team must be one the game would let you field.
const realmOf = new Map(awakeners.map((item) => [item.slug, item.realm]));
const legalProblem = (members) => {
  if (new Set(members).size !== members.length) return 'the same awakener twice';
  if (new Set(members.map((item) => realmOf.get(item))).size > 2) return 'more than two realms';
  for (const group of rules.exclusive ?? []) if (members.filter((item) => group.includes(item)).length > 1) return `${group.join(' and ')} cannot share a team`;
  return undefined;
};
// A caption under a card in the flow has to fit under the card: one or two short sentences.
const flowText = text.max(120);
const detailBySlug = new Map(details.map((detail) => [detail?.slug, detail]));
const listOf = (value) => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : []);
const cardsOf = (who) => ({ skills: listOf(detailBySlug.get(who)?.skills), derivedSkills: listOf(detailBySlug.get(who)?.derivedSkills) });
const comps = check(
  'comp',
  hasKnowledge('comps.json') ? load(knowledge, 'comps.json') : [],
  z.strictObject({
    id: slug,
    name: text,
    tagline: text,
    archetype: z.enum(['hypercarry', 'stall', 'poison', 'counter', 'tentacle', 'exalt', 'starter']),
    modes: z.array(z.enum(MODE_IDS)).min(1),
    ruleset: z.enum(['faded', 'astral', 'any']),
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    auto: z.strictObject({ modes: z.array(z.enum(MODE_IDS)).min(1), note: text }).optional(),
    members: z.array(z.strictObject({ slug, job: text, subs: z.array(z.strictObject({ slug, note: z.string().optional() })).optional() })).length(4),
    posse: slug.optional(),
    why: z.array(text).min(1),
    flow: z
      .array(
        z.union([
          z.strictObject({ who: slug, card: text, goal: z.enum(FLOW_GOALS), text: flowText }),
          z.strictObject({ posse: z.literal(true), goal: z.enum(FLOW_GOALS), text: flowText }),
        ]),
      )
      .min(3)
      .max(6)
      .optional(),
    howTo: z.array(text).min(1),
    tips: z.array(text).optional(),
    budget: z.string().optional(),
    updated: z.string().regex(DATE),
  }),
  (item) => item?.id,
);
unique('comps', comps, 'id');
const soundComps = [];
for (const comp of comps) {
  const members = (comp.members ?? []).map((member) => member?.slug);
  const unknown = members.filter((item) => !awakenerSlugs.has(item));
  if (members.length !== 4 || unknown.length) {
    error(`comp ${comp.id}: ${unknown.length ? `unknown awakener ${unknown.join(', ')}` : 'needs exactly four members'}`);
    continue;
  }
  const problem = legalProblem(members);
  if (problem) {
    error(`comp ${comp.id}: not a legal team (${problem})`);
    continue;
  }
  if (comp.posse && !posseSlugs.has(comp.posse)) error(`comp ${comp.id}: unknown posse "${comp.posse}"`);
  // The card flow may only show cards of the four members. A card the game data no longer has is a warning,
  // not an error: upstream renames cards, and the page still shows the step with the name we wrote.
  for (const [index, step] of (Array.isArray(comp.flow) ? comp.flow : []).entries()) {
    if (!step || step.posse || typeof step.who !== 'string') continue;
    if (!members.includes(step.who)) error(`comp ${comp.id}: flow step ${index + 1} uses ${step.who}, who is not in the team`);
    else if (!findCard(cardsOf(step.who), step.card)) {
      warn(`comp ${comp.id}: flow step ${index + 1} names "${step.card}", a card ${step.who} does not have: upstream renamed it or the name is misspelt`);
    }
  }
  for (const member of comp.members) {
    for (const sub of member.subs ?? []) {
      if (!awakenerSlugs.has(sub.slug)) error(`comp ${comp.id}: unknown substitute "${sub.slug}"`);
      else if (members.includes(sub.slug)) error(`comp ${comp.id}: substitute ${sub.slug} is already in the team`);
      else {
        const swapped = legalProblem(members.map((item) => (item === member.slug ? sub.slug : item)));
        if (swapped) error(`comp ${comp.id}: substitute ${sub.slug} for ${member.slug} breaks the rules (${swapped})`);
      }
    }
  }
  soundComps.push(comp);
}

// Game modes, written guides and the fit calibration.
if (hasKnowledge('modes.json')) {
  const modes = load(knowledge, 'modes.json') ?? {};
  if (!DATE.test(modes.updated ?? '')) error('modes.json: updated needs a YYYY-MM-DD date');
  const list = check(
    'game mode',
    modes.modes,
    z.looseObject({
      id: slug,
      name: text,
      group: z.enum(['story', 'daily', 'endgame', 'events', 'pvp']),
      builder: z.enum(MODE_IDS).nullable(),
      ruleset: z.enum(['faded', 'astral', 'both', 'own']),
      summary: text,
      howItWorks: z.array(text).min(1),
      teamAdvice: z.array(text).min(1),
      auto: z.strictObject({ battle: z.enum(['yes', 'some', 'no', 'unknown']), sweep: z.enum(['yes', 'some', 'no', 'unknown']), note: text }),
      sources: z.array(z.string()).min(1),
    }),
    (item) => item?.id,
  );
  unique('game modes', list, 'id');
  for (const mode of list) for (const id of mode.sources ?? []) if (!sourceIds.has(id)) error(`game mode ${mode.id}: unknown source "${id}"`);
  check('ruleset', modes.rulesets, z.looseObject({ id: z.enum(['faded', 'astral']), name: text, summary: text, points: z.array(text).min(1) }), (item) => item?.id);
}

const guideDir = path.join(ROOT, 'src/content/guides');
const guideFiles = fs.existsSync(guideDir) ? fs.readdirSync(guideDir).filter((name) => name.endsWith('.md')) : [];
const guideOrders = new Set();
for (const name of guideFiles) {
  const raw = fs.readFileSync(path.join(guideDir, name), 'utf8');
  const front = /^---\n([\s\S]*?)\n---\n/.exec(raw)?.[1];
  if (!SLUG.test(name.replace(/\.md$/, ''))) error(`guide ${name}: the file name must be a plain slug`);
  if (!front) {
    error(`guide ${name}: frontmatter missing`);
    continue;
  }
  const field = (key) => new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(front)?.[1]?.trim();
  for (const key of ['title', 'description', 'order', 'updated']) if (!field(key)) error(`guide ${name}: ${key} missing`);
  if (field('updated') && !DATE.test(field('updated'))) error(`guide ${name}: updated needs a YYYY-MM-DD date`);
  if (guideOrders.has(field('order'))) error(`guide ${name}: order ${field('order')} is used twice`);
  guideOrders.add(field('order'));
  for (const id of (field('sources') ?? '').replace(/[[\]\s"']/g, '').split(',').filter(Boolean)) if (!sourceIds.has(id)) error(`guide ${name}: unknown source "${id}"`);
  if (/<script|<iframe|javascript:/i.test(raw)) error(`guide ${name}: scripts and embeds are not allowed in guides`);
}

const calibration = hasKnowledge('calibration.json') ? load(knowledge, 'calibration.json') : undefined;
if (!calibration) error('calibration.json is missing: run "npm run calibrate"');
else {
  if (calibration.gameDataVersion !== meta.gameDataVersion) error(`calibration.json was made for game data ${calibration.gameDataVersion}, the data is ${meta.gameDataVersion}: run "npm run calibrate"`);
  for (const mode of MODE_LIST) {
    for (const auto of [false, true]) {
      for (const invest of ['low', 'high']) {
        const key = nominalKey({ mode: mode.id, auto, ruleset: 'faded', invest });
        if (!(calibration.nominal?.[key] > 0)) error(`calibration.json: no value for "${key}": run "npm run calibrate"`);
      }
    }
  }
}

if (hasKnowledge('reviewed.json')) {
  const reviewed = load(knowledge, 'reviewed.json') ?? {};
  const ok = z.strictObject({ updated: z.string().regex(DATE), gameDataVersion: z.string(), upstreamGeneratedAt: z.string().optional(), kits: z.record(slug, z.string()) }).safeParse(reviewed);
  if (!ok.success) for (const issue of ok.error.issues.slice(0, 3)) error(`reviewed.json: ${issue.path.join('.')} ${issue.message}`);
}

// ---------------------------------------------------------------------------------------------- engine checks

// Only when the data itself is sound: the engine assumes valid input.
if (errors.length === 0) {
  try {
    const data = buildEngineData(engineSources());
    const rulesetFor = (comp, mode) => (comp.ruleset === 'any' ? (mode === 'endgame' || mode === 'boss' ? 'astral' : 'faded') : comp.ruleset);
    for (const comp of soundComps) {
      const members = comp.members.map((member) => member.slug);
      for (const mode of comp.modes) {
        const rated = rateTeam(data, members, { mode, auto: false, ruleset: rulesetFor(comp, mode), invest: 'low' }, members[0]);
        if (!rated) error(`comp ${comp.id}: the engine cannot rate this team`);
        else if (comp.archetype !== 'starter' && rated.fit < 55) warn(`comp ${comp.id} now rates ${rated.fit}/100 for ${mode}: check that it still belongs in the meta list`);
      }
      for (const mode of comp.auto?.modes ?? []) {
        const rated = rateTeam(data, members, { mode, auto: true, ruleset: rulesetFor(comp, mode), invest: 'low' }, members[0]);
        if (rated && rated.breakdown.auto < 3) warn(`comp ${comp.id} is listed for auto-battle but its auto estimate is ${rated.breakdown.auto.toFixed(1)}/5 for ${mode}`);
      }
    }
    const unreviewed = data.units.filter((unit) => unit.derived).length;
    if (unreviewed !== needProfile.length) error(`engine: ${unreviewed} units use an estimated profile, expected ${needProfile.length}`);
  } catch (cause) {
    error(`engine: failed on the current data (${cause.message})`);
  }
}

// ---------------------------------------------------------------------------------------------- report

const summary = {
  gameDataVersion: meta.gameDataVersion,
  awakeners: awakeners.length,
  wheels: wheels.length,
  covenants: covenants.length,
  posses: posses.length,
  keywords: keywords.length,
  profiles: profiles.length,
  ratings: Object.keys(ratings).length,
  comps: comps.length,
  guides: guideFiles.length,
};
const jsonAt = process.argv.indexOf('--json');
if (jsonAt !== -1 && process.argv[jsonAt + 1]) {
  fs.writeFileSync(path.resolve(process.argv[jsonAt + 1]), `${JSON.stringify({ ok: errors.length === 0, summary, errors, warnings }, null, 2)}\n`);
}

console.log(
  `Game data ${summary.gameDataVersion}: ${summary.awakeners} awakeners, ${summary.wheels} wheels, ${summary.covenants} covenants, ${summary.posses} posses, ${summary.keywords} keywords.`,
);
console.log(`Our analysis: ${summary.profiles} profiles, ${summary.ratings} ratings, ${summary.comps} comps, ${summary.guides} guides.`);
if (warnings.length) console.log(`\nTo review (${warnings.length}):\n${warnings.map((line) => `  - ${line}`).join('\n')}`);
if (errors.length) {
  console.error(`\nProblems (${errors.length}):\n${errors.map((line) => `  - ${line}`).join('\n')}\n\nValidation failed.`);
  process.exit(1);
}
console.log('\nData is valid.');
