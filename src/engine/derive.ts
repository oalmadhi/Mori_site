/**
 * Rule-based reading of game text.
 *
 * Used for gear (wheels, covenants, posses), where texts are short and regular, and as a stop-gap profile for
 * awakeners that were synced before anyone reviewed them. Results from here are always labelled as automatic.
 */
import type { Mechanic, Role, Strengths } from './types.ts';

interface Rule {
  id: Mechanic;
  re: RegExp;
  /** Strength from the match. Defaults to 2. */
  strength?: (match: RegExpExecArray) => number;
  /** Skip the match when the sentence only talks about the wielder. */
  teamOnly?: boolean;
}

const num = (value: string | undefined) => Number((value ?? '').replace(/,/g, ''));
const byCount = (index: number, strong: number, solid: number) => (match: RegExpExecArray) => {
  const n = num(match[index]);
  if (!Number.isFinite(n) || n === 0) return 2;
  return n >= strong ? 3 : n >= solid ? 2 : 1;
};

const RULES: Rule[] = [
  { id: 'vulnerable', re: /(?:inflict|apply|applies|inflicts)[^.]*?\bVulnerable\b/i },
  { id: 'vulnerable', re: /\bWeakness and Vulnerable\b/i },
  { id: 'weakness', re: /(?:inflict|apply|applies|inflicts)[^.]*?\bWeakness\b/i },
  { id: 'weakness', re: /\bWeakness and Vulnerable\b/i },
  { id: 'keyflare', re: /gains? ([\d,]+) Keyflare/i, strength: byCount(1, 500, 100) },
  { id: 'keyflare', re: /gains? Keyflare equal/i },
  { id: 'keyflare', re: /Keyflare Regen(?: and[^.]*?)? \+\d/i, strength: () => 1 },
  { id: 'aliemus', re: /(?:all|other|chosen|lowest)[^.]*?(\d+) Aliemus/i, strength: byCount(1, 30, 10) },
  { id: 'aliemus', re: /all Awakeners (?:gain|obtain) (\d+) Aliemus/i, strength: byCount(1, 30, 8) },
  { id: 'arithmetica', re: /gains? (\d+) Arithmetica/i, strength: byCount(1, 3, 2) },
  { id: 'arithmetica', re: /Arithmetica Cost(?: is| by)? (?:reduced|to 0)|reduce (?:its|their) Arithmetica Cost/i, strength: () => 1 },
  { id: 'draw', re: /draw (\d+)/i, strength: byCount(1, 3, 2) },
  { id: 'draw', re: /Search your Draw Pile|Discover \d/i },
  { id: 'draw', re: /Hand Limit \+\d/i, strength: () => 1 },
  { id: 'card-copy', re: /(?:Basic|temporary) Cop(?:y|ies)|create 1 of their|return it to hand|Return 1 Command Card/i, strength: () => 1 },
  { id: 'str', re: /gains?[^.]*?\bSTR\b(?!▼)/i },
  { id: 'str', re: /as STR\b/i, strength: () => 1 },
  { id: 'str-down', re: /STR▼|Steal[^.]*?STR|lose Temporary STR/i },
  { id: 'crit', re: /all Awakeners gain[^.]*?Crit\./i },
  { id: 'crit', re: /^(?:Gain|Temporary)[^.]*?Crit\. (?:Rate|DMG)/i, teamOnly: true },
  { id: 'dmg-amp', re: /(?:Gain|gain)[^.]*?DMG Amplification/, teamOnly: true },
  { id: 'shield', re: /gains?[^.]*?\bShield\b(?! Generation)|Shield equal to/i },
  { id: 'shield', re: /Shield Generation \+/i, strength: () => 1 },
  { id: 'heal', re: /recover[^.]*?\bHP\b|Restore[^.]*?HP/i },
  { id: 'heal', re: /HP Recovery \+/i, strength: () => 1 },
  { id: 'death-resistance', re: /Death Resistance \+\d|trigger Death Resistance/i, strength: () => 1 },
  { id: 'max-hp', re: /increase Max HP|Max HP by \d|\d+% Max HP and/i, strength: () => 1 },
  { id: 'poison', re: /inflict[^.]*?Poison/i },
  { id: 'poison-trigger', re: /trigger[^.]*?Poison/i },
  { id: 'counter', re: /gains?[^.]*?\bCounter\b/i },
  { id: 'corrosion', re: /Corrosion/ },
  { id: 'bleed', re: /Bleed/ },
  { id: 'tentacle', re: /Tentacle(?: DMG| Gathering)?/, strength: () => 1 },
  { id: 'embryo', re: /Embryo Fusion \+|Embryo Fusion by/i, strength: () => 1 },
  { id: 'stun', re: /\bStun\b|Spellbound|\bFreeze\b/i },
  { id: 'discard', re: /\bDiscard your hand|discard that card/i, strength: () => 1 },
  { id: 'posse', re: /(?:unleash|trigger|releas|us)\w* (?:a |each |the )?Posse|Posse is Unleashed/i, strength: () => 1 },
];

