#!/usr/bin/env node
/**
 * Sync game facts from a local SKeyDB checkout into this repo's own data format.
 *
 *   node scripts/sync-skeydb.mjs --source /path/to/SKeyDB
 *
 * The source is read-only input. Output goes to src/data/game (JSON) and
 * public/assets/game (images). Nothing is written when upstream data is unchanged,
 * so a scheduled run only produces a commit when the game data actually moved.
 *
 * SKeyDB data is CC BY-NC-SA 4.0 (https://github.com/dansa/SKeyDB). The files this
 * script writes are adapted from it and carry the same license; see DATA-LICENSE.md.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DATA = path.join(ROOT, 'src/data/game');
const OUT_ASSETS = path.join(ROOT, 'public/assets/game');
const SKEYDB_SITE = 'https://skeydb.com';
const CHANGELOG_LIMIT = 30;
const DZONE_DETAIL_SEASONS = 3;
const TIMELINE_KEEP_DAYS = 45;

const SKILL_SLOT_ORDER = ['Strike', 'Defense', 'Skill1', 'Skill2', 'Rouse', 'Exalt', 'OverExalt'];
const ENLIGHTEN_SLOT_ORDER = ['E1', 'E2', 'E3', 'OverExalt', 'AbsoluteAxiom'];
const TALENT_FAMILY_ORDER = ['passive', 'madness_omen', 'soulforge_aptitude', 'gnostic_potential'];

/** A scheduled run refuses to publish when upstream suddenly loses more than this share of its records. */
const MAX_SHRINK = 0.1;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const SAFE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SAFE_ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;

function parseArgs(argv) {
  const args = { source: process.env.SKEYDB_DIR ?? path.join(ROOT, '.cache/skeydb'), force: false, allowShrink: false };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--source') args.source = argv[(i += 1)];
    else if (argv[i] === '--force') args.force = true;
    else if (argv[i] === '--allow-shrink') args.allowShrink = true;
  }
  return args;
}

/**
 * Upstream files are input we do not control. Ids and slugs become file names and URLs here,
 * so anything that is not a plain lowercase token stops the sync before a single file is written.
 */
function safe(value, pattern, what) {
  if (typeof value !== 'string' || value.length > 80 || !pattern.test(value)) {
    throw new Error(`Unsafe ${what} in upstream data: ${JSON.stringify(value)}`);
  }
  return value;
}
const safeSlug = (record) => safe(record.route?.slug, SAFE_SLUG, `slug for ${record.id}`);
const safeId = (record) => safe(record.id, SAFE_ID, 'id');
/** SKeyDB page for a record. The path comes from upstream, so only a plain site path is accepted. */
function skeydbUrl(record) {
  const route = record.route?.canonicalPath;
  if (typeof route !== 'string' || !/^\/[a-z0-9\-/]*$/.test(route)) throw new Error(`Unsafe route for ${record.id}: ${JSON.stringify(route)}`);
  return `${SKEYDB_SITE}${route}`;
}

/** Resolves a path named by upstream data and refuses anything outside the checkout, symlinks included. */
function within(root, ...parts) {
  const target = path.resolve(root, ...parts);
  if (!fs.existsSync(target)) return undefined;
  const base = fs.realpathSync(root);
  const real = fs.realpathSync(target);
  if (real !== base && !real.startsWith(base + path.sep)) {
    throw new Error(`Upstream path leaves the checkout: ${parts.join('/')}`);
  }
  return real;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function readJsonIfExists(file, fallback) {
  return fs.existsSync(file) ? readJson(file) : fallback;
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function sha1(input) {
  return createHash('sha1').update(input).digest('hex');
}

/** Drop undefined/null/empty values so the output stays compact and diff-friendly. */
/** The colour family the game prints a keyword in. Only names from this list pass. */
const TEXT_COLORS = new Set(['shield', 'damage', 'heal', 'aliemus', 'affliction', 'misc', 'light']);
function textColor(record) {
  return typeof record.textColor === 'string' && TEXT_COLORS.has(record.textColor) ? record.textColor : undefined;
}

function clean(object) {
  const result = {};
  for (const [key, value] of Object.entries(object)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    if (typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0) continue;
    result[key] = value;
  }
  return result;
}

function orderIndex(order, value) {
  const index = order.indexOf(value);
  return index === -1 ? order.length : index;
}

/** Timeline dates are `YYYY/MM/DD HH:MM` in UTC+8 (server time). */
function serverTimeToIso(value) {
  const match = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})$/.exec(value ?? '');
  if (!match) return undefined;
  const [, y, mo, d, h, mi] = match.map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h - 8, mi)).toISOString();
}

