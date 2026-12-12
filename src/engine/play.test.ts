/**
 * The generated "How to play it" plan of the line-up builder. Card reading must stay conservative: a caption may
 * only name an effect the card text states outright.
 */
import { describe, expect, it } from 'vitest';
import { awakenerDetails, engineSources } from '../../scripts/lib/load.mjs';
import { buildEngineData } from './index.ts';
import { buildPlayKit, planTeam, readCard, spareCards, type PlayData } from './play.ts';
import type { EngineUnit } from './types.ts';

describe('readCard', () => {
  it('reads plain effects', () => {
    expect(readCard('Deal 40% ATK DMG and apply Vulnerable for 1 turn. Embryo Fusion +15.', 'skill')).toMatchObject({ effects: ['vulnerable'], dmg: 40 });
    expect(readCard('Temporarily reduce all enemies\' STR▼ by 15% DEF. Draw 1 card.', 'skill').effects).toEqual(['str-down', 'draw']);
    expect(readCard('Gain 70% DEF Shield. Grant all other Awakeners 10 Aliemus.', 'skill').effects).toEqual(['aliemus', 'shield']);
  });

  it('multiplies damage by the hit count and marks area damage', () => {
    expect(readCard('Randomly deal 37.5% ATK DMG 3 times.', 'skill')).toMatchObject({ dmg: 112.5, hits: 3 });
    expect(readCard('Deal 150% ATK DMG to all enemies 1 time.', 'exalt')).toMatchObject({ dmg: 150, aoe: true });
  });

  it('does not count Fixed DMG as the big hit', () => {
    expect(readCard('Deal 10000% ATK Fixed DMG to the highest-HP enemy. Inflict Weakness for 2 turns.', 'skill')).toMatchObject({ effects: ['weakness'], dmg: 0 });
  });

  it('ignores conditional branches', () => {
    // Bracketed Devour clauses and anything after a stance label.
    expect(readCard('[Devour: Obtain 20% ATK STR.] Gain 80% DEF Shield.', 'exalt').effects).toEqual(['shield']);
    expect(readCard('Restore 45% CON HP. Quasar: Gain 15% ATK STR.', 'skill').effects).toEqual(['heal']);
    expect(readCard('Deal 60% ATK DMG. If the target is Poisoned, draw 2 cards.', 'skill').effects).toEqual([]);
  });

  it('reads only the lasting part of a Rouse', () => {
    expect(readCard('Ramona gains 50 Aliemus. Rouse: After Ramona plays a card, she gains 1 Arithmetica, up to 3 times per turn.', 'rouse').effects).toEqual(['arithmetica']);
  });

  it('does not read a cleanse of your own debuff as a debuff on the enemy', () => {
    expect(readCard('Dispel your own Weakness State, inflicting 1 stack of Vulnerable.', 'exalt').effects).toEqual(['vulnerable']);
  });

  it('marks cards that let you choose who gets the Aliemus', () => {
    expect(readCard('Choose 1 other Awakener to gain 30 Aliemus.', 'skill')).toMatchObject({ effects: ['aliemus'], chooses: true });
  });
});

const data = buildEngineData(engineSources());
const units = new Map<string, EngineUnit>(data.units.map((unit) => [unit.slug, unit]));
const details = awakenerDetails() as Record<string, Parameters<typeof buildPlayKit>[0]> | Parameters<typeof buildPlayKit>[0][];
const detailList = (Array.isArray(details) ? details : Object.values(details)) as (Parameters<typeof buildPlayKit>[0] & { slug: string })[];
const play: PlayData = { kits: Object.fromEntries(detailList.map((detail) => [detail.slug, buildPlayKit(detail)])), curated: {} };

describe('buildPlayKit', () => {
  it('reads a kit for every Awakener in the data', () => {
    for (const unit of data.units) {
      const kit = play.kits[unit.slug];
      expect(kit, unit.slug).toBeDefined();
      expect(kit?.cards.some((card) => card.kind === 'rouse'), `${unit.slug} rouse`).toBe(true);
    }
  });
});

