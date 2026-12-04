/** Game modes: our own write-ups in `src/data/knowledge/modes.json`. */
import modesJson from '../data/knowledge/modes.json';
import type { ModeId } from '../engine/types.ts';

export type ModeGroup = 'story' | 'daily' | 'endgame' | 'events' | 'pvp';
export type Availability = 'yes' | 'some' | 'no' | 'unknown';

export interface RulesetInfo {
  id: 'faded' | 'astral';
  name: string;
  summary: string;
  appliesTo: string[];
  points: string[];
}

export interface GameMode {
  id: string;
  name: string;
  officialName?: string | null;
  group: ModeGroup;
  /** The line-up builder preset that fits this mode, when one does. */
  builder: ModeId | null;
  ruleset: 'faded' | 'astral' | 'both' | 'own';
  unlock: string | null;
  cadence: string | null;
  cost: string | null;
  summary: string;
  facts: { label: string; value: string }[];
  howItWorks: string[];
  teamAdvice: string[];
  auto: { battle: Availability; sweep: Availability; note: string };
  tips: string[];
  /** Things we could not confirm. Shown to readers. */
  unverified?: string[];
  sources: string[];
}

const data = modesJson as unknown as { updated: string; rulesets: RulesetInfo[]; modes: GameMode[] };

export const modesUpdated = data.updated;
export const rulesets = data.rulesets;
export const gameModes = data.modes;
export const gameModeById = new Map(gameModes.map((mode) => [mode.id, mode]));

export const MODE_GROUPS: { id: ModeGroup; label: string; hint: string }[] = [
  { id: 'story', label: 'Story', hint: 'Where every account starts.' },
  { id: 'daily', label: 'Daily farming', hint: 'Where your stamina goes.' },
  { id: 'endgame', label: 'Endgame', hint: 'Repeating challenges with seasons and rankings.' },
  { id: 'events', label: 'Events and raids', hint: 'Limited-time content.' },
  { id: 'pvp', label: 'Player versus player', hint: 'A side mode with its own rules.' },
];

export const RULESET_SHORT: Record<GameMode['ruleset'], string> = {
  faded: 'Faded Legacy rules',
  astral: 'Astral Reign rules',
  both: 'Both rulesets',
  own: 'Its own rules',
};

export const AVAILABILITY_WORD: Record<Availability, string> = { yes: 'Yes', some: 'Some stages', no: 'No', unknown: 'Not confirmed' };
export const AVAILABILITY_TONE: Record<Availability, string> = { yes: 'text-good', some: 'text-warn', no: 'text-bad', unknown: 'text-faint' };
