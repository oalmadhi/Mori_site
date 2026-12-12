/**
 * Line-up builder. Pick one to four awakeners and the engine fills the rest: best partners, wheels, covenants,
 * posse and a Keyflare plan for the mode you play. Everything runs in the browser on the same engine the site
 * uses at build time.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Context, EngineUnit, ModeId, PartnerResult, Realm, Ruleset, TeamResult } from '../../engine/types.ts';
import { MODES, MODE_LIST, fitLabel } from '../../engine/score.ts';
import { defaultLead, findTeams, planTeams } from '../../engine/recommend.ts';
import { SPARE_TIERS, SPARE_TIER_LABEL, planTeam, spareCards, type SpareCard, type TeamPlan } from '../../engine/play.ts';
import { assignGear, type TeamGear } from '../../engine/gear.ts';
import { TIER_VALUE } from '../../engine/mechanics.ts';
import { seasonAt, type SeasonNow } from '../../lib/season.ts';
import Picker from './Picker.tsx';
import PlayFlow from './PlayFlow.tsx';
import Planner from './Planner.tsx';
import { GearPanel, TeamCard } from './TeamView.tsx';
import {
  AVAILABILITY_SHORT,
  Ico,
  Portrait,
  REALM_LABEL,
  Section,
  Segmented,
  Select,
  Switch,
  img,
  isFree,
  link,
  makeLib,
  tileTier,
  useComputed,
  type BuilderPayload,
  type Lib,
} from './ui.tsx';

type PoolMode = 'all' | 'free' | 'mine';
type Tab = 'team' | 'plan';

interface State {
  team: string[];
  lead: string;
  mode: ModeId;
  auto: boolean;
  rules: 'default' | Ruleset;
  invest: 'low' | 'high';
  pool: PoolMode;
  ring: boolean;
  tab: Tab;
  /** Realms the recommendations are limited to. Empty means all four. */
  realms: Realm[];
}

interface Swap {
  out: string;
  into: string;
  team: TeamResult;
}

interface Result {
  problem?: string;
  best?: TeamResult;
  gear?: TeamGear;
  /** How to play the team, once all four members are chosen. */
  plan?: TeamPlan;
  spare?: SpareCard[];
  others: TeamResult[];
  partners: PartnerResult[];
  free?: TeamResult;
  swaps: Swap[];
  evaluated: number;
  ms: number;
}

const ROSTER_KEY = 'mori:roster:v1';
const MODE_IDS = MODE_LIST.map((mode) => mode.id);
const REALM_IDS: Realm[] = ['CHAOS', 'AEQUOR', 'CARO', 'ULTRA'];
const defaultRules = (mode: ModeId): Ruleset => (mode === 'endgame' || mode === 'boss' ? 'astral' : 'faded');

function readUrl(lib: Lib): State {
  const query = new URLSearchParams(window.location.search);
  const team = [...new Set((query.get('a') ?? '').split(',').filter((slug) => lib.unit.has(slug)))].slice(0, 4);
  const mode = MODE_IDS.includes(query.get('m') as ModeId) ? (query.get('m') as ModeId) : 'story';
  const rules = query.get('r') === 'faded' || query.get('r') === 'astral' ? (query.get('r') as Ruleset) : 'default';
  const pool = query.get('p') === 'free' || query.get('p') === 'mine' ? (query.get('p') as PoolMode) : 'all';
  const lead = query.get('c') ?? '';
  const realms = [...new Set((query.get('f') ?? '').split(',').filter((id): id is Realm => REALM_IDS.includes(id as Realm)))].slice(0, 2);
  return {
    team,
    lead: team.includes(lead) ? lead : 'auto',
    mode,
    auto: query.get('auto') === '1',
    rules,
    invest: query.get('i') === 'high' ? 'high' : 'low',
    pool,
    ring: query.get('ring') !== '0',
    tab: query.get('tab') === 'plan' ? 'plan' : 'team',
    realms,
  };
}

