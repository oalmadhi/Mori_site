/**
 * Builds the compact data bundle the engine works on, from synced game data and our editorial layer.
 * Pure function: the same bundle is used at build time, in tests and (as JSON) by the line-up builder.
 */
import { renderText } from '../lib/describe.ts';
import type { AwakenerDetail, Covenant, Posse, Wheel } from '../lib/types.ts';
import { deriveProfile, tagText } from './derive.ts';
import {
  MECHANICS,
  ROLES,
  type EngineBuild,
  type EngineData,
  type EngineUnit,
  type Invest,
  type Mechanic,
  type Rating,
  type Role,
  type Strengths,
} from './types.ts';

/** The editorial profile of one awakener, as stored in `src/data/knowledge/profiles.json`. */
export interface ProfileInput {
  slug: string;
  roles: string[];
  damage: { source: string; profile: string[] };
  provides: Record<string, number>;
  /** Mechanic to the Enlighten level that unlocks it, for effects the base kit does not have. */
  unlocks?: Record<string, string>;
  wants: Record<string, number>;
  avoids: string[];
  auto: { score: number; reasons: string[] };
}

export interface EngineSources {
  version: string;
  awakeners: AwakenerDetail[];
  wheels: Wheel[];
  covenants: Covenant[];
  posses: Posse[];
  profiles: ProfileInput[];
  ratings: Record<string, Rating>;
  rules: EngineData['rules'];
  /** Calibration table from `npm run calibrate`. */
  nominal?: Record<string, number>;
}

const MECHANIC_SET = new Set<string>(MECHANICS);
const ROLE_SET = new Set<string>(ROLES);

/** Open-data search tags that map onto our mechanic ids. */
const TAG_TO_MECHANIC: Record<string, Mechanic> = {
  weakness: 'weakness',
  vulnerable: 'vulnerable',
  poison: 'poison',
  bleed: 'bleed',
  counter: 'counter',
  'str-up': 'str',
  'str-down': 'str-down',
  'steal-str': 'str-down',
  'tentacle-dmg': 'tentacle',
  tentacles: 'tentacle',
  arithmetica: 'arithmetica',
  keyflare: 'keyflare',
  aliemus: 'aliemus',
  draw: 'draw',
  discover: 'draw',
  stun: 'stun',
  dispel: 'dispel',
  'death-resistance': 'death-resistance',
  discard: 'discard',
  heal: 'heal',
  shield: 'shield',
  barrier: 'mitigation',
  corrosion: 'corrosion',
  lemurian: 'lemurian',
  'embryo-fusion': 'embryo',
};

function clean(record: Record<string, number> | undefined): Strengths {
  const out: Strengths = {};
  for (const [id, value] of Object.entries(record ?? {})) {
    if (MECHANIC_SET.has(id) && value > 0) out[id as Mechanic] = Math.min(3, Math.max(1, Math.round(value)));
  }
  return out;
}

const UNLOCK_LEVELS = new Set<string>(['E1', 'E2', 'E3', 'OE', 'AA']);

