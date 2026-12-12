import { describe, expect, it } from 'vitest';
import { cardAnchor, findCard, resolveFlow, type FlowKit, type FlowPosse, type FlowStep } from './flow.ts';

const xu: FlowKit = {
  slug: 'xu',
  name: 'Xu',
  realm: 'CARO',
  images: { card: 'assets/game/awakeners/xu-card.webp', portrait: 'assets/game/awakeners/xu.webp' },
  skills: [
    { id: 'skill.xu.strike', name: 'Strike', slot: 'Strike', cost: 1 },
    { id: 'skill.xu.fan-sealed-kiss', name: 'Fan-Sealed Kiss', slot: 'Skill2', cost: 2 },
    { id: 'skill.xu.lady-of-dreamless-land', name: 'Lady of Dreamless Land', slot: 'Rouse', cost: 3 },
    { id: 'skill.xu.mist-bound-vow', name: 'Mist-Bound Vow', slot: 'Exalt', cost: '100' },
    { id: 'skill.xu.mice', name: 'Mice Assemble', slot: 'Skill1', cost: 'X' },
  ],
  derivedSkills: [
    { id: 'derived.xu.enthrall', name: 'Enthrall' },
    { id: 'derived.xu.free-card', name: 'Free Card', cost: 0 },
  ],
};
const noArt: FlowKit = { slug: 'new-one', name: 'New One', realm: 'ULTRA', images: { portrait: 'assets/game/awakeners/new-one.webp' }, skills: [] };
const kits = new Map([xu, noArt].map((kit) => [kit.slug, kit]));
const kitOf = (slug: string) => kits.get(slug);
const posse: FlowPosse = { slug: 'miracles-dawn', name: "Miracle's Dawn", realm: 'CARO', images: { icon: 'assets/game/posses/posse-0020.webp' } };

describe('findCard', () => {
  it('reads cost and type from the kit, and pays Exalts in Aliemus', () => {
    expect(findCard(xu, 'Fan-Sealed Kiss')).toEqual({ id: 'skill.xu.fan-sealed-kiss', name: 'Fan-Sealed Kiss', kind: 'skill', cost: '2', costUnit: 'Arithmetica' });
    expect(findCard(xu, 'Lady of Dreamless Land')).toMatchObject({ kind: 'rouse', cost: '3', costUnit: 'Arithmetica' });
    expect(findCard(xu, 'Mist-Bound Vow')).toMatchObject({ kind: 'exalt', cost: '100', costUnit: 'Aliemus' });
    expect(findCard(xu, 'Strike')).toMatchObject({ kind: 'strike', cost: '1' });
    expect(findCard(xu, 'Mice Assemble')).toMatchObject({ cost: 'X' });
  });

  it('finds the cards a kit generates, with a cost only when the game lists one', () => {
    expect(findCard(xu, 'Enthrall')).toEqual({ id: 'derived.xu.enthrall', name: 'Enthrall', kind: 'generated', cost: undefined, costUnit: 'Arithmetica' });
    expect(findCard(xu, 'Free Card')).toMatchObject({ kind: 'generated', cost: '0' });
  });

  it('needs the exact name', () => {
    expect(findCard(xu, 'fan-sealed kiss')).toBeUndefined();
    expect(findCard(xu, 'Nothing')).toBeUndefined();
  });
});

