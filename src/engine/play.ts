/**
 * "How to play it" for any team, worked out from the cards.
 *
 * The meta comps carry a hand-written card flow. The line-up builder can field any four Awakeners, so it needs the
 * same picture without a person in the loop. This module reads each card's text for a small set of effects that are
 * worded regularly in the game data, picks one job per Awakener, and puts the cards in play order.
 *
 * Rules it keeps to:
 * - A caption only names an effect the card's own text states outright. Effects behind a condition (Devour, Leap,
 *   Quasar and so on) are ignored, because the plan cannot promise the condition.
 * - Where a meta comp has a hand-written step for the same damage dealer, that step is used as it is.
 * - Pure TypeScript with no data imports. The build makes the kits, the browser makes the plan.
 */
import { renderText } from '../lib/describe.ts';
import { FLOW_GOAL_LABEL, FLOW_KIND_LABEL, cardAnchor, type FlowCardKind, type FlowGoal, type FlowTile } from '../lib/flow.ts';
import type { AwakenerDetail } from '../lib/types.ts';
import type { EnginePosse, EngineUnit, Mechanic } from './types.ts';

/** Effects a card can be read for. */
export const PLAY_EFFECTS = [
  'vulnerable',
  'weakness',
  'str-down',
  'str',
  'crit',
  'dmg-amp',
  'aliemus',
  'arithmetica',
  'draw',
  'keyflare',
  'shield',
  'heal',
  'poison',
  'counter',
  'tentacle',
] as const;
export type PlayEffect = (typeof PLAY_EFFECTS)[number];

/** What a card does, said as the end of "It ...". */
const EFFECT_PHRASE: Record<PlayEffect, string> = {
  vulnerable: 'applies Vulnerable',
  weakness: 'applies Weakness',
  'str-down': 'lowers enemy STR',
  str: 'gives STR',
  crit: 'raises Crit for the team',
  'dmg-amp': 'adds DMG Amplification',
  aliemus: 'gives Aliemus to teammates',
  arithmetica: 'gives Arithmetica',
  draw: 'draws cards',
  keyflare: 'gives Keyflare',
  shield: 'gives a Shield',
  heal: 'heals',
  poison: 'adds Poison',
  counter: 'adds Counter',
  tentacle: 'strengthens Tentacles',
};

export interface PlayCard {
  id: string;
  name: string;
  kind: FlowCardKind;
  cost?: string;
  effects: PlayEffect[];
  /** Rough size of the card's own damage: percent times hits. 0 when the text states none. */
  dmg: number;
  hits?: number;
  aoe?: boolean;
  /** The Aliemus goes to one teammate the player chooses. */
  chooses?: boolean;
  /** Full card text as safe HTML. Added at build time for the builder. */
  html?: string;
}

export interface PlayKit {
  /** Card art path inside `public/`. */
  art?: string;
  cards: PlayCard[];
}

/** A hand-written step from a meta comp, kept with what it depends on. */
export interface CuratedStep {
  who: string;
  card: string;
  goal: FlowGoal;
  text: string;
  /** Other Awakeners the caption names. The step is only used when they are all on the team. */
  needs: string[];
  /** Set when the caption talks about the Posse: the step then needs this Posse. */
  posse?: string;
}

export interface PlayData {
  kits: Record<string, PlayKit>;
  /** Hand-written steps by damage dealer slug, in play order. */
  curated: Record<string, CuratedStep[]>;
  /** Posse text as safe HTML, by Posse id. */
  posses?: Record<string, string>;
}

const KIND_OF_SLOT: Record<string, FlowCardKind> = { Strike: 'strike', Defense: 'defense', Skill1: 'skill', Skill2: 'skill', Rouse: 'rouse', Exalt: 'exalt' };

const WORD_NUMBER: Record<string, number> = { once: 1, twice: 2, thrice: 3 };

