import { describe, expect, it } from 'vitest';
import { assignGear, assignPlanGear, findTeams, planTeams, rateTeam, tagText, type Context, type EngineData, type EngineUnit } from './index.ts';

const ctx: Context = { mode: 'story', auto: false, ruleset: 'faded', invest: 'high' };

function unit(slug: string, realm: EngineUnit['realm'], extra: Partial<EngineUnit> = {}): EngineUnit {
  return {
    id: `id-${slug}`,
    slug,
    name: slug.charAt(0).toUpperCase() + slug.slice(1),
    realm,
    divine: false,
    type: 'CHORUS',
    rarity: 'SSR',
    availability: 'PERMANENT',
    roles: ['support'],
    dmg: { source: 'none', profile: [] },
    provides: {},
    wants: {},
    avoids: [],
    auto: 3,
    autoReasons: [],
    rating: { story: { support: { tier: 'B' } }, endgame: { support: { tier: 'B' } }, confidence: 'high' },
    builds: [],
    sigWheels: [],
    posses: [],
    links: [],
    tags: [],
    ...extra,
  };
}

const carry = (slug: string, realm: EngineUnit['realm'], extra: Partial<EngineUnit> = {}) =>
  unit(slug, realm, {
    type: 'ASSAULT',
    roles: ['carry'],
    dmg: { source: 'command', profile: ['strike', 'multihit'] },
    rating: { story: { carry: { tier: 'A' } }, endgame: { carry: { tier: 'A' } }, confidence: 'high' },
    wants: { str: 3, vulnerable: 2 },
    ...extra,
  });

const wheel = (id: string, extra: Partial<EngineData['wheels'][number]> = {}): EngineData['wheels'][number] => ({
  id,
  slug: id,
  name: id,
  rarity: 'SSR',
  realm: 'NEUTRAL',
  mainstat: 'CRIT_RATE',
  availability: 'PERMANENT',
  tags: {},
  text: '',
  ...extra,
});

function fixture(): EngineData {
  const supportBuild = (covenants: string[], wheels: string[]) => [
    { label: 'Core', kind: 'any' as const, covenants, wheels: [{ tier: 'BIS_SSR' as const, ids: wheels }] },
  ];
  return {
    version: 'test',
    units: [
      carry('blade', 'CHAOS', { builds: [{ label: 'DPS', kind: 'carry', covenants: ['c-tu'], wheels: [{ tier: 'BIS_SSR', ids: ['w-crit', 'w-shared'] }] }] }),
      carry('fang', 'CARO', { rating: { story: { carry: { tier: 'B' } }, endgame: { carry: { tier: 'B' } }, confidence: 'high' } }),
      unit('breaker', 'CARO', { provides: { vulnerable: 3 }, builds: supportBuild(['c-tu', 'c-free'], ['w-shared', 'w-sup']) }),
      unit('hexer', 'CHAOS', { provides: { weakness: 3, str: 2 }, builds: supportBuild(['c-tu'], ['w-shared', 'w-sup']) }),
      unit('healer', 'CARO', { roles: ['sustain'], provides: { heal: 3, shield: 2 }, auto: 5 }),
      unit('battery', 'CHAOS', { roles: ['battery'], provides: { aliemus: 3, arithmetica: 2 } }),
      unit('filler', 'CARO', {}),
      unit('tide', 'AEQUOR', { provides: { vulnerable: 3, weakness: 3, heal: 3, str: 3 }, rating: { story: { support: { tier: 'S' } }, endgame: { support: { tier: 'S' } }, confidence: 'high' } }),
      unit('spark', 'ULTRA', { provides: { str: 3 } }),
      unit('twin-a', 'CHAOS', { provides: { str: 3 } }),
      unit('twin-b', 'CHAOS', { provides: { str: 3, draw: 2 } }),
      unit('dawn', 'CHAOS', { divine: true, provides: { str: 1 } }),
    ],
    wheels: [
      wheel('w-crit'),
      wheel('w-shared'),
      wheel('w-sup', { mainstat: 'ALIEMUS_REGEN' }),
      wheel('w-key', { mainstat: 'KEYFLARE_REGEN', tags: { keyflare: 2 } }),
      wheel('w-key-sr', { mainstat: 'KEYFLARE_REGEN', rarity: 'SR' }),
      wheel('w-vuln', { rarity: 'SR', tags: { vulnerable: 2 } }),
    ],
    covenants: [
      { id: 'c-tu', slug: 'april-tribute', name: 'Unique Set', teamUnique: true, tags: {}, stat: '', text: 'Team Unique: big bonus.' },
      { id: 'c-free', slug: 'burial-grounds-sighs', name: 'Free Set', teamUnique: false, tags: {}, stat: '', text: 'Bonus.' },
      { id: 'c-life', slug: 'life-drain', name: 'Life Drain', teamUnique: true, tags: { keyflare: 2 }, stat: '', text: 'Team Unique: Keyflare.' },
      { id: 'c-wolf', slug: 'steppenwolf', name: 'Wolf', teamUnique: false, tags: {}, stat: '', text: 'Base DMG.' },
    ],
    posses: [
      { id: 'p-ali', slug: 'tiny', name: 'Tiny', realm: 'FADED_LEGACY', tags: { aliemus: 3 }, text: 'Grant a chosen Awakener 35 Aliemus.' },
      { id: 'p-debuff', slug: 'voices', name: 'Voices', realm: 'FADED_LEGACY', tags: { vulnerable: 2, weakness: 2 }, text: 'Inflict Weakness and Vulnerable.' },
      { id: 'p-blade', slug: 'blade-posse', name: 'Blade Posse', realm: 'CHAOS', owner: 'blade', tags: { draw: 2 }, text: 'Draw 2. Blade: bonus.' },
    ],
    rules: { exclusive: [['twin-a', 'twin-b']], pairs: [] },
  };
}