/** Keeps the unlock levels that name a known mechanic the profile really provides. */
function cleanUnlocks(record: Record<string, string> | undefined, provides: Strengths): EngineUnit['unlocks'] {
  const out: NonNullable<EngineUnit['unlocks']> = {};
  for (const [id, level] of Object.entries(record ?? {})) {
    if (MECHANIC_SET.has(id) && provides[id as Mechanic] && UNLOCK_LEVELS.has(level)) out[id as Mechanic] = level as Invest;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Enlighten slots of the open data as our investment levels, earliest unlock first. */
const ENLIGHTEN_LEVELS: [string, Invest][] = [
  ['E1', 'E1'],
  ['E2', 'E2'],
  ['E3', 'E3'],
  ['AbsoluteAxiom', 'AA'],
  ['OverExalt', 'OE'],
];
const DEBUFF_WORD: [Mechanic, RegExp][] = [
  ['vulnerable', /\bVulnerable\b/],
  ['weakness', /\bWeakness\b/],
];

/**
 * For an awakener nobody has reviewed yet: the open-data tags list Vulnerable and Weakness even when only an
 * Enlighten adds them. When the base kit never names the debuff and an Enlighten does, it unlocks at that Enlighten.
 */
function derivedUnlocks(detail: AwakenerDetail, provides: Strengths): EngineUnit['unlocks'] {
  const base = kitTexts({ ...detail, skills: detail.skills.filter((skill) => skill.slot !== 'OverExalt') }).join('\n');
  const out: NonNullable<EngineUnit['unlocks']> = {};
  for (const [id, word] of DEBUFF_WORD) {
    if (!provides[id] || word.test(base)) continue;
    for (const [slot, level] of ENLIGHTEN_LEVELS) {
      if ((detail.enlightens ?? []).some((item) => item.slot === slot && word.test(renderText(item.desc)))) {
        out[id] = level;
        break;
      }
    }
  }
  return Object.keys(out).length ? out : undefined;
}

function buildKind(label: string): EngineBuild['kind'] {
  if (/dps|carry|damage/i.test(label)) return 'carry';
  if (/supp|tank|defen|heal/i.test(label)) return 'support';
  return 'any';
}

function kitTexts(detail: AwakenerDetail): string[] {
  const texts: string[] = [];
  for (const skill of detail.skills) texts.push(renderText(skill.desc));
  for (const skill of detail.derivedSkills ?? []) texts.push(renderText(skill.desc));
  for (const talent of detail.talents ?? []) texts.push(renderText(talent.desc, { maxLevel: talent.maxLevel }));
  for (const overlay of detail.overlays ?? []) texts.push(renderText(overlay.desc));
  return texts.filter(Boolean);
}

/** Other awakeners a kit mentions by name. Longer names are matched first so "Doll: Inferno" is not read as "Doll". */
function kitLinks(detail: AwakenerDetail, texts: string[], all: AwakenerDetail[]): string[] {
  let haystack = [...texts, ...(detail.enlightens ?? []).map((item) => renderText(item.desc))].join('\n');
  const found: string[] = [];
  const others = all.filter((other) => other.slug !== detail.slug).sort((a, b) => b.name.length - a.name.length);
  // Remove the unit's own name first: "Murphy: Fauxborn" must not count as a mention of "Murphy".
  haystack = haystack.split(detail.name).join(' ');
  for (const other of others) {
    if (other.name.length < 4 || /^\d+$/.test(other.name)) continue;
    const pattern = new RegExp(`(^|[^A-Za-z])${other.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z:])`);
    if (pattern.test(haystack)) {
      found.push(other.slug);
      haystack = haystack.split(other.name).join(' ');
    }
  }
  return found;
}

function gearText(desc: Parameters<typeof renderText>[0]): string {
  return renderText(desc, { level: 'max' }).replace(/\s*\n\s*/g, ' / ').replace(/\s+/g, ' ').trim();
}

export function buildEngineData(sources: EngineSources): EngineData {
  const profileBySlug = new Map(sources.profiles.map((profile) => [profile.slug, profile]));
  const slugById = new Map(sources.awakeners.map((item) => [item.id, item.slug]));

  const units: EngineUnit[] = sources.awakeners.map((detail) => {
    const texts = kitTexts(detail);
    const profile = profileBySlug.get(detail.slug);
    const base = {
      id: detail.id,
      slug: detail.slug,
      name: detail.name,
      realm: detail.realm,
      divine: !!detail.isDivine,
      type: detail.type,
      rarity: detail.rarity,
      availability: detail.availability,
      released: detail.releaseDate,
      img: detail.images.portrait,
      rating: sources.ratings[detail.slug],
      builds: (detail.builds ?? []).map((build) => ({
        label: build.label,
        kind: buildKind(build.label),
        covenants: build.covenantIds ?? [],
        wheels: (build.wheels ?? []).map((group) => ({ tier: group.tier, ids: group.wheelIds })),
        mainstats: build.wheelMainstats,
        substats: build.substatPriority,
      })),
      sigWheels: detail.signatureWheelIds ?? [],
      posses: detail.posseIds ?? [],
      links: kitLinks(detail, texts, sources.awakeners),
      tags: detail.tags,
      token: detail.lineupToken,
    };
    if (profile) {
      const roles = profile.roles.filter((role): role is Role => ROLE_SET.has(role));
      return {
        ...base,
        roles: roles.length ? roles : ['support'],
        dmg: { source: profile.damage.source as EngineUnit['dmg']['source'], profile: profile.damage.profile },
        provides: clean(profile.provides),
        unlocks: cleanUnlocks(profile.unlocks, clean(profile.provides)),
        wants: clean(profile.wants),
        avoids: profile.avoids.filter((id): id is Mechanic => MECHANIC_SET.has(id)),
        auto: profile.auto.score,
        autoReasons: profile.auto.reasons,
      };
    }
    // Nobody has reviewed this awakener yet: estimate from open-data tags and kit text.
    const derived = deriveProfile(detail.type, texts);
    const provides: Strengths = { ...derived.provides };
    for (const tag of detail.tags) {
      const id = TAG_TO_MECHANIC[tag];
      if (id) provides[id] = Math.max(provides[id] ?? 0, 2);
    }
    return {
      ...base,
      roles: derived.roles,
      dmg: derived.dmg,
      provides,
      unlocks: derivedUnlocks(detail, provides),
      wants: derived.wants,
      avoids: [],
      auto: 3,
      autoReasons: ['Not reviewed yet. This is a neutral placeholder.'],
      derived: true,
    };
  });

  const wheels = sources.wheels.map((wheel) => {
    const text = gearText(wheel.desc);
    return {
      id: wheel.id,
      slug: wheel.slug,
      name: wheel.name,
      rarity: wheel.rarity,
      realm: wheel.realm,
      mainstat: wheel.mainstat,
      availability: wheel.availability,
      owner: wheel.ownerAwakenerId ? slugById.get(wheel.ownerAwakenerId) : undefined,
      tags: tagText(text),
      text,
      img: wheel.images.mini ?? wheel.images.art,
      token: wheel.lineupToken,
    };
  });

  const covenants = sources.covenants.map((covenant) => {
    const full = covenant.setEffects.find((effect) => effect.pieces === 6);
    const half = covenant.setEffects.find((effect) => effect.pieces === 3);
    const text = gearText(full?.desc);
    return {
      id: covenant.id,
      slug: covenant.slug,
      name: covenant.name,
      teamUnique: /Team Unique/.test(text),
      tags: tagText(text),
      stat: gearText(half?.desc),
      text,
      source: covenant.source,
      img: covenant.images.icon,
      token: covenant.lineupToken,
    };
  });

  const nameById = new Map(sources.awakeners.map((item) => [item.id, item.name]));
  const posses = sources.posses
    .filter((posse) => posse.equippable !== false)
    .map((posse) => {
      const text = gearText(posse.desc).replace(/ \/ Scaling guide:.*$/, '');
      // The last clause only applies while the owner is on the team, so it must not count for everyone.
      const ownerName = posse.ownerAwakenerId ? nameById.get(posse.ownerAwakenerId) : undefined;
      const cut = ownerName ? text.search(new RegExp(`"?${ownerName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"?( and [^:]+)?:`)) : -1;
      return {
        id: posse.id,
        slug: posse.slug,
        name: posse.name,
        realm: posse.realm,
        owner: posse.ownerAwakenerId ? slugById.get(posse.ownerAwakenerId) : undefined,
        tags: tagText(cut > 0 ? text.slice(0, cut) : text),
        text,
        img: posse.images.icon,
        token: posse.lineupToken,
      };
    });

  return { version: sources.version, units, wheels, covenants, posses, rules: sources.rules, nominal: sources.nominal };
}
