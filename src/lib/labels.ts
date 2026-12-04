/** Display names and small formatting helpers shared by pages and components. */
import type { Availability, AwakenerType, Mainstat, PosseRealm, WheelRealm, WheelTier } from './types.ts';

export const REALM_LABEL: Record<WheelRealm | PosseRealm, string> = {
  CHAOS: 'Chaos',
  AEQUOR: 'Aequor',
  CARO: 'Caro',
  ULTRA: 'Ultra',
  NEUTRAL: 'Neutral',
  OTHER: 'Other',
  FADED_LEGACY: 'Faded Legacy',
};

/** The upgraded realm an awakener switches the team to, when they have one. */
export const DIVINE_REALM_LABEL: Record<string, string> = {
  CHAOS: 'Primordia: Chaos',
  AEQUOR: 'Benthos: Aequor',
  CARO: 'Propagation: Caro',
  ULTRA: 'Singularity: Ultra',
};

export const REALMS = ['CHAOS', 'AEQUOR', 'CARO', 'ULTRA'] as const;

export const TYPE_LABEL: Record<AwakenerType, string> = {
  ASSAULT: 'Assault',
  CHORUS: 'Chorus',
  WARDEN: 'Warden',
};

export const TYPE_HINT: Record<AwakenerType, string> = {
  ASSAULT: 'Damage dealer',
  CHORUS: 'Support',
  WARDEN: 'Defender',
};

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  PERMANENT: 'Permanent',
  WELFARE: 'Free',
  LIMITED_FADED_LEGACY: 'Limited (Faded Legacy)',
  LIMITED_ASTRAL_REIGN: 'Limited (Astral Reign)',
  EVENT: 'Event',
  BATTLE_PASS: 'Battle pass',
};

export const MAINSTAT_LABEL: Record<Mainstat, string> = {
  ALIEMUS_REGEN: 'Aliemus Regen',
  CRIT_DMG: 'Crit DMG',
  CRIT_RATE: 'Crit Rate',
  DEATH_RESISTANCE: 'Death Resistance',
  DMG_AMP: 'DMG Amplification',
  KEYFLARE_REGEN: 'Keyflare Regen',
  REALM_MASTERY: 'Realm Mastery',
  SIGIL_YIELD: 'Sigil Yield',
};

export const WHEEL_TIER_LABEL: Record<WheelTier, string> = {
  BIS_SSR: 'Best SSR',
  ALT_SSR: 'Alternative SSR',
  BIS_SR: 'Best SR',
  GOOD: 'Also good',
};

export const SKILL_SLOT_LABEL: Record<string, string> = {
  Strike: 'Strike',
  Defense: 'Defense',
  Skill1: 'Skill 1',
  Skill2: 'Skill 2',
  Rouse: 'Rouse',
  Exalt: 'Exalt',
  OverExalt: 'Over-Exalt',
};

export const ENLIGHTEN_LABEL: Record<string, string> = {
  E1: 'Enlighten 1',
  E2: 'Enlighten 2',
  E3: 'Enlighten 3',
  OverExalt: 'Over-Exalt',
  AbsoluteAxiom: 'Absolute Axiom',
};

export const TALENT_LABEL: Record<string, string> = {
  passive: 'Passive talent',
  madness_omen: 'Madness Omen',
  soulforge_aptitude: 'Soulforge Aptitude',
  gnostic_potential: 'Gnostic Potential',
};

export function statLabel(key: string): string {
  return MAINSTAT_LABEL[key as Mainstat] ?? key.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const DATE_SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function formatDate(iso: string | undefined): string {
  if (!iso) return '';
  const time = Date.parse(iso);
  return Number.isNaN(time) ? iso : DATE.format(time);
}

export function formatDateShort(iso: string | undefined): string {
  if (!iso) return '';
  const time = Date.parse(iso);
  return Number.isNaN(time) ? iso : DATE_SHORT.format(time);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

/** 4191502 -> "4.19M" */
export function formatCompact(value: number): string {
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(value);
}