/** The part of a card's text that always happens: no bracketed clauses, no "Keyword: ..." conditions. */
export function plainEffectText(text: string, kind: FlowCardKind): string {
  let body = text.replace(/\[[^\]]*\]/g, ' ');
  if (kind === 'rouse') {
    // "X gains 50 Aliemus. Rouse: <the lasting effect>". Only the lasting effect matters for a plan.
    const at = body.indexOf('Rouse:');
    if (at >= 0) body = body.slice(at + 'Rouse:'.length);
  }
  const sentences = body
    .split(/(?<=[.!?;])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const kept: string[] = [];
  for (const sentence of sentences) {
    // A colon opens a branch: "Leap: ...", "Manic Persona: ...", "based on Tentacle Stance: Surging Tides: ...".
    // What follows only happens in a state the plan cannot promise, so reading stops there.
    const colon = sentence.indexOf(':');
    if (colon >= 0) {
      const head = sentence.slice(0, colon);
      if (!/^[A-Z][A-Za-z' -]{1,28}$/.test(head)) kept.push(`${head}.`);
      break;
    }
    kept.push(sentence);
  }
  return kept.join(' ');
}

const SELF_OR_CONDITION = /\b(?:if|when|whenever|while|for each|for every)\b|\bdispel|\b(?:self|your own)\b/i;
/** A sentence that only happens in some situation. On a Rouse these are the normal triggers, so they count there. */
const CONDITIONAL_START = /^(?:If|Otherwise|When|Whenever|After|Until|Before|Each time|For each|For every|Upon)\b/;

/** True when the sentence puts the named debuff on enemies, and does not just mention it. */
function appliesDebuff(sentence: string, word: 'Vulnerable' | 'Weakness'): boolean {
  const at = sentence.search(new RegExp(`\\b${word}\\b`));
  if (at < 0) return false;
  const before = sentence.slice(0, at);
  // Judge the clause the word sits in: "dispel your own Weakness, inflicting 1 stack of Vulnerable" applies Vulnerable.
  if (SELF_OR_CONDITION.test(before.split(',').pop() ?? '')) return false;
  // "If the target is Vulnerable", "has Weakness".
  if (/\b(?:is|are|has|have|with)\s*$/i.test(before)) return false;
  return /\b(?:apply|applies|inflict|inflicts|inflicting)\b/i.test(before) || new RegExp(`\\b${word}\\b all enemies`, 'i').test(sentence) || /Weakness and Vulnerable/.test(sentence);
}

/** Reads one card. `text` is the rendered description. */
export function readCard(text: string, kind: FlowCardKind): Pick<PlayCard, 'effects' | 'dmg' | 'hits' | 'aoe' | 'chooses'> {
  const body = plainEffectText(text.replace(/\s+/g, ' '), kind);
  const found = new Set<PlayEffect>();
  let chooses = false;
  for (const sentence of body.split(/(?<=[.!?;])\s+/)) {
    if (kind !== 'rouse' && CONDITIONAL_START.test(sentence)) continue;
    if (appliesDebuff(sentence, 'Vulnerable')) found.add('vulnerable');
    if (appliesDebuff(sentence, 'Weakness')) found.add('weakness');
    if (/STR▼|\bSteal(?:s|ing)?\b[^.]*\bSTR\b|remove all enemies' STR/i.test(sentence) && !/\bdispel\b|your own/i.test(sentence)) found.add('str-down');
    if (/\b(?:gain|gains|obtain|obtains)\b[^.]*?\d[^.]*?\bSTR\b(?!▼| bonus)/i.test(sentence) && !/\bStrike\b[^.]*STR bonus/i.test(sentence)) found.add('str');
    if (/\b(?:all Awakeners|other allies'?)\b[^.]*Crit\./i.test(sentence)) found.add('crit');
    if (/Temporary DMG Amplification/i.test(sentence)) found.add('dmg-amp');
    if (/\b(?:other Awakeners?|all Awakeners)\b[^.]*?\b(?:gain|obtain)s?\b[^.]*?\d+ Aliemus|\bGrant (?:all )?other Awakeners \d+ Aliemus|\bChoose 1 other Awakeners? to grant [^.]*\d+ Aliemus/i.test(sentence)) {
      found.add('aliemus');
      if (/\bChoose 1 other Awakener/i.test(sentence)) chooses = true;
    }
    if (/\b(?:gain|obtain)s? \d+ Arithmetica\b/i.test(sentence)) found.add('arithmetica');
    if (/\bdraw \d+ cards?\b|add them to your hand/i.test(sentence)) found.add('draw');
    if (/\b(?:gain|obtain)s?\b[^.]*\bKeyflare\b/i.test(sentence) && !/Keyflare Regen \+/.test(sentence)) found.add('keyflare');
    if (/\bgains? [^.]*?% (?:DEF|CON|ATK) Shield\b|\bShield equal to\b/i.test(sentence)) found.add('shield');
    if (/\b(?:restore|recover|heal)s?\b[^.]*?\bHP\b/i.test(sentence) && !/\bLose\b/.test(sentence)) found.add('heal');
    if (/\b(?:inflict|inflicts|apply|applies)\b[^.]*\bPoison\b|amount of Poison|Poison equal to/i.test(sentence)) found.add('poison');
    if (/\bgains? [^.]*\bCounter\b|\bCounter \+\d/i.test(sentence)) found.add('counter');
    if (/Tentacle DMG \+\d|\bgains? \d+ (?:Temporary )?Tentacles?\b|Generate \d+ Temporary Tentacle/i.test(sentence)) found.add('tentacle');
  }

  let dmg = 0;
  let hits: number | undefined;
  const hit = /\bdeal(?:s|ing)? (?:\d+ instances of )?([\d.,]+)% (?:ATK|DEF|CON)(?: [A-Za-z]+){0,4}? DMG\b([^.]*)/i.exec(body);
  const fixed = /Fixed DMG/i.test(hit?.[0] ?? '');
  if (hit && !fixed) {
    const percent = Number((hit[1] ?? '').replace(/,/g, ''));
    const rest = `${hit[0]} ${hit[2] ?? ''}`;
    const times = /(\d+) times|\b(once|twice|thrice)\b|(\d+) instances/i.exec(rest);
    const count = times ? Number(times[1] ?? times[3] ?? WORD_NUMBER[(times[2] ?? '').toLowerCase()] ?? 1) : 1;
    if (Number.isFinite(percent) && percent > 0) {
      dmg = percent * Math.max(1, count);
      if (count > 1 && !/X\+\d/.test(rest)) hits = count;
    }
  }
  const aoe = dmg > 0 && /\bto all enemies\b|\bDMG to, and [^.]* all enemies/i.test(hit?.[0] ?? '') ? true : undefined;
  return { effects: PLAY_EFFECTS.filter((effect) => found.has(effect)), dmg, hits, aoe, chooses: chooses || undefined };
}

/** The cards of one Awakener that a plan can use: Strike, Defense, both skills, Rouse and Exalt. */
export function buildPlayKit(detail: Pick<AwakenerDetail, 'skills' | 'images'>): PlayKit {
  const cards: PlayCard[] = [];
  for (const skill of detail.skills) {
    const kind = KIND_OF_SLOT[skill.slot];
    if (!kind) continue;
    const cost = skill.cost === undefined || skill.cost === '' ? undefined : String(skill.cost);
    cards.push({ id: skill.id, name: skill.name, kind, cost, ...readCard(renderText(skill.desc), kind) });
  }
  return { art: detail.images.card, cards };
}

// ---------------------------------------------------------------------------------------------------------------
// The plan

interface Job {
  goal: FlowGoal;
  /** Effects that earned the goal, most important first. */
  effects: PlayEffect[];
  value: number;
  /** One more useful effect of another kind, named in the caption. */
  also?: PlayEffect;
}

const GOAL_OF: Record<PlayEffect, FlowGoal> = {
  vulnerable: 'debuff',
  weakness: 'debuff',
  'str-down': 'debuff',
  str: 'buff',
  crit: 'buff',
  'dmg-amp': 'buff',
  aliemus: 'charge',
  arithmetica: 'charge',
  keyflare: 'charge',
  draw: 'find',
  shield: 'protect',
  heal: 'protect',
  poison: 'stack',
  counter: 'stack',
  tentacle: 'buff',
};

const BASE_VALUE: Record<PlayEffect, number> = {
  vulnerable: 5,
  weakness: 2.5,
  'str-down': 1.5,
  str: 3.5,
  crit: 3,
  'dmg-amp': 3.5,
  aliemus: 3,
  arithmetica: 3,
  keyflare: 1.5,
  draw: 2.5,
  shield: 2,
  heal: 2,
  poison: 0,
  counter: 0,
  tentacle: 0,
};

/** Effects that only help a damage dealer who uses them. */
const NEEDS_WANT: Partial<Record<PlayEffect, Mechanic>> = { poison: 'poison', counter: 'counter', tentacle: 'tentacle' };

function effectValue(effect: PlayEffect, carry: EngineUnit): number {
  const gate = NEEDS_WANT[effect];
  const want = carry.wants[(gate ?? effect) as Mechanic] ?? 0;
  if (gate) return want > 0 ? 2.5 + want : 0;
  let value = BASE_VALUE[effect] + want * 0.6;
  if (effect === 'aliemus' && (carry.dmg.source === 'exalt' || carry.dmg.source === 'mixed')) value += 1.5;
  return value;
}

/** What a support card is best used for on this team. */
function jobOf(card: PlayCard, carry: EngineUnit): Job | undefined {
  const scored = card.effects.map((effect) => ({ effect, value: effectValue(effect, carry) })).filter((item) => item.value > 0);
  if (scored.length === 0) return undefined;
  scored.sort((a, b) => b.value - a.value);
  const top = scored[0] as { effect: PlayEffect; value: number };
  const goal = GOAL_OF[top.effect];
  const same = scored.filter((item) => GOAL_OF[item.effect] === goal);
  // Extra effects of the same kind add a little. A Rouse lasts all battle, so it counts for more.
  // A plain Strike or Defense is a last resort: every Awakener has one.
  const weight = card.kind === 'rouse' ? 1.15 : card.kind === 'strike' || card.kind === 'defense' ? 0.35 : 1;
  const value = (top.value + same.slice(1).reduce((sum, item) => sum + item.value * 0.3, 0)) * weight;
  const also = scored.find((item) => GOAL_OF[item.effect] !== goal)?.effect;
  return { goal, effects: same.map((item) => item.effect), value, also };
}

/** "gives STR and gives a Shield" reads better as "gives STR and a Shield". */
function joinPhrases(phrases: string[]): string {
  const [first = '', second] = phrases;
  if (!second) return first;
  const verb = first.split(' ')[0] as string;
  return `${first} and ${second.startsWith(`${verb} `) ? second.slice(verb.length + 1) : second}`;
}

function listPhrases(effects: PlayEffect[]): string {
  if (effects.includes('vulnerable') && effects.includes('weakness')) return 'applies Vulnerable and Weakness';
  return joinPhrases(effects.slice(0, 2).map((effect) => EFFECT_PHRASE[effect]));
}

const TIMING: Record<FlowGoal, string> = {
  setup: 'early',
  find: 'early in the turn',
  charge: 'early in the turn',
  stack: 'every turn you can',
  protect: 'when the team needs cover',
  buff: 'before your big hit',
  debuff: 'before your big hit',
  burst: 'last',
  repeat: 'again next turn',
};

function supportCaption(card: PlayCard, job: Job, owner: string, carryName: string): string {
  const what = job.also && job.effects.length < 2 ? joinPhrases([listPhrases(job.effects), EFFECT_PHRASE[job.also]]) : listPhrases(job.effects);
  if (card.kind === 'rouse') return `Rouse ${owner} early. The Rouse ${what}.`;
  const target = card.chooses && job.effects[0] === 'aliemus' ? ` Choose ${carryName}.` : '';
  if (card.kind === 'exalt') return `Exalt with ${owner} ${TIMING[job.goal]}. It ${what}.${target}`;
  return `Play it ${TIMING[job.goal]}. It ${what}.${target}`;
}

function burstCaption(card: PlayCard, owner: string): string {
  const facts = card.dmg > 0 ? (card.aoe ? ' It hits all enemies.' : card.hits ? ` It hits ${card.hits} times.` : '') : '';
  if (card.kind === 'exalt') return `Finish with ${owner}'s Exalt once the buffs and debuffs are up.${facts}`;
  return `Finish with it once the buffs and debuffs are up.${facts}`;
}

export interface PlanInput {
  carry: string;
  /** All four members, the damage dealer included. */
  members: string[];
  units: Map<string, EngineUnit>;
  play: PlayData;
  posse?: EnginePosse;
}

export interface TeamPlan {
  tiles: FlowTile[];
  /** How many steps came from a hand-written meta comp. */
  curated: number;
}

const ORDER: FlowGoal[] = ['setup', 'find', 'charge', 'protect', 'stack', 'debuff', 'buff', 'burst', 'repeat'];

interface Step {
  goal: FlowGoal;
  who: string;
  card: PlayCard;
  text: string;
  /** Lower sorts first among steps with the same goal. */
  rank: number;
}

/** The plan for one full team. Returns no tiles when the damage dealer's cards are not known. */
export function planTeam(input: PlanInput): TeamPlan {
  const { carry, members, units, play, posse } = input;
  const lead = units.get(carry);
  const leadKit = play.kits[carry];
  if (!lead || !leadKit || leadKit.cards.length === 0) return { tiles: [], curated: 0 };
  const onTeam = new Set(members);
  const cardOf = (slug: string, name: string) => play.kits[slug]?.cards.find((card) => card.name === name);

  // 1. The damage dealer: hand-written steps when a meta comp has them, else Rouse first and the biggest hit last.
  const written = (play.curated[carry] ?? []).filter(
    (step) => onTeam.has(step.who) && step.needs.every((slug) => onTeam.has(slug)) && (!step.posse || step.posse === posse?.id),
  );
  const steps: Step[] = [];
  let curated = 0;
  const writtenLead = written.filter((step) => step.who === carry && cardOf(carry, step.card));
  const hasEnds = writtenLead.some((step) => step.goal === 'burst');
  if (hasEnds) {
    // Keep the opener, the finisher and one step between them.
    const burst = writtenLead.filter((step) => step.goal === 'burst').slice(-1);
    const before = writtenLead.filter((step) => step.goal !== 'burst' && step.goal !== 'repeat').slice(0, 2);
    for (const [index, step] of [...before, ...burst].entries()) {
      steps.push({ goal: step.goal, who: carry, card: cardOf(carry, step.card) as PlayCard, text: step.text, rank: index });
      curated += 1;
    }
  } else {
    const rouse = leadKit.cards.find((card) => card.kind === 'rouse');
    if (rouse) steps.push({ goal: 'setup', who: carry, card: rouse, text: `Rouse ${lead.name} first. The boost lasts for the whole battle.`, rank: 0 });
    const hitters = leadKit.cards.filter((card) => card.kind === 'skill' || card.kind === 'exalt');
    const weight = (card: PlayCard) => card.dmg * (card.aoe ? 1.3 : 1) * ((lead.dmg.source === 'exalt') === (card.kind === 'exalt') ? 2 : 1);
    const best = [...hitters].sort((a, b) => weight(b) - weight(a))[0];
    const finisher = best && best.dmg > 0 ? best : (leadKit.cards.find((card) => card.kind === 'exalt') ?? best);
    if (finisher) steps.push({ goal: 'burst', who: carry, card: finisher, text: burstCaption(finisher, lead.name), rank: 9 });
  }

  // 2. One card per teammate. Try every combination and keep the one that covers the most different jobs.
  const mates = members.filter((slug) => slug !== carry && units.has(slug) && play.kits[slug]);
  interface Option {
    slug: string;
    card: PlayCard;
    job: Job;
    /** A hand-written caption. */
    text?: string;
  }
  const options: Option[][] = mates.map((slug) => {
    const fromComp = written.find((step) => step.who === slug && cardOf(slug, step.card));
    if (fromComp) return [{ slug, card: cardOf(slug, fromComp.card) as PlayCard, job: { goal: fromComp.goal, effects: [], value: 9 }, text: fromComp.text }];
    const list: Option[] = [];
    for (const card of (play.kits[slug] as PlayKit).cards) {
      const job = jobOf(card, lead);
      if (job) list.push({ slug, card, job });
    }
    return list.sort((a, b) => b.job.value - a.job.value).slice(0, 4);
  });
  let bestPick: Option[] = [];
  let bestScore = -1;
  const walk = (index: number, picked: Option[]) => {
    if (index === options.length) {
      const goals = new Set(picked.map((item) => item.job.goal));
      const effects = new Set(picked.flatMap((item) => item.job.effects));
      const score = picked.reduce((sum, item) => sum + item.job.value, 0) + goals.size * 1.5 + effects.size * 0.5 + (effects.has('vulnerable') ? 2 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestPick = picked;
      }
      return;
    }
    const list = options[index] as Option[];
    if (list.length === 0) walk(index + 1, picked);
    for (const item of list) walk(index + 1, [...picked, item]);
  };
  walk(0, []);
  for (const item of bestPick) {
    const owner = units.get(item.slug) as EngineUnit;
    if (item.text) curated += 1;
    steps.push({
      goal: item.job.goal,
      who: item.slug,
      card: item.card,
      text: item.text ?? supportCaption(item.card, item.job, owner.name, lead.name),
      rank: item.card.kind === 'rouse' ? 1 : 2,
    });
  }
  // A teammate whose cards show nothing the plan can name still belongs in the picture.
  for (const slug of mates) {
    if (steps.some((step) => step.who === slug)) continue;
    const rouse = (play.kits[slug] as PlayKit).cards.find((card) => card.kind === 'rouse');
    const owner = units.get(slug) as EngineUnit;
    if (rouse) steps.push({ goal: 'setup', who: slug, card: rouse, text: `Rouse ${owner.name} when you have Arithmetica to spare. The boost lasts for the whole battle.`, rank: 3 });
  }

  steps.sort((a, b) => ORDER.indexOf(a.goal) - ORDER.indexOf(b.goal) || a.rank - b.rank);
  const tiles: FlowTile[] = steps.map((step) => {
    const owner = units.get(step.who) as EngineUnit;
    const kit = play.kits[step.who] as PlayKit;
    return {
      goal: step.goal,
      goalLabel: FLOW_GOAL_LABEL[step.goal],
      text: step.text,
      name: step.card.name,
      owner: owner.name,
      kind: step.card.kind,
      kindLabel: FLOW_KIND_LABEL[step.card.kind],
      cost: step.card.cost,
      costUnit: step.card.cost === undefined ? undefined : step.card.kind === 'exalt' ? 'Aliemus' : 'Arithmetica',
      art: kit.art ?? owner.img,
      artShape: kit.art ? 'tall' : 'icon',
      realm: owner.realm,
      link: `/awakeners/${owner.slug}/#${cardAnchor(step.card.id)}`,
      html: step.card.html,
    };
  });

  // 3. The Posse, right before the finisher, when there is room for it.
  if (posse && tiles.length < 6) {
    const mine = posse.owner && onTeam.has(posse.owner) ? units.get(posse.owner)?.name : undefined;
    const tile: FlowTile = {
      goal: 'buff',
      goalLabel: FLOW_GOAL_LABEL.buff,
      text: mine ? `Use it when you have the Keyflare, before your big hit. It has an extra effect for ${mine}.` : 'Use it when you have the Keyflare, before your big hit.',
      name: posse.name,
      kind: 'posse',
      kindLabel: FLOW_KIND_LABEL.posse,
      art: posse.img,
      artShape: 'icon',
      realm: posse.realm,
      link: `/posses/#${posse.slug}`,
      html: play.posses?.[posse.id],
    };
    const at = tiles.findIndex((item) => item.goal === 'burst');
    tiles.splice(at < 0 ? tiles.length : at, 0, tile);
  }
  return { tiles: tiles.length >= 3 ? tiles : [], curated };
}

/** How soon to play a card that is not part of the main plan. */
export const SPARE_TIERS = ['next', 'good', 'filler', 'read'] as const;
export type SpareTier = (typeof SPARE_TIERS)[number];

export const SPARE_TIER_LABEL: Record<SpareTier, string> = {
  next: 'Play these next',
  good: 'Good when you can afford them',
  filler: 'Filler for spare Arithmetica',
  read: 'Depends on the fight',
};

export interface SpareCard {
  tier: SpareTier;
  /** Missing on the one row that stands for every plain Strike and Defense. */
  slug?: string;
  owner: string;
  name: string;
  kindLabel: string;
  cost?: string;
  costUnit?: 'Arithmetica' | 'Aliemus';
  text: string;
  /** Site-relative link to the full card text. */
  link?: string;
  /** Full card text as safe HTML. */
  html?: string;
}

/**
 * Every card of the four Awakeners that the main plan does not show, in the order to reach for them when the
 * plan cards are not in hand. Like the plan, it only says what a card's text states outright.
 */
export function spareCards(input: PlanInput, plan: TeamPlan): SpareCard[] {
  const { carry, members, units, play } = input;
  const lead = units.get(carry);
  if (!lead || plan.tiles.length === 0) return [];
  const shown = new Set(plan.tiles.map((tile) => tile.link));
  const list: (SpareCard & { value: number })[] = [];
  let basics = 0;
  for (const slug of members) {
    const owner = units.get(slug);
    const kit = play.kits[slug];
    if (!owner || !kit) continue;
    for (const card of kit.cards) {
      const link = `/awakeners/${owner.slug}/#${cardAnchor(card.id)}`;
      if (shown.has(link)) continue;
      // Plain Strike and Defense cards are the same for everyone. One row at the end covers them.
      if (card.kind === 'strike' || card.kind === 'defense') {
        basics += 1;
        continue;
      }
      const job = jobOf(card, lead);
      const facts = card.aoe ? ' It hits all enemies.' : card.hits ? ` It hits ${card.hits} times.` : '';
      let tier: SpareTier;
      let text: string;
      let value = job?.value ?? 0;
      if (card.kind === 'rouse') {
        tier = 'next';
        value += 6;
        const what = job ? ` The Rouse ${listPhrases(job.effects)}.` : '';
        text = `Rouse ${owner.name} once, when you can spare the Arithmetica. The boost lasts for the whole battle.${what}`;
      } else if (job) {
        tier = job.value >= 4.5 ? 'next' : 'good';
        text = supportCaption(card, job, owner.name, lead.name);
        if (card.dmg > 0) text += ' It also deals damage.';
      } else if (card.dmg > 0) {
        const mine = slug === carry;
        tier = mine ? 'good' : 'filler';
        value = (mine ? 3 : 0) + card.dmg / 200;
        if (card.kind === 'exalt') text = mine ? `Exalt for damage when the finisher is not ready.${facts}` : `Exalt with ${owner.name} for extra damage when the Aliemus is full.${facts}`;
        else text = mine ? `Play it for damage while you wait for the finisher.${facts}` : `Extra damage. Play it with Arithmetica you cannot use better.${facts}`;
      } else {
        tier = 'read';
        text = card.kind === 'exalt' ? `Its effect is special to ${owner.name}. Read the card, then Exalt when it helps.` : `Its effect is special to ${owner.name}. Read the card before you spend on it.`;
      }
      list.push({
        tier,
        slug: owner.slug,
        owner: owner.name,
        name: card.name,
        kindLabel: FLOW_KIND_LABEL[card.kind],
        cost: card.cost,
        costUnit: card.cost === undefined ? undefined : card.kind === 'exalt' ? 'Aliemus' : 'Arithmetica',
        text,
        link,
        html: card.html,
        value,
      });
    }
  }
  if (basics > 0) {
    list.push({
      tier: 'filler',
      owner: 'All four Awakeners',
      name: 'Strike and Defense',
      kindLabel: 'Basic cards',
      cost: '1',
      costUnit: 'Arithmetica',
      text: 'Play these last. Strike deals a little damage and Defense gives a small Shield. Each one usually gives its owner 10 Aliemus, so pick the Awakener whose Exalt you want next.',
      value: -1,
    });
  }
  return list
    .sort((a, b) => SPARE_TIERS.indexOf(a.tier) - SPARE_TIERS.indexOf(b.tier) || b.value - a.value)
    .map(({ value: _value, ...card }) => card);
}