function writeUrl(state: State) {
  const query = new URLSearchParams();
  if (state.team.length) query.set('a', state.team.join(','));
  if (state.mode !== 'story') query.set('m', state.mode);
  if (state.auto) query.set('auto', '1');
  if (state.rules !== 'default') query.set('r', state.rules);
  if (state.invest === 'high') query.set('i', 'high');
  if (state.pool !== 'all') query.set('p', state.pool);
  if (state.lead !== 'auto' && state.team.includes(state.lead)) query.set('c', state.lead);
  if (!state.ring) query.set('ring', '0');
  if (state.tab === 'plan') query.set('tab', 'plan');
  if (state.realms.length) query.set('f', state.realms.join(','));
  const text = query.toString().replace(/%2C/g, ',');
  window.history.replaceState(null, '', `${window.location.pathname}${text ? `?${text}` : ''}`);
}

function loadRoster(lib: Lib): Set<string> {
  try {
    const raw = window.localStorage.getItem(ROSTER_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(list) ? list.filter((slug): slug is string => typeof slug === 'string' && lib.unit.has(slug)) : []);
  } catch {
    return new Set();
  }
}

function names(lib: Lib, slugs: string[]): string {
  const list = slugs.map((slug) => lib.unit.get(slug)?.name ?? slug);
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

export default function Builder({ base }: { base: string }) {
  const [payload, setPayload] = useState<BuilderPayload | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch(`${base.replace(/\/+$/, '')}/data/builder.json`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((json: BuilderPayload) => !cancelled && setPayload(json))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [base]);
  const lib = useMemo(() => (payload ? makeLib(base, payload.engine) : null), [base, payload]);

  if (failed) {
    return (
      <p className="callout" data-tone="warn">
        The builder data did not load. Check your connection and reload the page.
      </p>
    );
  }
  if (!lib || !payload) {
    return (
      <div className="card p-4" aria-busy="true">
        <p className="text-sm text-muted">Loading the builder…</p>
      </div>
    );
  }
  return <Loaded lib={lib} payload={payload} />;
}

function Loaded({ lib, payload }: { lib: Lib; payload: BuilderPayload }) {
  const [state, setState] = useState<State>(() => readUrl(lib));
  const [roster, setRoster] = useState<Set<string>>(() => loadRoster(lib));
  const [picking, setPicking] = useState(false);
  const [editingRoster, setEditingRoster] = useState(false);
  const [morePartners, setMorePartners] = useState(false);
  const [copied, setCopied] = useState(false);
  const season: SeasonNow | undefined = useMemo(() => seasonAt(payload.seasons), [payload]);

  useEffect(() => writeUrl(state), [state]);
  const patch = useCallback((change: Partial<State>) => setState((current) => ({ ...current, ...change })), []);
  const saveRoster = useCallback((next: Set<string>) => {
    setRoster(next);
    try {
      window.localStorage.setItem(ROSTER_KEY, JSON.stringify([...next]));
    } catch {
      // Private browsing can block storage. The roster then lasts for this visit only.
    }
  }, []);

  const { team, mode } = state;
  const ring: Realm | undefined = mode === 'endgame' && state.ring ? season?.realm : undefined;
  const ctx: Context = { mode, auto: state.auto, ruleset: state.rules === 'default' ? defaultRules(mode) : state.rules, invest: state.invest, ring };
  const realms = state.realms;
  const poolSlugs = useMemo(() => {
    const base = state.pool === 'free' ? lib.free : state.pool === 'mine' ? [...roster] : undefined;
    if (!base && realms.length === 0) return undefined;
    // Awakeners you picked yourself always stay, whatever the filters say.
    const allowed = (base ?? lib.data.units.map((unit) => unit.slug)).filter((slug) => realms.length === 0 || realms.includes(lib.unit.get(slug)?.realm as Realm));
    return [...new Set([...allowed, ...team])];
  }, [state.pool, lib, roster, team, realms]);
  const realmLabel = realms.map((id) => REALM_LABEL[id]).join(' and ');
  const poolLabel =
    (state.pool === 'free' ? 'free and permanent Awakeners' : state.pool === 'mine' ? `your roster (${roster.size})` : realms.length ? 'Awakeners' : 'every Awakener') +
    (realms.length ? ` of ${realmLabel}` : '');
  const toggleRealm = (id: Realm) => patch({ realms: realms.includes(id) ? realms.filter((item) => item !== id) : [...realms, id].slice(-2) });

  const key = JSON.stringify([team, state.lead, ctx, poolSlugs]);
  const { value: result, pending } = useComputed<Result | null>(() => {
    if (team.length === 0) return null;
    const started = performance.now();
    const lead = state.lead !== 'auto' && team.includes(state.lead) ? state.lead : defaultLead(lib.data, team, ctx);
    const search = findTeams(lib.data, { locked: team, ctx, carry: lead, pool: poolSlugs, limit: 5 });
    if (search.problem) return { problem: search.problem, others: [], partners: [], swaps: [], evaluated: 0, ms: 0 };
    const best = search.teams[0];
    if (!best) {
      return { problem: 'No full team can be built from this roster. Add more Awakeners to it, or switch the roster option to everyone.', others: [], partners: [], swaps: [], evaluated: 0, ms: 0 };
    }
    const gear = assignGear(lib.data, best, { ctx });
    const planInput = { carry: best.carry, members: best.members, units: lib.unit, play: payload.play, posse: gear.posse ? lib.posse.get(gear.posse.id) : undefined };
    const plan = team.length === 4 ? planTeam(planInput) : undefined;
    const spare = plan ? spareCards(planInput, plan) : undefined;
    let free: TeamResult | undefined;
    const usesLimited = best.members.some((slug) => !team.includes(slug) && !isFree(lib.unit.get(slug) as EngineUnit));
    if (state.pool === 'all' && usesLimited) {
      free = findTeams(lib.data, { locked: team, ctx, carry: lead, pool: [...new Set([...[...lib.free].filter((slug) => realms.length === 0 || realms.includes(lib.unit.get(slug)?.realm as Realm)), ...team])], limit: 1 }).teams[0];
    }
    const swaps: Swap[] = [];
    if (team.length === 4) {
      for (const out of team) {
        const rest = team.filter((slug) => slug !== out);
        const restLead = lead && lead !== out ? lead : defaultLead(lib.data, rest, ctx);
        const alt = findTeams(lib.data, { locked: rest, ctx, carry: restLead, pool: poolSlugs, limit: 1 }).teams[0];
        const into = alt?.members.find((slug) => !rest.includes(slug));
        if (alt && into && into !== out && alt.fit >= best.fit + 2) swaps.push({ out, into, team: alt });
      }
      swaps.sort((a, b) => b.team.score - a.team.score);
    }
    return { best, gear, plan, spare, others: search.teams.slice(1), partners: search.partners, free, swaps, evaluated: search.evaluated, ms: performance.now() - started };
  }, key);

  const blocked = (unit: EngineUnit): string | undefined => {
    if (team.includes(unit.slug)) return 'Already on the team';
    for (const group of lib.data.rules.exclusive) {
      if (group.includes(unit.slug) && team.some((slug) => group.includes(slug))) return 'The same character is already on the team';
    }
    const realms = new Set(team.map((slug) => lib.unit.get(slug)?.realm));
    realms.add(unit.realm);
    if (realms.size > 2) return 'A team can hold at most two realms';
    return undefined;
  };
  const add = (slug: string) => {
    const unit = lib.unit.get(slug);
    if (!unit || team.length >= 4 || blocked(unit)) return;
    patch({ team: [...team, slug] });
  };
  const remove = (slug: string) => patch({ team: team.filter((item) => item !== slug), lead: state.lead === slug ? 'auto' : state.lead });
  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('Copy this link', window.location.href);
    }
  };

  const quickPicks = useMemo(() => {
    const column = MODES[mode].column;
    return lib.data.units
      .filter((unit) => realms.length === 0 || realms.includes(unit.realm))
      .filter((unit) => unit.rating?.[column]?.carry && (unit.roles.includes('carry') || unit.roles.includes('subdps')))
      .sort((a, b) => TIER_VALUE[b.rating?.[column]?.carry?.tier ?? 'D'] - TIER_VALUE[a.rating?.[column]?.carry?.tier ?? 'D'] || (isFree(b) ? 1 : 0) - (isFree(a) ? 1 : 0))
      .slice(0, 12);
  }, [lib, mode, realms]);
  const realmSupports = useMemo(() => {
    if (realms.length === 0) return [];
    const column = MODES[mode].column;
    return lib.data.units
      .filter((unit) => realms.includes(unit.realm) && unit.rating?.[column]?.support)
      .sort((a, b) => TIER_VALUE[b.rating?.[column]?.support?.tier ?? 'D'] - TIER_VALUE[a.rating?.[column]?.support?.tier ?? 'D'] || (isFree(b) ? 1 : 0) - (isFree(a) ? 1 : 0))
      .slice(0, 12);
  }, [lib, mode, realms]);

  // With a Realm chosen and nobody picked yet: the strongest teams those Realms can field, sharing no Awakener.
  const realmKey = JSON.stringify([team.length === 0 && state.tab === 'team' ? realms : [], ctx, state.pool, state.pool === 'mine' ? [...roster] : 0]);
  const { value: realmTeams } = useComputed<TeamResult[]>(() => {
    if (team.length > 0 || realms.length === 0 || state.tab !== 'team') return [];
    return planTeams(lib.data, { pool: poolSlugs, teams: 3, ctx });
  }, realmKey);

  const best = result?.best;
  const shownPartners = (result?.partners ?? []).slice(0, morePartners ? 30 : 10);
  const leadOptions = [{ value: 'auto', label: 'Recommended' }, ...team.map((slug) => ({ value: slug, label: lib.unit.get(slug)?.name ?? slug }))];

  return (
    <div className="grid gap-4">
      <div role="tablist" aria-label="Builder" className="flex gap-1 rounded-xl border border-line bg-panel p-1">
        {(
          [
            { id: 'team', label: 'Team builder' },
            { id: 'plan', label: 'D-Tide planner' },
          ] as { id: Tab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={state.tab === tab.id}
            onClick={() => patch({ tab: tab.id })}
            className={`flex-1 rounded-lg px-3 py-2 text-[0.88rem] font-bold transition-colors ${state.tab === tab.id ? 'bg-panel-3 text-accent-strong' : 'text-muted hover:text-text'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <section className="card grid gap-3.5 p-3.5 sm:p-4" aria-label="Options">
        {state.tab === 'team' && (
          <div>
            <p className="eyebrow mb-2">Your team</p>
            <ul className="grid grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((index) => {
                const slug = team[index];
                const unit = slug ? lib.unit.get(slug) : undefined;
                if (unit && slug) {
                  return (
                    <li key={slug} className="relative flex flex-col items-center gap-1 rounded-xl border border-line bg-panel-2 p-2 text-center">
                      <Portrait lib={lib} unit={unit} size={64} lead={best?.carry === slug} tier={tileTier(unit, mode)} />
                      <span className="w-full truncate text-[0.78rem] font-semibold leading-tight">{unit.name}</span>
                      <button type="button" className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-muted hover:text-text" onClick={() => remove(slug)} aria-label={`Remove ${unit.name}`}>
                        <Ico name="close" size={13} />
                      </button>
                    </li>
                  );
                }
                return (
                  <li key={`empty-${index}`}>
                    <button
                      type="button"
                      onClick={() => setPicking(true)}
                      className="flex h-full min-h-[6.4rem] w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line-strong text-[0.78rem] font-semibold text-muted transition-colors hover:border-accent hover:text-text"
                    >
                      <Ico name="plus" size={20} />
                      {index === 0 ? 'Pick an Awakener' : 'Add'}
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[0.78rem] text-faint">Pick one and the builder fills the other three. Pick more to lock them in.</p>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-x-3 gap-y-2.5">
          {state.tab === 'team' && (
            <div className="grid gap-1 text-[0.7rem] font-semibold uppercase tracking-wide text-faint">
              Mode
              <Segmented label="Mode" value={mode} onChange={(value) => patch({ mode: value })} options={MODE_LIST.map((item) => ({ value: item.id, label: item.short, title: item.blurb }))} />
            </div>
          )}
          <Switch checked={state.auto} onChange={(value) => patch({ auto: value })} label="Auto-battle" hint="Favour teams that still work when the game plays the cards for you" />
          {mode === 'endgame' || state.tab === 'plan' ? (
            season?.realm ? (
              <Switch
                checked={state.ring}
                onChange={(value) => patch({ ring: value })}
                label={`${REALM_LABEL[season.realm]} Ring season`}
                hint={`Season ${season.period}${season.inferred ? ' (worked out from the rotation)' : ''}: ${REALM_LABEL[season.realm]} Awakeners get their Dimensional Image relic`}
              />
            ) : null
          ) : null}
        </div>

        <div className="grid gap-1 text-[0.7rem] font-semibold uppercase tracking-wide text-faint">
          Realms to recommend from
          <div className="flex flex-wrap items-center gap-1.5 normal-case tracking-normal" role="group" aria-label="Realms to recommend from">
            {REALM_IDS.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={realms.includes(id)}
                onClick={() => toggleRealm(id)}
                data-realm={id}
                className={`rounded-lg border px-2.5 py-1.5 text-[0.8rem] font-semibold transition-colors ${realms.includes(id) ? 'border-[var(--realm)] bg-panel-3 text-text' : 'border-line bg-panel-2 text-muted hover:text-text'}`}
              >
                <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[var(--realm)]" />
                {REALM_LABEL[id]}
              </button>
            ))}
            <span className="text-[0.74rem] font-normal text-faint">
              {realms.length === 0 ? 'All four. Pick one or two to see only their Awakeners.' : `Only ${realmLabel}. A team can hold two Realms at most.`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Select<PoolMode>
            label="Roster"
            value={state.pool}
            onChange={(value) => {
              patch({ pool: value });
              if (value === 'mine' && roster.size === 0) setEditingRoster(true);
            }}
            options={[
              { value: 'all', label: 'Every Awakener' },
              { value: 'free', label: 'Free and permanent only' },
              { value: 'mine', label: `My roster (${roster.size})` },
            ]}
            title="Who the builder may recommend"
          />
          <Select<'low' | 'high'>
            label="Account"
            value={state.invest}
            onChange={(value) => patch({ invest: value })}
            options={[
              { value: 'low', label: 'Few or no dupes' },
              { value: 'high', label: 'Dupes and Over-Exalt' },
            ]}
            title="On a fresh account, ratings that need dupes count for less and effects that unlock with dupes are left out"
          />
          {state.tab === 'team' && (
            <Select<'default' | Ruleset>
              label="Stage rules"
              value={state.rules}
              onChange={(value) => patch({ rules: value })}
              options={[
                // The ruleset name comes first, so a narrow phone select cuts off the note and not the name.
                { value: 'default', label: `${defaultRules(mode) === 'astral' ? 'Astral Reign' : 'Faded Legacy'} (usual for this mode)` },
                { value: 'faded', label: 'Faded Legacy' },
                { value: 'astral', label: 'Astral Reign' },
              ]}
              title="Astral Reign stages add Keyflare Rouse and change some caps"
            />
          )}
          {state.tab === 'team' && team.length > 0 && (
            <Select<string> label="Main damage" value={state.lead} onChange={(value) => patch({ lead: value })} options={leadOptions} title="Who the team is built to feed" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-sm" onClick={() => setEditingRoster(true)}>
            <Ico name="user" size={14} />
            Edit my roster
          </button>
          {state.tab === 'team' && team.length > 0 && (
            <>
              <button type="button" className="btn btn-sm" onClick={share}>
                <Ico name={copied ? 'check' : 'link'} size={14} />
                {copied ? 'Link copied' : 'Copy link to this team'}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => patch({ team: [], lead: 'auto' })}>
                <Ico name="reset" size={14} />
                Start over
              </button>
            </>
          )}
          <span className="ml-auto text-[0.72rem] text-faint">
            {roster.size > 0 ? `${roster.size} Awakeners saved in this browser` : 'Your roster is saved in this browser only'}
          </span>
        </div>
      </section>

      {state.tab === 'plan' && <Planner lib={lib} pool={poolSlugs} invest={state.invest} auto={state.auto} ring={state.ring ? season?.realm : undefined} poolLabel={poolLabel} />}

      {state.tab === 'team' && team.length === 0 && (
        <Section
          title={realms.length ? `Best ${realmLabel} damage dealers` : 'Who do you want to build around?'}
          hint={`${realms.length ? 'Top rated' : 'Popular'} damage dealers for ${MODES[mode].short}. Pick one to build around, or pick anyone with the button above.`}
        >
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-12">
            {quickPicks.map((unit) => (
              <li key={unit.slug}>
                <button type="button" onClick={() => add(unit.slug)} className="group flex w-full flex-col items-center gap-1 rounded-lg border border-line bg-panel-2 p-1.5 hover:border-line-strong hover:bg-panel-3" title={unit.name}>
                  <Portrait lib={lib} unit={unit} size={56} tier={tileTier(unit, mode)} />
                  <span className="w-full truncate text-[0.7rem] font-semibold leading-tight">{unit.name}</span>
                </button>
              </li>
            ))}
          </ul>
          {quickPicks.length === 0 && <p className="text-[0.84rem] text-muted">No rated damage dealer in {realmLabel} for this mode.</p>}
          {realmSupports.length > 0 && (
            <>
              <h3 className="mb-2 mt-4 text-[0.92rem] font-bold">Best {realmLabel} supports</h3>
              <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-12">
                {realmSupports.map((unit) => (
                  <li key={unit.slug}>
                    <button type="button" onClick={() => add(unit.slug)} className="group flex w-full flex-col items-center gap-1 rounded-lg border border-line bg-panel-2 p-1.5 hover:border-line-strong hover:bg-panel-3" title={unit.name}>
                      <Portrait lib={lib} unit={unit} size={56} tier={unit.rating?.[MODES[mode].column]?.support?.tier} />
                      <span className="w-full truncate text-[0.7rem] font-semibold leading-tight">{unit.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="mt-3 text-[0.82rem] text-muted">
            In a hurry? Copy a ready-made team from the{' '}
            <a className="link" href={link(lib, '/comps/')}>
              meta comps
            </a>
            .
          </p>
        </Section>
      )}

      {state.tab === 'team' && team.length === 0 && realms.length > 0 && (realmTeams?.length ?? 0) > 0 && (
        <Section title={`Best ${realmLabel} teams`} hint={`The strongest teams from ${poolLabel} for ${MODES[mode].short}. No Awakener is used twice.`}>
          <ul className="grid gap-2.5 lg:grid-cols-2">
            {(realmTeams ?? []).map((item) => (
              <li key={item.members.join('-')}>
                <TeamCard
                  lib={lib}
                  team={item}
                  ctx={ctx}
                  compact
                  actions={
                    <button type="button" className="btn btn-sm" onClick={() => patch({ team: [...item.members], lead: item.carry })}>
                      Use this team
                    </button>
                  }
                />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {state.tab === 'team' && team.length > 0 && (
        <div className={`grid gap-4 transition-opacity ${pending ? 'opacity-60' : ''}`} aria-busy={pending} aria-live="polite">
          {!result && <p className="card p-4 text-sm text-muted">Scoring teams…</p>}
          {result?.problem && (
            <p className="callout" data-tone="warn">
              {result.problem}
            </p>
          )}
          {best && result && (
            <>
              <Section
                title={team.length === 4 ? 'Your team' : `Best team for ${names(lib, team)}`}
                hint={`${MODES[mode].label} · ${ctx.ruleset === 'astral' ? 'Astral Reign' : 'Faded Legacy'} rules · ${state.auto ? 'auto-battle' : 'manual play'} · from ${poolLabel}`}
                action={
                  team.length < 4 ? (
                    <button type="button" className="btn btn-sm" onClick={() => patch({ team: [...best.members], lead: best.carry })}>
                      Lock this team
                    </button>
                  ) : undefined
                }
              >
                <TeamCard lib={lib} team={best} ctx={ctx} locked={team} onRemove={remove} />
              </Section>

              {result.swaps.length > 0 && (
                <Section title="Swap ideas" hint="One change that would make this team stronger.">
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {result.swaps.slice(0, 4).map((swap) => {
                      const out = lib.unit.get(swap.out);
                      const into = lib.unit.get(swap.into);
                      if (!out || !into) return null;
                      return (
                        <li key={`${swap.out}-${swap.into}`} className="flex items-center gap-2.5 rounded-lg border border-line bg-panel-2 p-2">
                          <Portrait lib={lib} unit={out} size={40} className="opacity-60" />
                          <Ico name="swap" className="text-faint" />
                          <Portrait lib={lib} unit={into} size={40} />
                          <p className="min-w-0 flex-1 text-[0.8rem] leading-snug">
                            <span className="font-semibold">{into.name}</span> for {out.name}
                            <span className="block text-[0.72rem] text-good">
                              Team strength {best.fit} to {swap.team.fit}
                            </span>
                          </p>
                          <button type="button" className="btn btn-sm" onClick={() => patch({ team: team.map((slug) => (slug === swap.out ? swap.into : slug)), lead: state.lead === swap.out ? 'auto' : state.lead })}>
                            Swap
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </Section>
              )}

              {result.plan && result.plan.tiles.length > 0 && (
                <Section title="How to play it" hint="The plan as cards, in the order you play them. Below it, what to play when those cards are not in hand. Select a card to read its text on the card. Coloured words have their own explanation.">
                  <PlayFlow lib={lib} tiles={result.plan.tiles} />
                  {result.spare && result.spare.length > 0 && (
                    <div className="mt-5 border-t border-line pt-4">
                      <h3 className="text-[0.98rem] font-bold">When a plan card is not in your hand</h3>
                      <p className="mt-1 text-[0.86rem] text-muted">
                        Work down this list and play the first card you hold and can pay for. It covers every other card of these four Awakeners. Go back to the plan as soon as its
                        cards show up.
                      </p>
                      {SPARE_TIERS.map((tier, at) => {
                        const cards = (result.spare ?? []).filter((card) => card.tier === tier);
                        if (cards.length === 0) return null;
                        return (
                          <div key={tier} className="mt-4" data-spare={tier}>
                            <p className="eyebrow">
                              {at + 1}. {SPARE_TIER_LABEL[tier]}
                            </p>
                            <ul className="mt-2 grid gap-1.5 lg:grid-cols-2">
                              {cards.map((card) => {
                                const unit = card.slug ? lib.unit.get(card.slug) : undefined;
                                return (
                                  <li key={card.link ?? card.name} className="flex min-w-0 gap-2.5 rounded-lg border border-line bg-panel-2 p-2.5">
                                    {unit && <img src={img(lib, unit.img)} alt="" width={36} height={36} loading="lazy" decoding="async" className="h-9 w-9 shrink-0 rounded-md object-cover" />}
                                    <div className="min-w-0">
                                      <p className="text-[0.86rem] leading-tight">
                                        <strong className="text-text">{card.name}</strong>{' '}
                                        <span className="text-[0.76rem] text-faint">
                                          {card.owner} · {card.kindLabel}
                                          {card.cost !== undefined ? ` · ${card.cost} ${card.costUnit}` : ''}
                                        </span>
                                      </p>
                                      <p className="mt-1 text-[0.82rem] text-muted">{card.text}</p>
                                      {card.html && (
                                        <details className="spare-text">
                                          <summary>Card text</summary>
                                          {/* Built at build time by renderHtml, which escapes all game text. */}
                                          <div className="desc" dangerouslySetInnerHTML={{ __html: card.html }} />
                                        </details>
                                      )}
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <p className="mt-4 border-t border-line pt-3 text-[0.78rem] text-faint">
                    Worked out from the card text of these four Awakeners{result.plan.curated > 0 ? ', with steps from our meta comp for this damage dealer where they fit' : ''}. It is a starting
                    plan, not a tested rotation. The number on a card is its cost. Cards show their Awakener's card art.{' '}
                    <a className="link" href={link(lib, '/about/#builder')}>
                      How it is made
                    </a>
                  </p>
                </Section>
              )}

              {result.gear && (
                <Section title="Gear for this team" hint="Two wheels and a Covenant set each, one Posse for the team. No wheel is used twice, and Team Unique sets go to one wielder.">
                  <GearPanel lib={lib} team={best} gear={result.gear} />
                </Section>
              )}

              {team.length < 4 && shownPartners.length > 0 && (
                <Section title={`Best partners for ${names(lib, team)}`} hint="Ranked by the strongest teams each partner makes possible. Add one to lock it in and see the rest adapt.">
                  <ol className="grid gap-1.5 lg:grid-cols-2">
                    {shownPartners.map((partner, index) => {
                      const unit = lib.unit.get(partner.slug);
                      if (!unit) return null;
                      return (
                        <li key={partner.slug} className="flex items-center gap-2.5 rounded-lg border border-line bg-panel-2 p-2">
                          <span className="w-4 flex-none text-center text-[0.72rem] font-bold tabular-nums text-faint">{index + 1}</span>
                          <Portrait lib={lib} unit={unit} size={44} tier={tileTier(unit, mode)} />
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5">
                              <a className="truncate text-[0.84rem] font-semibold hover:text-accent-strong" href={link(lib, `/awakeners/${unit.slug}/`)}>
                                {unit.name}
                              </a>
                              <span className={`flex-none text-[0.62rem] font-bold uppercase tracking-wide ${isFree(unit) ? 'text-good' : 'text-faint'}`}>{AVAILABILITY_SHORT[unit.availability]}</span>
                              {best.members.includes(unit.slug) && <span className="flex-none text-[0.62rem] font-bold uppercase tracking-wide text-accent-strong">Best team</span>}
                            </p>
                            <p className="truncate text-[0.74rem] text-muted" title={partner.reasons.join('. ')}>
                              {partner.reasons.slice(0, 2).join(' · ') || 'Solid all-round pick'}
                            </p>
                          </div>
                          <span className="flex-none text-right text-[0.72rem] leading-tight text-faint" title={`Best team with ${unit.name}: ${fitLabel(partner.fit)}`}>
                            <span className="block text-[0.9rem] font-bold tabular-nums text-text">{partner.fit}</span>
                            strength
                          </span>
                          <button type="button" className="btn btn-sm flex-none" onClick={() => add(unit.slug)} aria-label={`Add ${unit.name}`}>
                            <Ico name="plus" size={14} />
                            Add
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                  {(result.partners.length > 10 || morePartners) && (
                    <button type="button" className="btn btn-sm mt-3" onClick={() => setMorePartners(!morePartners)}>
                      {morePartners ? 'Show fewer' : `Show more (${Math.min(30, result.partners.length)})`}
                    </button>
                  )}
                </Section>
              )}

              {result.free && (
                <Section title="With free and permanent Awakeners only" hint="The best version of this team that needs no limited Awakeners beyond the ones you picked.">
                  <TeamCard
                    lib={lib}
                    team={result.free}
                    ctx={ctx}
                    compact
                    actions={
                      <button type="button" className="btn btn-sm" onClick={() => patch({ team: [...(result.free as TeamResult).members], lead: (result.free as TeamResult).carry })}>
                        Use this team
                      </button>
                    }
                  />
                </Section>
              )}

              {result.others.length > 0 && (
                <Section title="Other strong teams" hint="Different enough from the best team to be real alternatives.">
                  <ul className="grid gap-2.5 lg:grid-cols-2">
                    {result.others.map((other) => (
                      <li key={other.members.join('-')}>
                        <TeamCard
                          lib={lib}
                          team={other}
                          ctx={ctx}
                          compact
                          actions={
                            <button type="button" className="btn btn-sm" onClick={() => patch({ team: [...other.members], lead: other.carry })}>
                              Use
                            </button>
                          }
                        />
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              <p className="text-[0.72rem] text-faint">
                {result.evaluated.toLocaleString('en')} legal teams scored in {Math.max(1, Math.round(result.ms))} ms. Recommendations come from kit data, community builds and our blended ratings.{' '}
                <a className="link" href={link(lib, '/about/#builder')}>
                  Method and sources
                </a>
              </p>
            </>
          )}
        </div>
      )}

      {picking && (
        <Picker
          lib={lib}
          title="Add an Awakener"
          mode={mode}
          roster={roster}
          onClose={() => setPicking(false)}
          blocked={blocked}
          onPick={(slug) => {
            add(slug);
            setPicking(false);
          }}
        />
      )}
      {editingRoster && (
        <Picker
          lib={lib}
          title="My roster"
          mode={mode}
          onClose={() => setEditingRoster(false)}
          selected={roster}
          onToggle={(slug) => {
            const next = new Set(roster);
            if (next.has(slug)) next.delete(slug);
            else next.add(slug);
            saveRoster(next);
          }}
          onSetAll={(slugs) => saveRoster(new Set(slugs))}
        />
      )}
    </div>
  );
}
