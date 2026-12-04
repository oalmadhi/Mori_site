/** D-Tide planner: several teams that share no awakener, wheel or posse. */
import { useState } from 'react';
import type { Context, Realm } from '../../engine/types.ts';
import { assignPlanGear, type TeamGear } from '../../engine/gear.ts';
import { planTeams } from '../../engine/recommend.ts';
import type { TeamResult } from '../../engine/types.ts';
import Picker from './Picker.tsx';
import { GearPanel, TeamCard } from './TeamView.tsx';
import { Ico, Portrait, REALM_LABEL, Section, Segmented, useComputed, type Lib } from './ui.tsx';

interface Plan {
  teams: TeamResult[];
  gear: TeamGear[];
}

export default function Planner({
  lib,
  pool,
  invest,
  auto,
  ring,
  poolLabel,
}: {
  lib: Lib;
  pool: string[] | undefined;
  invest: Context['invest'];
  auto: boolean;
  ring: Realm | undefined;
  poolLabel: string;
}) {
  const [count, setCount] = useState<'3' | '4' | '5'>('5');
  const [leads, setLeads] = useState<(string | undefined)[]>([]);
  const [picking, setPicking] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(0);
  const total = Number(count);
  const ctx: Context = { mode: 'endgame', auto, ruleset: 'astral', invest, ring };
  const chosen = leads.slice(0, total);
  const key = JSON.stringify([total, chosen, pool, invest, auto, ring]);

  const { value: plan, pending } = useComputed<Plan>(() => {
    const carries = chosen.filter((slug): slug is string => !!slug);
    const teams = planTeams(lib.data, { pool, teams: total, ctx, carries });
    return { teams, gear: assignPlanGear(lib.data, teams, ctx) };
  }, key);

  const setLead = (index: number, slug: string | undefined) => {
    const next = [...leads];
    while (next.length < total) next.push(undefined);
    next[index] = slug;
    setLeads(next);
  };
  const taken = new Set(chosen.filter(Boolean) as string[]);

  return (
    <div className="grid gap-4">
      <Section
        title="Plan your D-Tide teams"
        hint="D-Tide has five Zones. Each Zone needs its own team, and an Awakener, a Posse or a same-named wheel can only be used once. The planner builds the strongest team first, then the next best from who is left."
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1 text-[0.7rem] font-semibold uppercase tracking-wide text-faint">
            Teams
            <Segmented
              label="Number of teams"
              value={count}
              onChange={setCount}
              options={[
                { value: '3', label: '3' },
                { value: '4', label: '4' },
                { value: '5', label: '5' },
              ]}
            />
          </div>
          <p className="text-[0.8rem] text-muted">
            Using <span className="font-semibold text-text">{poolLabel}</span>
            {ring ? (
              <>
                {' '}
                with the <span className="font-semibold text-text">{REALM_LABEL[ring]} Ring</span> season bonus
              </>
            ) : null}
            . Change these in the options above.
          </p>
        </div>
        <p className="eyebrow mt-4">Damage dealers (optional)</p>
        <p className="mt-0.5 text-[0.78rem] text-faint">Leave a slot on Auto and the planner picks the best one left.</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {Array.from({ length: total }, (_, index) => {
            const slug = chosen[index];
            const unit = slug ? lib.unit.get(slug) : undefined;
            return (
              <li key={index}>
                {unit ? (
                  <span className="flex items-center gap-2 rounded-lg border border-line bg-panel-2 py-1 pl-1 pr-1.5">
                    <Portrait lib={lib} unit={unit} size={36} />
                    <span className="text-[0.8rem] font-semibold">{unit.name}</span>
                    <button type="button" className="rounded p-0.5 text-faint hover:bg-panel-3 hover:text-text" onClick={() => setLead(index, undefined)} aria-label={`Clear team ${index + 1} lead`}>
                      <Ico name="close" size={14} />
                    </button>
                  </span>
                ) : (
                  <button type="button" className="flex h-[46px] items-center gap-1.5 rounded-lg border border-dashed border-line-strong px-3 text-[0.8rem] font-semibold text-muted hover:border-accent hover:text-text" onClick={() => setPicking(index)}>
                    <Ico name="plus" size={14} />
                    Team {index + 1}: Auto
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      <div className={`grid gap-3 transition-opacity ${pending ? 'opacity-60' : ''}`} aria-busy={pending}>
        {!plan && <p className="card p-4 text-sm text-muted">Working out your teams…</p>}
        {plan && plan.teams.length < total && (
          <p className="callout" data-tone="warn">
            Only {plan.teams.length} full {plan.teams.length === 1 ? 'team' : 'teams'} can be built from this roster. Add more Awakeners to your roster, or plan fewer teams.
          </p>
        )}
        {plan?.teams.map((team, index) => {
          const gear = plan.gear[index];
          const lead = lib.unit.get(team.carry);
          return (
            <section key={team.members.join('-')} className="card p-3.5 sm:p-4">
              <TeamCard
                lib={lib}
                team={team}
                ctx={ctx}
                compact
                title={`Team ${index + 1}${lead ? `: ${lead.name}` : ''}`}
                actions={
                  <button type="button" className="btn btn-sm" aria-expanded={open === index} onClick={() => setOpen(open === index ? null : index)}>
                    {open === index ? 'Hide gear' : 'Show gear'}
                  </button>
                }
              />
              {open === index && gear && (
                <div className="mt-3">
                  <GearPanel lib={lib} team={team} gear={gear} />
                </div>
              )}
            </section>
          );
        })}
        {plan && plan.teams.length > 0 && (
          <p className="text-[0.8rem] text-muted">
            Put your strongest teams on the long Zones (2 and 5) and on the Zones whose bosses trouble you most. Gear is split so that no wheel or Posse appears twice.
          </p>
        )}
      </div>

      {picking !== null && (
        <Picker
          lib={lib}
          title={`Damage dealer for team ${picking + 1}`}
          mode="endgame"
          onClose={() => setPicking(null)}
          onPick={(slug) => {
            setLead(picking, slug);
            setPicking(null);
          }}
          blocked={(unit) => (taken.has(unit.slug) ? 'Already leads another team' : pool && !pool.includes(unit.slug) ? 'Not in your roster' : undefined)}
        />
      )}
    </div>
  );
}