describe('resolveFlow', () => {
  const steps: FlowStep[] = [
    { who: 'xu', card: 'Lady of Dreamless Land', goal: 'setup', text: 'Rouse Xu early.' },
    { posse: true, goal: 'buff', text: 'Use the Posse.' },
    { who: 'xu', card: 'Mist-Bound Vow', goal: 'burst', text: 'Exalt.' },
  ];

  it('fills each step from the game data and links to the full card text', () => {
    const tiles = resolveFlow(steps, kitOf, posse);
    expect(tiles).toHaveLength(3);
    expect(tiles[0]).toMatchObject({
      goalLabel: 'Set up',
      name: 'Lady of Dreamless Land',
      owner: 'Xu',
      kindLabel: 'Rouse',
      cost: '3',
      costUnit: 'Arithmetica',
      art: 'assets/game/awakeners/xu-card.webp',
      artShape: 'tall',
      realm: 'CARO',
      link: '/awakeners/xu/#card-xu-lady-of-dreamless-land',
    });
    expect(tiles[1]).toMatchObject({ name: "Miracle's Dawn", kindLabel: 'Posse', artShape: 'icon', link: '/posses/#miracles-dawn' });
    expect(tiles[1]?.owner).toBeUndefined();
    expect(tiles[2]).toMatchObject({ kindLabel: 'Exalt', cost: '100', costUnit: 'Aliemus' });
  });

  it('keeps a step whose card the game data no longer has', () => {
    const [tile] = resolveFlow([{ who: 'xu', card: 'Renamed Upstream', goal: 'stack', text: 'Play it.' }], kitOf);
    expect(tile).toMatchObject({ name: 'Renamed Upstream', owner: 'Xu', kindLabel: 'Card', art: 'assets/game/awakeners/xu-card.webp', link: '/awakeners/xu/#skills' });
    expect(tile?.cost).toBeUndefined();
    expect(tile?.costUnit).toBeUndefined();
  });

  it('keeps a step whose Awakener is gone, and a Posse step with no Posse', () => {
    const tiles = resolveFlow(
      [
        { who: 'removed', card: 'Some Card', goal: 'buff', text: 'Play it.' },
        { posse: true, goal: 'buff', text: 'Use it.' },
        { who: 'new-one', card: 'Anything', goal: 'debuff', text: 'Play it.' },
      ],
      kitOf,
    );
    expect(tiles[0]).toMatchObject({ name: 'Some Card', kindLabel: 'Card' });
    expect(tiles[0]?.art).toBeUndefined();
    expect(tiles[0]?.link).toBeUndefined();
    expect(tiles[1]).toMatchObject({ name: 'Your Posse', link: '/posses/' });
    expect(tiles[2]).toMatchObject({ art: 'assets/game/awakeners/new-one.webp', artShape: 'icon' });
  });
});

describe('cardAnchor', () => {
  it('makes a plain anchor from any card id', () => {
    expect(cardAnchor('skill.xu.fan-sealed-kiss')).toBe('card-xu-fan-sealed-kiss');
    expect(cardAnchor('derived.goliath.blades-dominion-normal')).toBe('card-goliath-blades-dominion-normal');
    expect(cardAnchor('Skill.Odd Id!"<>')).toBe('card-odd-id');
  });
});

describe('card text on the tiles', () => {
  it('hands each found card and the Posse to the renderer, with the owner', () => {
    const kit = { slug: 'ann', name: 'Ann', realm: 'CHAOS', images: {}, skills: [{ id: 'skill.ann.jab', name: 'Jab', slot: 'Skill1', cost: 1, desc: { template: 'Deal damage.' } }] };
    const posse = { slug: 'crew', name: 'Crew', realm: 'CHAOS', images: {}, desc: { template: 'Draw.' } };
    const seen: (string | undefined)[] = [];
    const render = (desc: object, owner?: string) => {
      seen.push(owner);
      return `<p>${(desc as { template: string }).template}</p>`;
    };
    const tiles = resolveFlow(
      [
        { who: 'ann', card: 'Jab', goal: 'burst', text: 'Hit.' },
        { who: 'ann', card: 'Gone', goal: 'buff', text: 'Old.' },
        { posse: true, goal: 'buff', text: 'Use it.' },
      ],
      () => kit,
      posse,
      render,
    );
    expect(tiles.map((tile) => tile.html)).toEqual(['<p>Deal damage.</p>', undefined, '<p>Draw.</p>']);
    expect(seen).toEqual(['ann', undefined]);
    // Without a renderer nothing changes.
    expect(resolveFlow([{ who: 'ann', card: 'Jab', goal: 'burst', text: 'Hit.' }], () => kit)[0]?.html).toBeUndefined();
  });
});