describe('tagText', () => {
  it('reads team-facing effects from gear text', () => {
    expect(tagText('Inflict 1 stack of Weakness and Vulnerable on each enemy, and Steal X STR from them.')).toMatchObject({ vulnerable: 2, weakness: 2, 'str-down': 2 });
    expect(tagText('Gain 3 Arithmetica.')).toEqual({ arithmetica: 3 });
    expect(tagText('Grant a chosen Awakener 35 Aliemus.')).toEqual({ aliemus: 3 });
    expect(tagText('Draw 4 cards.')).toEqual({ draw: 3 });
  });
  it('ignores effects that only feed the wielder', () => {
    expect(tagText('After triggering Posse, the wielder gains 9 Aliemus.').aliemus).toBeUndefined();
    expect(tagText('After each Posse is Unleashed, all Awakeners gain 3 Aliemus.').aliemus).toBe(1);
  });
});

describe('findTeams', () => {
  const data = fixture();

  it('never builds a team with more than two realms or two forms of one character', () => {
    for (const anchor of ['blade', 'fang', 'tide', 'spark']) {
      const result = findTeams(data, { locked: [anchor], ctx, limit: 20 });
      expect(result.teams.length).toBeGreaterThan(0);
      for (const team of result.teams) {
        const realms = new Set(team.members.map((slug) => data.units.find((item) => item.slug === slug)?.realm));
        expect(realms.size).toBeLessThanOrEqual(2);
        expect(team.members.includes('twin-a') && team.members.includes('twin-b')).toBe(false);
        expect(new Set(team.members).size).toBe(4);
        expect(team.fit).toBeGreaterThanOrEqual(0);
        expect(team.fit).toBeLessThanOrEqual(100);
      }
    }
  });

  it('prefers supports that cover what the team is missing', () => {
    const best = findTeams(data, { locked: ['blade'], ctx, limit: 1 }).teams[0];
    expect(best?.carry).toBe('blade');
    // Tide covers Vulnerable, Weakness, healing and the STR that Blade wants in one slot.
    expect(best?.members).toContain('tide');
    const needs = Object.fromEntries((best?.breakdown.needs ?? []).map((need) => [need.key, need.level]));
    expect(needs.vulnerable).toBe(1);
    expect(needs.weakness).toBe(1);
  });

  it('respects a forced damage dealer and the owned pool', () => {
    const result = findTeams(data, { locked: ['fang', 'blade'], carry: 'fang', ctx, pool: ['fang', 'blade', 'breaker', 'healer', 'filler'], limit: 3 });
    for (const team of result.teams) {
      expect(team.carry).toBe('fang');
      for (const slug of team.members) expect(['fang', 'blade', 'breaker', 'healer', 'filler']).toContain(slug);
    }
  });

  it('reports why locked awakeners cannot share a team', () => {
    expect(findTeams(data, { locked: ['fang', 'tide', 'spark'], ctx }).problem).toMatch(/two realms/);
    expect(findTeams(data, { locked: ['twin-a', 'twin-b'], ctx }).problem).toMatch(/same character/);
  });

  it('ranks partners and explains them', () => {
    const result = findTeams(data, { locked: ['blade'], ctx });
    expect(result.partners[0]?.gap).toBe(0);
    for (const partner of result.partners) expect(partner.reasons.length).toBeGreaterThan(0);
    const values = result.partners.map((partner) => partner.value);
    expect([...values].sort((a, b) => b - a)).toEqual(values);
  });

  it('leaves out effects that need dupes on an account without them, and says who adds them', () => {
    const gated = fixture();
    const breaker = gated.units.find((item) => item.slug === 'breaker') as EngineUnit;
    breaker.unlocks = { vulnerable: 'E1' };
    const team = ['fang', 'breaker', 'healer', 'filler'];
    const need = (invest: Context['invest']) => rateTeam(gated, team, { ...ctx, invest }, 'fang')?.breakdown.needs.find((item) => item.key === 'vulnerable');

    const fresh = need('low');
    expect(fresh?.level).toBe(0);
    expect(fresh?.by).toEqual([]);
    expect(fresh?.note).toBe('Breaker adds it at Enlighten 1');
    const invested = need('high');
    expect(invested?.level).toBe(1);
    expect(invested?.by).toEqual(['Breaker']);
    expect(invested?.note).toBeUndefined();

    // Two members with the same lock share one sentence.
    (gated.units.find((item) => item.slug === 'filler') as EngineUnit).provides = { vulnerable: 1 };
    (gated.units.find((item) => item.slug === 'filler') as EngineUnit).unlocks = { vulnerable: 'E1' };
    expect(need('low')?.note).toBe('Breaker and Filler add it at Enlighten 1');

    // The same support without the lock counts on both accounts.
    const open = rateTeam(fixture(), team, { ...ctx, invest: 'low' }, 'fang')?.breakdown.needs.find((item) => item.key === 'vulnerable');
    expect(open?.level).toBe(1);
    // A fresh account gets no credit for the locked effect in the member's reasons either.
    const reasons = (invest: Context['invest']) => (rateTeam(gated, team, { ...ctx, invest }, 'fang')?.breakdown.reasons.breaker ?? []).join(' ');
    expect(reasons('low')).not.toMatch(/Vulnerable/);
    expect(reasons('high')).toMatch(/Vulnerable/);
  });

  it('names both tiers when a fresh account counts a rating that needs dupes for less', () => {
    const rated = fixture();
    const fang = rated.units.find((item) => item.slug === 'fang') as EngineUnit;
    fang.rating = { story: { carry: { tier: 'S', at: 'OE' } }, endgame: { carry: { tier: 'S', at: 'OE' } }, confidence: 'high' };
    const team = ['fang', 'breaker', 'healer', 'filler'];
    const lead = (invest: Context['invest']) => rateTeam(rated, team, { ...ctx, invest }, 'fang')?.breakdown.reasons.fang?.[0];
    // The portrait badge shows the published S, so the reason has to say why it counts as A here.
    expect(lead('low')).toBe('Main damage dealer (A tier for Story without dupes, S at Over-Exalt)');
    expect(lead('high')).toBe('Main damage dealer (S tier for Story)');

    // A dupe level that does not cost a whole tier keeps the short wording.
    fang.rating = { story: { carry: { tier: 'S', at: 'E1' } }, endgame: { carry: { tier: 'S', at: 'E1' } }, confidence: 'high' };
    expect(lead('low')).toBe('Main damage dealer (S tier for Story)');
  });

  it('values a divine realm and auto-friendly units when asked to', () => {
    const plain = rateTeam(data, ['blade', 'hexer', 'battery', 'twin-a'], ctx);
    const divine = rateTeam(data, ['blade', 'hexer', 'battery', 'dawn'], ctx);
    expect((divine?.breakdown.parts.find((part) => part.key === 'realm')?.value ?? 0) > (plain?.breakdown.parts.find((part) => part.key === 'realm')?.value ?? 0)).toBe(true);
    const manual = rateTeam(data, ['fang', 'breaker', 'healer', 'filler'], ctx);
    const auto = rateTeam(data, ['fang', 'breaker', 'healer', 'filler'], { ...ctx, auto: true });
    expect(auto?.breakdown.parts.some((part) => part.key === 'auto')).toBe(true);
    expect(manual?.breakdown.parts.some((part) => part.key === 'auto')).toBe(false);
  });
});

