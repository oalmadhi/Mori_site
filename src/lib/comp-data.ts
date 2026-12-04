/** Curated comps joined with what the engine says about them. Computed once per build. */
import { assignGear, type TeamGear } from '../engine/gear.ts';
import { rateTeam } from '../engine/recommend.ts';
import { MODES } from '../engine/score.ts';
import type { Context, Invest, ModeId, TeamResult } from '../engine/types.ts';
import { engineData, unitBySlug } from './engine-data';
import { comps, type Comp } from './knowledge';

export interface CompRating {
  mode: ModeId;
  result: TeamResult;
}

export interface CompView {
  comp: Comp;
  lead: string;
  slugs: string[];
  /** Engine verdict for each mode the comp lists, in the comp's order. */
  ratings: CompRating[];
  /** Verdict and gear for the comp's main mode, the first one it lists. */
  primary: { mode: ModeId; ctx: Context; result: TeamResult; gear: TeamGear };
  /** Verdict with auto-battle on, for each mode the comp is flagged for. */
  auto: CompRating[];
  /** Members that only come from limited banners. */
  limited: number;
  /** Dupe level our rating of the lead assumes in the comp's main mode. */
  leadAt?: Invest;
  group: 'endgame' | 'story' | 'starter';
  /** Builder link with this team loaded. */
  builder: string;
}

export function compContext(comp: Comp, mode: ModeId, auto: boolean): Context {
  const usual = mode === 'endgame' || mode === 'boss' ? 'astral' : 'faded';
  return { mode, auto, ruleset: comp.ruleset === 'any' ? usual : comp.ruleset, invest: 'low' };
}

function build(comp: Comp): CompView | undefined {
  const slugs = comp.members.map((member) => member.slug);
  const lead = slugs[0];
  if (!lead || slugs.length !== 4 || slugs.some((slug) => !unitBySlug.has(slug))) return undefined;
  const rate = (mode: ModeId, auto: boolean) => rateTeam(engineData, slugs, compContext(comp, mode, auto), lead);
  const ratings: CompRating[] = [];
  for (const mode of comp.modes) {
    const result = rate(mode, false);
    if (result) ratings.push({ mode, result });
  }
  const first = ratings[0];
  if (!first) return undefined;
  const ctx = compContext(comp, first.mode, false);
  const gear = assignGear(engineData, first.result, { ctx });
  if (comp.posse) {
    const posse = engineData.posses.find((item) => item.slug === comp.posse);
    if (posse && posse.id !== gear.posse?.id) {
      if (gear.posse) gear.posseAlts = [gear.posse, ...gear.posseAlts.filter((pick) => pick.id !== posse.id)].slice(0, 3);
      gear.posse = { id: posse.id, why: 'Central to how this comp plays' };
    }
  }
  const auto: CompRating[] = [];
  for (const mode of comp.auto?.modes ?? []) {
    const result = rate(mode, true);
    if (result) auto.push({ mode, result });
  }
  const leadUnit = unitBySlug.get(lead);
  const limited = slugs.filter((slug) => {
    const availability = unitBySlug.get(slug)?.availability;
    return availability !== 'PERMANENT' && availability !== 'WELFARE';
  }).length;
  const group: CompView['group'] = comp.archetype === 'starter' ? 'starter' : first.mode === 'endgame' || first.mode === 'boss' ? 'endgame' : 'story';
  const query = `a=${slugs.join(',')}${first.mode !== 'story' ? `&m=${first.mode}` : ''}&c=${lead}`;
  return {
    comp,
    lead,
    slugs,
    ratings,
    primary: { mode: first.mode, ctx, result: first.result, gear },
    auto,
    limited,
    leadAt: leadUnit?.rating?.[MODES[first.mode].column]?.carry?.at,
    group,
    builder: `/builder/?${query}`,
  };
}

export const compViews: CompView[] = comps.map(build).filter((view): view is CompView => view !== undefined);
export const compViewById = new Map(compViews.map((view) => [view.comp.id, view]));

/** Comps that include an awakener, strongest first. */
export function compsWith(slug: string): CompView[] {
  return compViews.filter((view) => view.slugs.includes(slug)).sort((a, b) => b.primary.result.fit - a.primary.result.fit);
}

export const DIFFICULTY_LABEL: Record<number, string> = { 1: 'Easy to play', 2: 'Normal', 3: 'Needs practice' };
export const GROUP_LABEL: Record<CompView['group'], string> = {
  endgame: 'D-Tide and raids',
  story: 'Story and farming',
  starter: 'Starter teams',
};
export const GROUP_HINT: Record<CompView['group'], string> = {
  endgame: 'Built for long boss fights under Astral Reign rules.',
  story: 'Fast, comfortable teams for the story, Investigation and daily stages.',
  starter: 'Only free and permanent Awakeners. Start here on a new account.',
};