function normalizeArg(arg) {
  switch (arg.kind) {
    case 'fixed':
      return clean({ kind: 'fixed', value: String(arg.value), suffix: arg.suffix });
    case 'scaling':
      return clean({ kind: 'scaling', values: arg.values.map(String), suffix: arg.suffix, stat: arg.stat });
    case 'linear':
      return clean({ kind: 'linear', base: String(arg.base), gain: String(arg.gainPerLevel), suffix: arg.suffix });
    case 'computed':
      return clean({
        kind: 'computed',
        formula: arg.formulaKey,
        base: arg.baseFormula,
        baseValue: arg.baseValue,
        multiplier: arg.multiplier,
        perLevel: arg.perLevel,
        perPoint: arg.perPoint,
        post: arg.postMultiplier,
        suffix: arg.suffix,
        bucket: arg.scalingBucket,
      });
    default:
      throw new Error(`Unknown description arg kind: ${JSON.stringify(arg)}`);
  }
}

function normalizeDescription(record) {
  const template = record.descriptionTemplate;
  if (typeof template !== 'string' || template.length === 0) return undefined;
  const args = {};
  for (const [key, arg] of Object.entries(record.descriptionArgs ?? {})) {
    args[key] = normalizeArg(arg);
  }
  return clean({ template, args });
}

class Source {
  constructor(dir) {
    this.dir = fs.realpathSync(dir);
    this.dataDir = path.join(this.dir, 'src/data');
    this.v3 = path.join(this.dataDir, 'public-v3');
    if (!fs.existsSync(path.join(this.v3, 'manifest.json'))) {
      throw new Error(`No SKeyDB public-v3 manifest under ${dir}. Pass --source <checkout>.`);
    }
    this.manifest = this.read(path.join(this.v3, 'manifest.json'));
    this.assets = this.read(path.join(this.v3, 'indexes/assets.json')).assets;
    this.relationships = this.read(path.join(this.v3, 'indexes/relationships.json')).forward;
    this.searchTags = this.read(path.join(this.v3, 'indexes/search-tags.json')).tags;
  }

  records(scope) {
    const dir = path.join(this.v3, 'records', scope);
    return fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .sort()
      .map((name) => this.read(path.join(dir, name)));
  }

  /** Reads a JSON file that must sit inside the checkout. */
  read(file) {
    const real = within(this.dir, file);
    if (!real) throw new Error(`Missing upstream file: ${path.relative(this.dir, file)}`);
    return readJson(real);
  }

  assetPath(assetId) {
    const entry = assetId ? this.assets[assetId] : undefined;
    const relative = entry?.availability?.status === 'available' ? entry.availability.path : undefined;
    if (!relative) return undefined;
    return within(this.dir, relative);
  }

  commit() {
    try {
      const run = (args) => execFileSync('git', ['-C', this.dir, ...args], { encoding: 'utf8' }).trim();
      return { sha: run(['rev-parse', 'HEAD']), date: run(['log', '-1', '--format=%cI']) };
    } catch {
      return undefined;
    }
  }
}

/** Collects image jobs so they can be deduplicated and skipped when unchanged. */
class ImagePlan {
  constructor(root) {
    this.root = root;
    this.jobs = new Map();
  }

  /** @returns public URL path (relative to the site base) or undefined when the source is missing */
  add(sourceFile, destRelative, resize) {
    const real = sourceFile ? within(this.root, sourceFile) : undefined;
    if (!real) return undefined;
    this.jobs.set(destRelative, { sourceFile: real, resize });
    return `assets/game/${destRelative}`;
  }