describe('gear', () => {
  const data = fixture();

  it('gives each wheel to one member and each Team Unique set to one wielder', () => {
    const team = rateTeam(data, ['blade', 'breaker', 'hexer', 'healer'], ctx);
    expect(team).toBeDefined();
    const gear = assignGear(data, team!, { ctx });
    const wheels = gear.members.flatMap((member) => member.wheels.map((pick) => pick.id));
    expect(new Set(wheels).size).toBe(wheels.length);
    const unique = gear.members.map((member) => member.covenant?.id).filter((id) => data.covenants.find((item) => item.id === id)?.teamUnique);
    expect(new Set(unique).size).toBe(unique.length);
    expect(gear.members.find((member) => member.slug === 'blade')?.covenant?.id).toBe('c-tu');
    expect(gear.members.find((member) => member.slug === 'blade')?.wheels[0]?.id).toBe('w-crit');
  });

  it('plans a Keyflare source when no kit makes Keyflare', () => {
    const team = rateTeam(data, ['blade', 'breaker', 'hexer', 'healer'], { ...ctx, ruleset: 'astral' });
    const gear = assignGear(data, team!, { ctx: { ...ctx, ruleset: 'astral' } });
    expect(gear.keyflare.plan).toBe('gear');
    const bot = gear.members.find((member) => member.job === 'keyflare');
    expect(bot).toBeDefined();
    expect(bot?.mainstats[0]).toBe('KEYFLARE_REGEN');
    // Caro is on the team, so Life Drain would feed Embryo Fusion instead of Keyflare.
    expect(bot?.covenant?.id).not.toBe('c-life');
    const chaos = rateTeam(data, ['blade', 'hexer', 'battery', 'twin-a'], ctx);
    const chaosGear = assignGear(data, chaos!, { ctx });
    expect(chaosGear.members.find((member) => member.job === 'keyflare')?.covenant?.id).toBe('c-life');
  });

  it("picks the damage dealer's own posse, and keeps posses and wheels unique across a plan", () => {
    const team = rateTeam(data, ['blade', 'breaker', 'hexer', 'healer'], ctx);
    expect(assignGear(data, team!, { ctx }).posse?.id).toBe('p-blade');
    const plan = planTeams(data, { teams: 2, ctx });
    expect(plan.length).toBe(2);
    const members = plan.flatMap((item) => item.members);
    expect(new Set(members).size).toBe(members.length);
    const gear = assignPlanGear(data, plan, ctx);
    const posses = gear.map((item) => item.posse?.id);
    expect(new Set(posses).size).toBe(posses.length);
    const wheels = gear.flatMap((item) => item.members.flatMap((member) => member.wheels.map((pick) => pick.id)));
    expect(new Set(wheels).size).toBe(wheels.length);
  });
});
