/**
 * Checks the engine against the real synced data: every awakener must get a legal, fully geared team in every mode.
 * These tests catch data drift (a renamed covenant, a wheel that disappeared) as well as engine bugs.
 */
import { describe, expect, it } from 'vitest';
import { engineSources } from '../../scripts/lib/load.mjs';
import { MODE_LIST, assignGear, assignPlanGear, buildEngineData, defaultLead, findTeamsPrepared, planTeams, prepare, rateTeam } from './index.ts';
import type { Context, EngineData, Rating, TeamResult } from './types.ts';

const data: EngineData = buildEngineData(engineSources());
const unit = (slug: string) => data.units.find((item) => item.slug === slug)!;
const wheelIds = new Set(data.wheels.map((item) => item.id));
const covenantById = new Map(data.covenants.map((item) => [item.id, item]));
const posseIds = new Set(data.posses.map((item) => item.id));

function expectLegal(team: TeamResult) {
  expect(team.members).toHaveLength(4);
  expect(new Set(team.members).size).toBe(4);
  expect(new Set(team.members.map((slug) => unit(slug).realm)).size).toBeLessThanOrEqual(2);
  for (const group of data.rules.exclusive) expect(team.members.filter((slug) => group.includes(slug)).length).toBeLessThanOrEqual(1);
  expect(team.members).toContain(team.carry);
  expect(team.fit).toBeGreaterThanOrEqual(0);
  expect(team.fit).toBeLessThanOrEqual(100);
}

function expectGeared(team: TeamResult, ctx: Context) {
  const gear = assignGear(data, team, { ctx });
  expect(gear.members.map((member) => member.slug)).toEqual(team.members);
  const wheels = gear.members.flatMap((member) => member.wheels.map((pick) => pick.id));
  expect(wheels).toHaveLength(8);
  expect(new Set(wheels).size).toBe(8);
  for (const id of wheels) expect(wheelIds.has(id)).toBe(true);
  // The easier-to-get wheels are real alternatives: never a wheel somebody in the team already has equipped.
  const budget = gear.members.flatMap((member) => member.budget.map((pick) => pick.id));
  expect(new Set(budget).size).toBe(budget.length);
  for (const id of budget) {
    expect(wheelIds.has(id)).toBe(true);
    expect(wheels).not.toContain(id);
  }
  const unique = gear.members.map((member) => member.covenant?.id).filter((id) => id && covenantById.get(id)?.teamUnique);
  expect(new Set(unique).size).toBe(unique.length);
  for (const member of gear.members) {
    expect(member.covenant && covenantById.has(member.covenant.id)).toBe(true);
    for (const pick of member.wheels) expect(pick.why.length).toBeGreaterThan(0);
  }
  expect(gear.posse && posseIds.has(gear.posse.id)).toBe(true);
  expect(gear.keyflare.text.length).toBeGreaterThan(0);
}

