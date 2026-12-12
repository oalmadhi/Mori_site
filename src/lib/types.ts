/** Shapes of the game data written by `scripts/sync-skeydb.mjs` into `src/data/game`. */

export type Realm = 'CHAOS' | 'AEQUOR' | 'CARO' | 'ULTRA';
export type WheelRealm = Realm | 'NEUTRAL';
export type PosseRealm = Realm | 'OTHER' | 'FADED_LEGACY';
export type AwakenerType = 'ASSAULT' | 'CHORUS' | 'WARDEN';
export type AwakenerRarity = 'Genesis' | 'SSR' | 'SR';
export type WheelRarity = 'SSR' | 'SR' | 'R' | 'N';
export type Availability =
  | 'PERMANENT'
  | 'WELFARE'
  | 'LIMITED_FADED_LEGACY'
  | 'LIMITED_ASTRAL_REIGN'
  | 'EVENT'
  | 'BATTLE_PASS';
export type Mainstat =
  | 'ALIEMUS_REGEN'
  | 'CRIT_DMG'
  | 'CRIT_RATE'
  | 'DEATH_RESISTANCE'
  | 'DMG_AMP'
  | 'KEYFLARE_REGEN'
  | 'REALM_MASTERY'
  | 'SIGIL_YIELD';

export type DescArg =
  | { kind: 'fixed'; value: string; suffix?: string }
  | { kind: 'scaling'; values: string[]; suffix?: string; stat?: string }
  | { kind: 'linear'; base: string; gain: string; suffix?: string }
  | {
      kind: 'computed';
      formula: string;
      base?: string;
      baseValue?: number;
      multiplier?: number;
      perLevel?: number;
      perPoint?: number;
      post?: number;
      suffix?: string;
      bucket?: string;
    };

export interface Desc {
  template: string;
  args?: Record<string, DescArg>;
}

export interface AwakenerLite {
  id: string;
  slug: string;
  /** Name without decorative quotes, for sorting and matching. */
  name: string;
  /** Name exactly as the game writes it. */
  displayName: string;
  realm: Realm;
  rarity: AwakenerRarity;
  type: AwakenerType;
  availability: Availability;
  releaseDate?: string;
  faction?: string;
  tags: string[];
  isDivine?: boolean;
  lineupToken?: string;
  ingameId?: string;
  images: { card?: string; portrait?: string };
  signatureWheelIds?: string[];
  posseIds?: string[];
}

export type SkillSlot = 'Strike' | 'Defense' | 'Skill1' | 'Skill2' | 'Rouse' | 'Exalt' | 'OverExalt';

export interface Skill {
  id: string;
  name: string;
  slot: SkillSlot;
  family?: 'command' | 'exalt' | 'rouse';
  types?: string[];
  cost?: number | string;
  keywords?: string[];
  desc?: Desc;
}

export interface DerivedSkill {
  id: string;
  name: string;
  fromSkillId?: string;
  family?: string;
  types?: string[];
  cost?: number | string;
  keywords?: string[];
  desc?: Desc;
}

export type TalentFamily = 'passive' | 'madness_omen' | 'soulforge_aptitude' | 'gnostic_potential';

export interface Talent {
  id: string;
  name: string;
  family: TalentFamily;
  maxLevel?: number;
  desc?: Desc;
}

export type EnlightenSlot = 'E1' | 'E2' | 'E3' | 'OverExalt' | 'AbsoluteAxiom';

export interface Enlighten {
  id: string;
  name: string;
  slot: EnlightenSlot;
  desc?: Desc;
}

export interface Overlay {
  id: string;
  name: string;
  type?: string;
  color?: TextColor;
  desc?: Desc;
}

export type WheelTier = 'BIS_SSR' | 'ALT_SSR' | 'BIS_SR' | 'GOOD';

export interface Build {
  id: string;
  label: string;
  summary?: string;
  covenantIds?: string[];
  wheels?: { tier: WheelTier; wheelIds: string[] }[];
  substatPriority?: string[][];
  wheelMainstats?: string[];
}

export interface AwakenerDetail extends AwakenerLite {
  skeydbUrl: string;
  profile?: { title?: string; gender?: string; birthday?: string; voiceActor?: string };
  stats?: {
    base?: Record<string, number>;
    scaling?: Record<string, number>;
    substats?: Record<string, number>;
    substatScaling?: Record<string, number>;
    primaryScalingBase?: number;
  };
  skills: Skill[];
  derivedSkills?: DerivedSkill[];
  talents?: Talent[];
  enlightens?: Enlighten[];
  overlays?: Overlay[];
  builds?: Build[];
}

export interface Wheel {
  id: string;
  slug: string;
  name: string;
  rarity: WheelRarity;
  realm: WheelRealm;
  mainstat: Mainstat;
  availability: Availability;
  source?: string;
  tags?: string[];
  ownerAwakenerId?: string;
  lineupToken?: string;
  images: { art?: string; mini?: string };
  desc?: Desc;
  skeydbUrl: string;
}

export interface Covenant {
  id: string;
  slug: string;
  name: string;
  source?: string;
  lineupToken?: string;
  images: { icon?: string };
  setEffects: { pieces: number; desc?: Desc }[];
  skeydbUrl: string;
}

export interface Posse {
  id: string;
  slug: string;
  name: string;
  realm: PosseRealm;
  ownerAwakenerId?: string;
  source?: string;
  lineupToken?: string;
  /** Only present (as `false`) for posses that cannot be equipped. */
  equippable?: false;
  images: { icon?: string };
  desc?: Desc;
  skeydbUrl: string;
}

/** The colour family the game prints a keyword in. */
export type TextColor = 'shield' | 'damage' | 'heal' | 'aliemus' | 'affliction' | 'misc' | 'light';

export interface Keyword {
  id: string;
  name: string;
  color?: TextColor;
  type?: 'mechanic' | 'realm' | 'tag' | 'help';
  aliases?: string[];
  desc?: Desc;
}

export interface SearchTag {
  id: string;
  label: string;
  section?: string;
  aliases?: string[];
  order?: number;
}

export interface GameMeta {
  gameDataVersion: string;
  upstream: {
    name: string;
    url: string;
    buildId?: string;
    generatedAt?: string;
    commit?: string;
    commitDate?: string;
  };
  counts: Record<string, number>;
}

export interface DzoneSeason {
  id: string;
  period: number;
  name: string;
  start: string;
  end: string;
  ruleset?: string;
  realm?: Realm;
}

export interface DzoneBoss {
  name: string;
  badge: string;
  traits: string[];
  hpByThreat: ({ level: number; hp: number; hpBars: number } | null)[];
}

export interface DzoneZone {
  name: string;
  startingRelics: string[];
  enemyCount: number;
  threats: string[];
  bosses: DzoneBoss[];
}

export interface DzoneData {
  seasons: DzoneSeason[];
  details: { id: string; zones: DzoneZone[] }[];
}

export interface TimelineBanner {
  id: string;
  title: string;
  type: string;
  description?: string;
  start?: string;
  end?: string;
  featured?: { name: string; kind?: string }[];
  rateUps?: { kind?: string; title?: string; name?: string }[];
  pools?: { label: string; names: string[] }[];
}

export interface TimelineEvent {
  id: string;
  title: string;
  category: string;
  description?: string;
  start?: string;
  end?: string;
}

export interface TimelineData {
  banners: TimelineBanner[];
  events: TimelineEvent[];
  patches: { id: string; title: string; kind?: string; start?: string; end?: string; note?: string }[];
}