  async run() {
    const manifestFile = path.join(OUT_ASSETS, 'manifest.json');
    const previous = readJsonIfExists(manifestFile, {});
    const next = {};
    let written = 0;
    for (const [destRelative, job] of [...this.jobs.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const buffer = fs.readFileSync(job.sourceFile);
      const signature = sha1(buffer) + (job.resize ? `@w${job.resize.width}` : '');
      next[destRelative] = signature;
      const destFile = path.join(OUT_ASSETS, destRelative);
      if (previous[destRelative] === signature && fs.existsSync(destFile)) continue;
      // Only real pictures are published: every file is decoded first, whatever its name says.
      const info = buffer.length <= MAX_IMAGE_BYTES ? await sharp(buffer).metadata().catch(() => undefined) : undefined;
      if (!info || !['webp', 'png', 'jpeg'].includes(info.format ?? '')) {
        throw new Error(`Upstream asset is not a usable image: ${path.relative(this.root, job.sourceFile)}`);
      }
      fs.mkdirSync(path.dirname(destFile), { recursive: true });
      if (job.resize) {
        await sharp(buffer).resize({ width: job.resize.width }).webp({ quality: 82 }).toFile(destFile);
      } else if (info.format === 'webp') {
        fs.writeFileSync(destFile, buffer);
      } else {
        await sharp(buffer).webp({ quality: 90 }).toFile(destFile);
      }
      written += 1;
    }
    for (const stale of Object.keys(previous)) {
      if (!(stale in next)) fs.rmSync(path.join(OUT_ASSETS, stale), { force: true });
    }
    writeJson(manifestFile, next);
    return { total: this.jobs.size, written };
  }
}

function buildTags(source) {
  const tags = source.searchTags.map((tag) =>
    clean({ id: tag.id, label: tag.label, section: tag.section, aliases: tag.aliases, order: tag.order }),
  );
  const idByLabel = new Map(tags.map((tag) => [tag.label, tag.id]));
  const toIds = (labels) =>
    (labels ?? []).map((label) => idByLabel.get(label) ?? label.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  return { tags, toIds };
}

function buildAwakeners(source, images, toTagIds) {
  const skills = Map.groupBy(source.records('skills'), (r) => r.ownerAwakenerId);
  const derived = Map.groupBy(
    source.records('derived-skills').filter((r) => r.ownerAwakenerId),
    (r) => r.ownerAwakenerId,
  );
  const talents = Map.groupBy(source.records('talents'), (r) => r.ownerAwakenerId);
  const enlightens = Map.groupBy(source.records('enlightens'), (r) => r.ownerAwakenerId);
  const overlays = Map.groupBy(
    source.records('overlays').filter((r) => r.ownerAwakenerId),
    (r) => r.ownerAwakenerId,
  );
  const builds = new Map(source.records('awakener-builds').map((r) => [r.awakenerId, r]));

  const list = [];
  const details = [];
  for (const record of source.records('awakeners')) {
    safeId(record);
    const slug = safeSlug(record);
    const related = source.relationships[record.id] ?? {};
    const cardSource = source.assetPath(record.assets?.icon);
    const portraitSource = cardSource
      ? path.join(source.dir, 'src/assets/awk-portraits', path.basename(cardSource))
      : undefined;
    const card = images.add(cardSource, `awakeners/${slug}-card.webp`);
    const portrait = images.add(portraitSource, `awakeners/${slug}.webp`) ?? card;
    const tags = toTagIds(record.searchTags);

    const lite = clean({
      id: record.id,
      slug,
      name: record.name.replace(/^"(.*)"$/, '$1'),
      displayName: record.name,
      realm: record.realm,
      rarity: record.rarity,
      type: record.type,
      availability: record.availabilityType,
      releaseDate: record.releaseDate,
      faction: record.faction,
      tags,
      isDivine: tags.includes('divine-realm') || undefined,
      lineupToken: record.lineupToken,
      ingameId: record.ingameId,
      images: clean({ card, portrait }),
      signatureWheelIds: related.ownedWheels,
      posseIds: related.ownedPosses,
    });
    list.push(lite);

    const buildRecord = builds.get(record.id);
    details.push({
      ...lite,
      skeydbUrl: skeydbUrl(record),
      profile: clean({
        title: record.profile?.title,
        gender: record.profile?.gender,
        birthday: record.profile?.birthday,
        voiceActor: record.profile?.voiceActor,
      }),
      stats: clean({
        base: record.baseStatsLv1,
        scaling: record.statScaling,
        substats: record.substatsLv1,
        substatScaling: record.substatScaling,
        primaryScalingBase: record.primaryScalingBase,
      }),
      skills: (skills.get(record.id) ?? [])
        .sort((a, b) => orderIndex(SKILL_SLOT_ORDER, a.slot) - orderIndex(SKILL_SLOT_ORDER, b.slot))
        .map((skill) =>
          clean({
            id: skill.id,
            name: skill.name,
            slot: skill.slot,
            family: skill.cardFamily,
            types: skill.cardTypes,
            cost: skill.cost,
            keywords: (skill.cardKeywords ?? []).map((keyword) => keyword.id.replace(/^mechanic\./, '')),
            desc: normalizeDescription(skill),
          }),
        ),
      derivedSkills: (derived.get(record.id) ?? []).map((skill) =>
        clean({
          id: skill.id,
          name: skill.name,
          fromSkillId: skill.rootSkillId ?? skill.derivedFromId,
          family: skill.cardFamily,
          types: skill.cardTypes,
          cost: skill.cost,
          keywords: (skill.cardKeywords ?? []).map((keyword) => keyword.id.replace(/^mechanic\./, '')),
          desc: normalizeDescription(skill),
        }),
      ),
      talents: (talents.get(record.id) ?? [])
        .sort((a, b) => orderIndex(TALENT_FAMILY_ORDER, a.family) - orderIndex(TALENT_FAMILY_ORDER, b.family))
        .map((talent) =>
          clean({
            id: talent.id,
            name: talent.name,
            family: talent.family,
            maxLevel: talent.maxLevel,
            desc: normalizeDescription(talent),
          }),
        ),
      enlightens: (enlightens.get(record.id) ?? [])
        .sort((a, b) => orderIndex(ENLIGHTEN_SLOT_ORDER, a.slot) - orderIndex(ENLIGHTEN_SLOT_ORDER, b.slot))
        .map((enlighten) =>
          clean({ id: enlighten.id, name: enlighten.name, slot: enlighten.slot, desc: normalizeDescription(enlighten) }),
        ),
      overlays: (overlays.get(record.id) ?? []).map((overlay) =>
        clean({ id: overlay.id, name: overlay.name, type: overlay.overlayType, color: textColor(overlay), desc: normalizeDescription(overlay) }),
      ),
      builds: (buildRecord?.builds ?? []).map((build) =>
        clean({
          id: build.id,
          label: build.label,
          summary: build.summary,
          covenantIds: build.recommendedCovenantIds,
          wheels: (build.recommendedWheels ?? []).map((entry) => ({ tier: entry.tier, wheelIds: entry.wheelIds })),
          substatPriority: build.substatPriorityGroups,
          wheelMainstats: build.recommendedWheelMainstats,
        }),
      ),
    });
  }
  return { list, details };
}

function buildWheels(source, images, toTagIds) {
  const ownerByWheel = new Map();
  for (const [awakenerId, related] of Object.entries(source.relationships)) {
    for (const wheelId of related.ownedWheels ?? []) ownerByWheel.set(wheelId, awakenerId);
  }
  return source.records('wheels').map((record) => {
    safeId(record);
    safeSlug(record);
    const fullSource = source.assetPath(record.assets?.icon);
    const miniSource = fullSource
      ? path.join(path.dirname(fullSource), 'Mini', path.basename(fullSource).replace('Weapon_Full_', 'Weapon_Mini_'))
      : undefined;
    const art = images.add(fullSource, `wheels/${record.id}.webp`, { width: 220 });
    const mini = images.add(miniSource, `wheels/${record.id}-mini.webp`) ?? art;
    return clean({
      id: record.id,
      slug: record.route.slug,
      name: record.name,
      rarity: record.rarity,
      realm: record.realm,
      mainstat: record.mainstatKey,
      availability: record.availabilityType,
      source: record.acquisitionSource,
      tags: toTagIds(record.searchTags),
      ownerAwakenerId: ownerByWheel.get(record.id),
      lineupToken: record.lineupToken,
      images: clean({ art, mini }),
      desc: normalizeDescription(record),
      skeydbUrl: skeydbUrl(record),
    });
  });
}

function buildCovenants(source, images) {
  return source.records('covenants').map((record) => {
    safeId(record);
    return clean({
      id: record.id,
      slug: safeSlug(record),
      name: record.name,
      source: record.acquisitionSource,
      lineupToken: record.lineupToken,
      images: clean({ icon: images.add(source.assetPath(record.assets?.icon), `covenants/${record.id}.webp`) }),
      setEffects: (record.setEffects ?? []).map((effect) => ({ pieces: effect.set, desc: normalizeDescription(effect) })),
      skeydbUrl: skeydbUrl(record),
    });
  });
}

function buildPosses(source, images) {
  return source.records('posses').map((record) => {
    safeId(record);
    return clean({
      id: record.id,
      slug: safeSlug(record),
      name: record.name,
      realm: record.realm,
      ownerAwakenerId: record.ownerAwakenerId,
      source: record.acquisitionSource,
      lineupToken: record.lineupToken,
      equippable: record.equippable === false ? false : undefined,
      images: clean({ icon: images.add(source.assetPath(record.assets?.icon), `posses/${record.id}.webp`) }),
      desc: normalizeDescription(record),
      skeydbUrl: skeydbUrl(record),
    });
  });
}

/** Game-wide mechanic and realm definitions, used for keyword tooltips and the glossary. */
function buildKeywords(source) {
  return source
    .records('overlays')
    .filter((record) => !record.ownerAwakenerId)
    .map((record) =>
      clean({ id: safeId(record), name: record.name, type: record.overlayType, color: textColor(record), aliases: record.aliases, desc: normalizeDescription(record) }),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

function buildDzone(source) {
  const dzoneDir = path.join(source.dataDir, 'dzone');
  const seasons = source.read(path.join(dzoneDir, 'dzones.json')).records;
  const monsters = new Map(source.read(path.join(dzoneDir, 'monsters.json')).records.map((m) => [m.id, m]));
  const characteristics = new Map(
    source.read(path.join(dzoneDir, 'enemy-characteristics.json')).records.map((c) => [c.id, c.name]),
  );
  const relicNames = new Map(source.records('relics').map((relic) => [relic.id, relic.name]));

  const detailed = seasons.slice(-DZONE_DETAIL_SEASONS).map((season) => {
    const record = source.read(path.join(dzoneDir, String(season.seasonPath))).records[0];
    return {
      id: season.id,
      zones: record.waves.map((wave) => {
        const featured = wave.monsterIds
          .map((id) => monsters.get(id))
          .filter((monster) => monster && (monster.badges ?? []).length > 0);
        return {
          name: wave.name,
          startingRelics: (wave.initialRelicIds ?? []).map((id) => relicNames.get(id) ?? id),
          enemyCount: wave.monsterIds.length,
          threats: wave.alerts.map((alert) => alert.name.replace(/^Threat Level /, '')),
          bosses: featured.map((monster) => ({
            name: monster.name,
            badge: monster.badges[0],
            traits: (monster.characteristicIds ?? []).map((id) => characteristics.get(id) ?? id),
            hpByThreat: wave.alerts.map((alert) => {
              const entry = alert.monsters.find((m) => m.monsterId === monster.id);
              return entry ? { level: entry.level, hp: entry.hp, hpBars: entry.hpBars } : null;
            }),
          })),
        };
      }),
    };
  });

  return {
    seasons: seasons.map((season) =>
      clean({
        id: season.id,
        period: season.period,
        name: season.name,
        start: season.start,
        end: season.end,
        ruleset: season.stageEffect,
        realm: season.realm,
      }),
    ),
    details: detailed,
  };
}

function buildTimeline(source) {
  const dir = path.join(source.dataDir, 'timeline');
  const cutoff = Date.now() - TIMELINE_KEEP_DAYS * 24 * 60 * 60 * 1000;
  const recent = (item) => {
    const end = serverTimeToIso(item.endDate);
    return end !== undefined && Date.parse(end) >= cutoff;
  };
  const names = (entries) => (entries ?? []).map((entry) => entry.name);

  const banners = source.read(path.join(dir, 'banners.json'))
    .filter(recent)
    .map((banner) =>
      clean({
        id: banner.id,
        title: banner.title,
        type: banner.type,
        description: banner.description,
        start: serverTimeToIso(banner.startDate),
        end: serverTimeToIso(banner.endDate),
        featured: (banner.featured ?? []).map((entry) => clean({ name: entry.name, kind: entry.kind })),
        rateUps: (banner.rateUpGroups ?? []).flatMap((group) =>
          (group.options ?? []).map((option) => clean({ kind: group.kind, title: option.title, name: option.rateUp })),
        ),
        pools: (banner.poolSlots ?? []).map((slot) => ({ label: slot.label, names: names(slot.pool) })),
      }),
    );

  const events = source.read(path.join(dir, 'events.json'))
    .filter(recent)
    .map((event) =>
      clean({
        id: event.id,
        title: event.title,
        category: event.category,
        description: event.description,
        start: serverTimeToIso(event.startDate),
        end: serverTimeToIso(event.endDate),
      }),
    );

  const patches = source.read(path.join(dir, 'patches.json')).map((patch) =>
    clean({
      id: patch.id,
      title: patch.title,
      kind: patch.kind,
      start: serverTimeToIso(patch.date),
      end: serverTimeToIso(patch.endDate),
      note: patch.launchNote,
    }),
  );

  const byStart = (a, b) => (a.start ?? '').localeCompare(b.start ?? '');
  return { banners: banners.sort(byStart), events: events.sort(byStart), patches: patches.sort(byStart) };
}

function entityHashes(groups) {
  const hashes = {};
  for (const [type, entities] of Object.entries(groups)) {
    for (const entity of entities) {
      hashes[entity.id] = { type, name: entity.name, hash: sha1(JSON.stringify(entity)).slice(0, 12) };
    }
  }
  return hashes;
}

function diffHashes(previous, next) {
  const pick = (id, entry) => ({ type: entry.type, id, name: entry.name });
  const added = Object.entries(next).filter(([id]) => !(id in previous)).map(([id, e]) => pick(id, e));
  const removed = Object.entries(previous).filter(([id]) => !(id in next)).map(([id, e]) => pick(id, e));
  const changed = Object.entries(next)
    .filter(([id, entry]) => id in previous && previous[id].hash !== entry.hash)
    .map(([id, e]) => pick(id, e));
  return { added, removed, changed };
}

async function main() {
  const args = parseArgs(process.argv);
  const source = new Source(path.resolve(args.source));
  const images = new ImagePlan(source.dir);
  const { tags, toIds } = buildTags(source);

  const awakeners = buildAwakeners(source, images, toIds);
  const wheels = buildWheels(source, images, toIds);
  const covenants = buildCovenants(source, images);
  const posses = buildPosses(source, images);
  const keywords = buildKeywords(source);
  const dzone = buildDzone(source);
  const timeline = buildTimeline(source);

  for (const realm of ['chaos', 'aequor', 'caro', 'ultra']) {
    images.add(path.join(source.dir, `src/assets/factions/${realm}.webp`), `realms/${realm}.webp`);
    images.add(
      path.join(source.dir, `src/assets/factions/realm-badge-${realm}-divine.webp`),
      `realms/${realm}-divine.webp`,
    );
  }

  const hashes = entityHashes({
    awakener: awakeners.details,
    wheel: wheels,
    covenant: covenants,
    posse: posses,
    keyword: keywords,
  });
  hashes['dzone'] = { type: 'dzone', name: 'D-Tide seasons', hash: sha1(JSON.stringify(dzone)).slice(0, 12) };
  hashes['timeline'] = { type: 'timeline', name: 'Banners and events', hash: sha1(JSON.stringify(timeline)).slice(0, 12) };

  const hashesFile = path.join(OUT_DATA, 'hashes.json');
  const previousHashes = readJsonIfExists(hashesFile, {});
  const diff = diffHashes(previousHashes, hashes);
  const changeCount = diff.added.length + diff.removed.length + diff.changed.length;
  const firstRun = Object.keys(previousHashes).length === 0;

  // A broken upstream export must not wipe the site. Small removals are normal; a large one needs a human.
  const previousTotal = Object.keys(previousHashes).length;
  if (!firstRun && !args.allowShrink && diff.removed.length > Math.max(5, previousTotal * MAX_SHRINK)) {
    throw new Error(
      `Upstream lost ${diff.removed.length} of ${previousTotal} records (${diff.removed.slice(0, 8).map((e) => e.name).join(', ')}...). ` +
        'Nothing was written. Run again with --allow-shrink if this is intended.',
    );
  }

  const imageResult = await images.run();

  if (changeCount === 0 && !args.force) {
    console.log(`No data changes (game data ${source.manifest.gameDataVersion}). Images written: ${imageResult.written}.`);
    return;
  }

  const commit = source.commit();
  const meta = clean({
    gameDataVersion: source.manifest.gameDataVersion,
    upstream: clean({
      name: 'SKeyDB',
      url: 'https://github.com/dansa/SKeyDB',
      buildId: source.manifest.buildId,
      generatedAt: source.manifest.generatedAt,
      commit: commit?.sha,
      commitDate: commit?.date,
    }),
    counts: {
      awakeners: awakeners.list.length,
      wheels: wheels.length,
      covenants: covenants.length,
      posses: posses.length,
      keywords: keywords.length,
    },
  });

  const detailDir = path.join(OUT_DATA, 'awakeners');
  fs.rmSync(detailDir, { recursive: true, force: true });
  for (const detail of awakeners.details) writeJson(path.join(detailDir, `${detail.slug}.json`), detail);
  writeJson(path.join(OUT_DATA, 'awakeners.json'), awakeners.list);
  writeJson(path.join(OUT_DATA, 'wheels.json'), wheels);
  writeJson(path.join(OUT_DATA, 'covenants.json'), covenants);
  writeJson(path.join(OUT_DATA, 'posses.json'), posses);
  writeJson(path.join(OUT_DATA, 'tags.json'), tags);
  writeJson(path.join(OUT_DATA, 'keywords.json'), keywords);
  writeJson(path.join(OUT_DATA, 'dzone.json'), dzone);
  writeJson(path.join(OUT_DATA, 'timeline.json'), timeline);
  writeJson(path.join(OUT_DATA, 'meta.json'), meta);
  writeJson(hashesFile, hashes);

  if (!firstRun && changeCount > 0) {
    const changesFile = path.join(OUT_DATA, 'changes.json');
    const log = readJsonIfExists(changesFile, []);
    log.unshift({
      gameDataVersion: meta.gameDataVersion,
      upstreamGeneratedAt: meta.upstream.generatedAt,
      ...diff,
    });
    writeJson(changesFile, log.slice(0, CHANGELOG_LIMIT));
  } else if (!fs.existsSync(path.join(OUT_DATA, 'changes.json'))) {
    writeJson(path.join(OUT_DATA, 'changes.json'), []);
  }

  const describe = (label, entries) =>
    entries.length ? `${label}: ${entries.map((entry) => `${entry.name} (${entry.type})`).join(', ')}` : undefined;
  console.log(`Synced game data ${meta.gameDataVersion} from SKeyDB ${commit?.sha?.slice(0, 7) ?? '(no git)'}.`);
  console.log(`Entities: ${JSON.stringify(meta.counts)}. Images: ${imageResult.total} tracked, ${imageResult.written} written.`);
  if (firstRun) {
    console.log('First sync: baseline written.');
  } else {
    for (const line of [describe('Added', diff.added), describe('Removed', diff.removed), describe('Changed', diff.changed)]) {
      if (line) console.log(line);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