describe('real data', () => {
  it('fields a brand-new awakener that has no write-up or rating yet', () => {
    // The daily sync publishes new Awakeners before anyone has reviewed them. The engine must still build
    // legal, geared teams around them from a profile estimated out of their cards. `npm run validate` lists
    // them for review instead of failing.
    const sources = engineSources();
    const newest = [...sources.awakeners].sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))[0]!.slug;
    const bare = buildEngineData({
      ...sources,
      profiles: sources.profiles.filter((profile: { slug: string }) => profile.slug !== newest),
      ratings: Object.fromEntries(Object.entries(sources.ratings as Record<string, Rating>).filter(([slug]) => slug !== newest)),
    });
    const fresh = bare.units.find((item) => item.slug === newest)!;
    expect(fresh.derived).toBe(true);
    expect(fresh.rating).toBeUndefined();
    expect(fresh.roles.length).toBeGreaterThan(0);
    for (const mode of MODE_LIST) {
      const ctx: Context = { mode: mode.id, auto: mode.id === 'farm', ruleset: mode.id === 'endgame' || mode.id === 'boss' ? 'astral' : 'faded', invest: 'low' };
      const result = findTeamsPrepared(prepare(bare, ctx), { locked: [newest], carry: defaultLead(bare, [newest], ctx), limit: 2 });
      expect(result.problem, mode.id).toBeUndefined();
      expect(result.teams.length, mode.id).toBeGreaterThan(0);
      expect(result.teams[0]!.members).toContain(newest);
      expect(new Set(result.teams[0]!.members.map((slug) => bare.units.find((item) => item.slug === slug)!.realm)).size).toBeLessThanOrEqual(2);
      const gear = assignGear(bare, result.teams[0]!, { ctx });
      expect(gear.members.flatMap((member) => member.wheels)).toHaveLength(8);
    }
  });

  it('is calibrated for the current data', () => {
    expect(Object.keys(data.nominal ?? {})).toHaveLength(MODE_LIST.length * 4);
  });

  for (const mode of MODE_LIST) {
    it(`builds a legal, geared team around every awakener: ${mode.short}`, () => {
      const ctx: Context = { mode: mode.id, auto: false, ruleset: mode.id === 'endgame' || mode.id === 'boss' ? 'astral' : 'faded', invest: 'low' };
      const P = prepare(data, ctx);
      // Story checks everyone. The other modes check every third awakener to keep the suite fast.
      const anchors = data.units.filter((_, index) => mode.id === 'story' || index % 3 === 0);
      for (const anchor of anchors) {
        const result = findTeamsPrepared(P, { locked: [anchor.slug], carry: defaultLead(data, [anchor.slug], ctx), limit: 3 });
        expect(result.problem, anchor.slug).toBeUndefined();
        expect(result.teams.length, anchor.slug).toBeGreaterThan(0);
        for (const team of result.teams) {
          expect(team.members).toContain(anchor.slug);
          expectLegal(team);
        }
        expectGeared(result.teams[0]!, ctx);
        expect(result.partners.length).toBeGreaterThan(10);
      }
    }, 60_000);
  }

  it('prefers auto-friendly teams when auto-battle is on', () => {
    const base: Context = { mode: 'farm', auto: false, ruleset: 'faded', invest: 'low' };
    const manual = findTeamsPrepared(prepare(data, base), { locked: ['mouchette'], carry: 'mouchette', limit: 1 }).teams[0]!;
    const auto = findTeamsPrepared(prepare(data, { ...base, auto: true }), { locked: ['mouchette'], carry: 'mouchette', limit: 1 }).teams[0]!;
    expect(auto.breakdown.auto).toBeGreaterThanOrEqual(manual.breakdown.auto);
  });

  it('spots debuffs that need dupes on an awakener nobody has reviewed', () => {
    // Without a written profile the open-data tags stand in, and they list Vulnerable and Weakness even when
    // only an Enlighten adds them. The reviewed profiles are the reference for what the estimate should find.
    const sources = engineSources();
    for (const reviewed of data.units.filter((entry) => entry.unlocks)) {
      const bare = buildEngineData({ ...sources, profiles: sources.profiles.filter((profile: { slug: string }) => profile.slug !== reviewed.slug) });
      const estimated = bare.units.find((item) => item.slug === reviewed.slug)!;
      expect(estimated.derived).toBe(true);
      for (const key of ['vulnerable', 'weakness'] as const) {
        if (reviewed.unlocks?.[key]) expect(estimated.unlocks?.[key], `${reviewed.slug} ${key}`).toBe(reviewed.unlocks[key]);
      }
    }
    // Aigis applies Vulnerable from her base kit, so nothing is locked.
    const bare = buildEngineData({ ...sources, profiles: sources.profiles.filter((profile: { slug: string }) => profile.slug !== 'aigis') });
    expect(bare.units.find((item) => item.slug === 'aigis')!.unlocks).toBeUndefined();
  });

  it('does not credit a fresh account with debuffs that need dupes', () => {
    const fresh: Context = { mode: 'story', auto: false, ruleset: 'faded', invest: 'low' };
    for (const item of data.units.filter((entry) => entry.unlocks)) {
      const team = findTeamsPrepared(prepare(data, fresh), { locked: [item.slug], limit: 1 }).teams[0]!;
      for (const key of ['vulnerable', 'weakness'] as const) {
        if (!item.unlocks?.[key]) continue;
        const coveredBy = (ctx: Context) => rateTeam(data, team.members, ctx, team.carry)!.breakdown.needs.find((need) => need.key === key)!.by;
        expect(coveredBy(fresh), `${item.slug} ${key}`).not.toContain(item.name);
        expect(coveredBy({ ...fresh, invest: 'high' }), `${item.slug} ${key}`).toContain(item.name);
      }
    }
  });

  it('respects a roster: only owned awakeners are used', () => {
    const ctx: Context = { mode: 'story', auto: false, ruleset: 'faded', invest: 'low' };
    const pool = data.units.filter((item) => item.availability === 'PERMANENT' || item.availability === 'WELFARE').map((item) => item.slug);
    const result = findTeamsPrepared(prepare(data, ctx), { locked: ['aurita'], pool, limit: 3 });
    for (const team of result.teams) for (const slug of team.members) expect(pool).toContain(slug);
  });

  it('plans five D-Tide teams without sharing awakeners, wheels or posses', () => {
    const ctx: Context = { mode: 'endgame', auto: false, ruleset: 'astral', invest: 'low', ring: 'AEQUOR' };
    const teams = planTeams(data, { teams: 5, ctx });
    expect(teams).toHaveLength(5);
    const members = teams.flatMap((team) => team.members);
    expect(new Set(members).size).toBe(20);
    expect(members.filter((slug) => slug.startsWith('ramona')).length).toBeLessThanOrEqual(1);
    const gear = assignPlanGear(data, teams, ctx);
    const wheels = gear.flatMap((team) => team.members.flatMap((member) => member.wheels.map((pick) => pick.id)));
    expect(new Set(wheels).size).toBe(wheels.length);
    const posses = gear.map((team) => team.posse?.id).filter(Boolean);
    expect(new Set(posses).size).toBe(posses.length);
  }, 30_000);
});