const WIELDER_ONLY = /^(?:[^.]*?\b(?:the wielder(?:'s)?|their own)\b)/i;

/** Team-facing effects named in a piece of gear text. */
export function tagText(text: string): Strengths {
  const out: Strengths = {};
  const sentences = text
    .split(/(?<=[.!?])\s+|\s\/\s|\n/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  for (const sentence of sentences) {
    for (const rule of RULES) {
      const match = rule.re.exec(sentence);
      if (!match) continue;
      if (rule.teamOnly && WIELDER_ONLY.test(sentence)) continue;
      // "the wielder gains 9 Aliemus" feeds one unit, not the team.
      if (rule.id === 'aliemus' && /the wielder gains/i.test(sentence) && !/all Awakeners/i.test(sentence)) continue;
      const strength = Math.max(1, Math.min(3, rule.strength ? rule.strength(match) : 2));
      out[rule.id] = Math.max(out[rule.id] ?? 0, strength);
    }
  }
  return out;
}

export interface DerivedProfile {
  roles: Role[];
  dmg: { source: 'command' | 'exalt' | 'mixed' | 'passive' | 'none'; profile: string[] };
  provides: Strengths;
  wants: Strengths;
}

/**
 * A rough profile for an awakener nobody has reviewed yet, from kit text and class.
 * `texts` are the rendered skill and talent descriptions.
 */
export function deriveProfile(type: 'ASSAULT' | 'CHORUS' | 'WARDEN', texts: string[]): DerivedProfile {
  const counts: Strengths = {};
  for (const text of texts) {
    for (const [id, strength] of Object.entries(tagText(text)) as [Mechanic, number][]) {
      counts[id] = (counts[id] ?? 0) + (strength >= 2 ? 1 : 0.5);
    }
  }
  const provides: Strengths = {};
  const ranked = (Object.entries(counts) as [Mechanic, number][]).sort((a, b) => b[1] - a[1]).slice(0, 6);
  for (const [id, count] of ranked) provides[id] = count >= 3 ? 3 : count >= 1.5 ? 2 : 1;

  const all = texts.join(' ');
  if (type === 'ASSAULT') {
    const profile: string[] = [];
    if (/\bStrike\b/.test(all)) profile.push('strike');
    if (/\d+ times|\bhits\b/i.test(all)) profile.push('multihit');
    if (/all enemies/i.test(all)) profile.push('aoe');
    else profile.push('single-target');
    if (/Crit\./.test(all)) profile.push('crit');
    const wants: Strengths = { vulnerable: 2, aliemus: 1 };
    if (profile.includes('multihit')) wants.str = 2;
    return { roles: ['carry'], dmg: { source: 'command', profile }, provides, wants };
  }
  const roles: Role[] = type === 'WARDEN' ? ['sustain', 'support'] : ['support'];
  return { roles, dmg: { source: 'none', profile: [] }, provides, wants: {} };
}
