/**
 * The card flow on a comp page: "How to play it" drawn as a row of cards with one short caption each.
 *
 * A step in `comps.json` only names a card and says what to do with it. Everything a player sees on the card
 * (cost, type, art) is looked up in the synced game data here, so a balance patch can never leave a stale number
 * on the page. Pure TypeScript with no data imports: the validator, the tests and the pages all use it as it is.
 */

/** What a step is for. The page shows it as a tag, so a reader can scan the plan before reading it. */
export const FLOW_GOALS = ['setup', 'find', 'charge', 'stack', 'protect', 'buff', 'debuff', 'burst', 'repeat'] as const;
export type FlowGoal = (typeof FLOW_GOALS)[number];

export const FLOW_GOAL_LABEL: Record<FlowGoal, string> = {
  setup: 'Set up',
  find: 'Find',
  charge: 'Charge',
  stack: 'Stack',
  protect: 'Protect',
  buff: 'Buff',
  debuff: 'Debuff',
  burst: 'Burst',
  repeat: 'Repeat',
};

/** A step that plays one card of one team member. `card` is the card's exact name in the game data. */
export interface FlowCardStep {
  who: string;
  card: string;
  goal: FlowGoal;
  text: string;
}

/** A step that uses the team's Posse. */
export interface FlowPosseStep {
  posse: true;
  goal: FlowGoal;
  text: string;
}

export type FlowStep = FlowCardStep | FlowPosseStep;

export const isPosseStep = (step: FlowStep): step is FlowPosseStep => 'posse' in step;

/** The parts of an Awakener's record the flow reads. */
/** A description template from the game data. The flow only hands it to the renderer it is given. */
export type FlowDesc = object;

/** Turns a description into safe HTML. `owner` is the Awakener's slug, missing for a Posse. */
export type FlowRender = (desc: FlowDesc, owner?: string) => string;

export interface FlowKit {
  slug: string;
  name: string;
  realm: string;
  images: { card?: string; portrait?: string };
  skills: { id: string; name: string; slot: string; cost?: number | string; desc?: FlowDesc }[];
  derivedSkills?: { id: string; name: string; cost?: number | string; desc?: FlowDesc }[];
}

/** The parts of a Posse's record the flow reads. */
export interface FlowPosse {
  slug: string;
  name: string;
  realm: string;
  images: { icon?: string };
  desc?: FlowDesc;
}

export type FlowCardKind = 'strike' | 'defense' | 'skill' | 'rouse' | 'exalt' | 'generated' | 'posse' | 'unknown';

const KIND_OF_SLOT: Record<string, FlowCardKind> = {
  Strike: 'strike',
  Defense: 'defense',
  Skill1: 'skill',
  Skill2: 'skill',
  Rouse: 'rouse',
  Exalt: 'exalt',
  OverExalt: 'exalt',
};

export const FLOW_KIND_LABEL: Record<FlowCardKind, string> = {
  strike: 'Strike',
  defense: 'Defense',
  skill: 'Skill',
  rouse: 'Rouse',
  exalt: 'Exalt',
  generated: 'Generated',
  posse: 'Posse',
  unknown: 'Card',
};

/** Anchor of a card on its Awakener's page. Built from the card's id, with anything unusual flattened. */
export function cardAnchor(id: string): string {
  return `card-${id
    .toLowerCase()
    .replace(/^(skill|derived)\./, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')}`;
}

export interface FoundCard {
  id: string;
  name: string;
  kind: FlowCardKind;
  /** Printed cost, as text. Missing when the game data lists none. */
  cost?: string;
  /** Exalts are paid in Aliemus, every other card in Arithmetica. */
  costUnit: 'Arithmetica' | 'Aliemus';
  desc?: FlowDesc;
}

/** Finds a card on an Awakener by its exact name: a card of the kit first, then the cards the kit generates. */
export function findCard(kit: FlowKit, name: string): FoundCard | undefined {
  const cost = (value: number | string | undefined) => (value === undefined || value === '' ? undefined : String(value));
  const skill = kit.skills.find((item) => item.name === name);
  if (skill) {
    const kind = KIND_OF_SLOT[skill.slot] ?? 'skill';
    return { id: skill.id, name: skill.name, kind, cost: cost(skill.cost), costUnit: kind === 'exalt' ? 'Aliemus' : 'Arithmetica', desc: skill.desc };
  }
  const derived = kit.derivedSkills?.find((item) => item.name === name);
  if (derived) return { id: derived.id, name: derived.name, kind: 'generated', cost: cost(derived.cost), costUnit: 'Arithmetica', desc: derived.desc };
  return undefined;
}

/** One step, ready to draw. */
export interface FlowTile {
  goal: FlowGoal;
  goalLabel: string;
  text: string;
  /** Card or Posse name. */
  name: string;
  /** Whose card it is. Missing on a Posse step. */
  owner?: string;
  kind: FlowCardKind;
  kindLabel: string;
  cost?: string;
  costUnit?: 'Arithmetica' | 'Aliemus';
  /** Image path inside `public/`, without the base path. */
  art?: string;
  /** `tall` for an Awakener's card art, `icon` for a square Posse or portrait image. */
  artShape: 'tall' | 'icon';
  realm?: string;
  /** Site-relative link to the full card text. */
  link?: string;
  /** The card's full text as safe HTML, shown on the card when it is selected. */
  html?: string;
}

/**
 * Turns the steps of a comp into tiles. Never throws and never drops a step: a card the game data no longer
 * has (renamed upstream, say) still shows with the name we wrote, just without a cost or a type. The validator
 * reports it so a person can fix the name.
 */
export function resolveFlow(steps: readonly FlowStep[], kitOf: (slug: string) => FlowKit | undefined, posse?: FlowPosse, render?: FlowRender): FlowTile[] {
  const html = (desc: FlowDesc | undefined, owner?: string) => (desc && render ? render(desc, owner) || undefined : undefined);
  return steps.map((step): FlowTile => {
    const base = { goal: step.goal, goalLabel: FLOW_GOAL_LABEL[step.goal] ?? step.goal, text: step.text };
    if (isPosseStep(step)) {
      return {
        ...base,
        name: posse?.name ?? 'Your Posse',
        kind: 'posse',
        kindLabel: FLOW_KIND_LABEL.posse,
        art: posse?.images.icon,
        artShape: 'icon',
        realm: posse?.realm,
        link: posse ? `/posses/#${posse.slug}` : '/posses/',
        html: html(posse?.desc),
      };
    }
    const kit = kitOf(step.who);
    const card = kit ? findCard(kit, step.card) : undefined;
    const kind = card?.kind ?? 'unknown';
    return {
      ...base,
      name: card?.name ?? step.card,
      owner: kit?.name,
      kind,
      kindLabel: FLOW_KIND_LABEL[kind],
      cost: card?.cost,
      costUnit: card?.cost === undefined ? undefined : card.costUnit,
      art: kit?.images.card ?? kit?.images.portrait,
      artShape: kit?.images.card ? 'tall' : 'icon',
      realm: kit?.realm,
      link: kit ? `/awakeners/${kit.slug}/${card ? `#${cardAnchor(card.id)}` : '#skills'}` : undefined,
      html: html(card?.desc, kit?.slug),
    };
  });
}