describe('planTeam', () => {
  const members = ['doresain', 'caraboo', 'pickman', 'thais'];

  it('opens with the damage dealer, ends with the big hit and shows every member', () => {
    const plan = planTeam({ carry: 'doresain', members, units, play });
    expect(plan.curated).toBe(0);
    expect(plan.tiles.length).toBeGreaterThanOrEqual(3);
    expect(plan.tiles.length).toBeLessThanOrEqual(6);
    expect(plan.tiles[0]).toMatchObject({ goal: 'setup', owner: 'Doresain', kind: 'rouse' });
    expect(plan.tiles.at(-1)).toMatchObject({ goal: 'burst', owner: 'Doresain' });
    for (const slug of members) expect(plan.tiles.some((tile) => tile.owner === units.get(slug)?.name), slug).toBe(true);
    for (const tile of plan.tiles) expect(tile.link).toMatch(/^\/awakeners\/[a-z0-9-]+\/#/);
  });

  it('adds the Posse before the finisher', () => {
    const posse = data.posses[0]!;
    const plan = planTeam({ carry: 'doresain', members, units, play, posse });
    const at = plan.tiles.findIndex((tile) => tile.kind === 'posse');
    expect(at).toBe(plan.tiles.length - 2);
    expect(plan.tiles[at]?.name).toBe(posse.name);
  });

  it('reuses hand-written steps only when the Awakeners and Posse they name are on the team', () => {
    const written: PlayData = {
      kits: play.kits,
      curated: {
        doresain: [
          { who: 'doresain', card: 'Crimson Invite', goal: 'setup', text: 'Written opener.', needs: [] },
          { who: 'pickman', card: 'Truth in Delusion', goal: 'buff', text: 'Written Pickman step.', needs: [] },
          { who: 'thais', card: 'Ancient Caress', goal: 'charge', text: 'Written step about Ramona.', needs: ['ramona'] },
          { who: 'caraboo', card: 'Snowy Hex', goal: 'debuff', text: 'Written step about the Posse.', needs: [], posse: 'some-other-posse' },
          { who: 'doresain', card: 'Necrotic Gala', goal: 'burst', text: 'Written finisher.', needs: [] },
        ],
      },
    };
    const plan = planTeam({ carry: 'doresain', members, units, play: written });
    const texts = plan.tiles.map((tile) => tile.text);
    expect(texts).toContain('Written opener.');
    expect(texts).toContain('Written Pickman step.');
    expect(texts).toContain('Written finisher.');
    expect(texts).not.toContain('Written step about Ramona.');
    expect(texts).not.toContain('Written step about the Posse.');
    expect(plan.curated).toBe(3);
  });

  it('survives hand-written steps that point at a card the game no longer has', () => {
    const written: PlayData = { kits: play.kits, curated: { doresain: [{ who: 'doresain', card: 'Renamed Card', goal: 'burst', text: 'Old step.', needs: [] }] } };
    const plan = planTeam({ carry: 'doresain', members, units, play: written });
    expect(plan.tiles.map((tile) => tile.text)).not.toContain('Old step.');
    expect(plan.tiles.at(-1)?.goal).toBe('burst');
  });

  it('returns nothing instead of throwing when a kit is missing', () => {
    expect(planTeam({ carry: 'doresain', members, units, play: { kits: {}, curated: {} } }).tiles).toEqual([]);
    expect(planTeam({ carry: 'nobody', members: ['nobody', 'a', 'b', 'c'], units, play }).tiles).toEqual([]);
  });

  it('makes a plan with site-style captions for the best team of every damage dealer', () => {
    for (const lead of data.units.filter((unit) => unit.roles.includes('carry'))) {
      const mates = data.units.filter((unit) => unit.slug !== lead.slug && unit.realm === lead.realm).slice(0, 3).map((unit) => unit.slug);
      if (mates.length < 3) continue;
      const plan = planTeam({ carry: lead.slug, members: [lead.slug, ...mates], units, play });
      expect(plan.tiles.length, lead.slug).toBeGreaterThanOrEqual(3);
      expect(plan.tiles.length, lead.slug).toBeLessThanOrEqual(6);
      for (const tile of plan.tiles) expect(tile.text, `${lead.slug}: ${tile.text}`).not.toMatch(/[;–—]|undefined/);
    }
  });

  it('lists every other card of the team once, best first, for when the plan cards are not in hand', () => {
    const input = { carry: 'doresain', members, units, play };
    const plan = planTeam(input);
    const spare = spareCards(input, plan);
    const inPlan = new Set(plan.tiles.map((tile) => tile.link));
    // Four kits of six cards. The eight plain Strike and Defense cards share one row.
    const cards = spare.filter((card) => card.link);
    expect(cards.length + inPlan.size).toBe(4 * 6 - 8);
    expect(new Set(cards.map((card) => card.link)).size).toBe(cards.length);
    for (const card of cards) expect(inPlan.has(card.link)).toBe(false);
    expect(spare.filter((card) => !card.link)).toHaveLength(1);
    const tiers = spare.map((card) => ['next', 'good', 'filler', 'read'].indexOf(card.tier));
    expect(tiers).toEqual([...tiers].sort((a, b) => a - b));
    for (const card of spare) expect(card.text).not.toMatch(/[;\u2013\u2014]|undefined/);
    expect(spareCards(input, { tiles: [], curated: 0 })).toEqual([]);
  });
});
