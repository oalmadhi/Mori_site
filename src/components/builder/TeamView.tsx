/** Team summary and gear panels for the line-up builder. */
import type { ReactNode } from 'react';
import type { Context, NeedStatus, TeamResult } from '../../engine/types.ts';
import type { MemberGear, TeamGear } from '../../engine/gear.ts';
import { fitLabel } from '../../engine/score.ts';
import { AUTO_LABEL } from '../../engine/mechanics.ts';
import { FitBadge, GearIcon, Ico, Portrait, link, statLabel, tileTier, type Lib } from './ui.tsx';

const JOB_LABEL: Record<MemberGear['job'], string> = { carry: 'Main damage', keyflare: 'Keyflare support', support: 'Support' };

function needTone(need: NeedStatus): { tone: string; icon: string; word: string } {
  if (need.level >= 0.99) return { tone: 'text-good', icon: 'check', word: 'covered' };
  if (need.level >= 0.5) return { tone: 'text-warn', icon: 'info', word: 'partly covered' };
  return { tone: 'text-bad', icon: 'warn', word: 'missing' };
}

export function Needs({ needs }: { needs: NeedStatus[] }) {
  return (
    <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3" aria-label="What this team covers">
      {needs.map((need) => {
        const { tone, icon, word } = needTone(need);
        return (
          <li key={need.key} className="flex items-start gap-2 rounded-lg border border-line bg-panel-2 px-2.5 py-1.5">
            <Ico name={icon} className={`mt-0.5 flex-none ${tone}`} size={15} />
            <span className="min-w-0 text-[0.8rem] leading-snug">
              <span className="font-semibold">{need.label}</span> <span className={`${tone}`}>{word}</span>
              {need.by.length > 0 && (
                <span className="block truncate text-[0.72rem] text-faint" title={need.by.join(', ')}>
                  {need.by.slice(0, 3).join(', ')}
                </span>
              )}
              {need.note && (need.by.length === 0 || need.level < 0.99) && <span className="block text-[0.72rem] text-faint">{need.note}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function ScoreBars({ team }: { team: TeamResult }) {
  const parts = team.breakdown.parts.filter((part) => part.max > 0 || part.value !== 0);
  return (
    <ul className="grid gap-1.5">
      {parts.map((part) => {
        const share = part.max > 0 ? Math.max(0, Math.min(1, part.value / part.max)) : 0;
        const negative = part.value < 0;
        return (
          <li key={part.key} className="grid grid-cols-[7.5rem_1fr_3.2rem] items-center gap-2 text-[0.78rem]">
            <span className="text-muted">{part.label}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-panel-3">
              <span className={`block h-full rounded-full ${negative ? 'bg-bad' : 'bg-accent'}`} style={{ width: `${(negative ? Math.min(1, -part.value / 12) : share) * 100}%` }} />
            </span>
            <span className={`text-right tabular-nums ${negative ? 'text-bad' : 'text-faint'}`}>
              {part.value.toFixed(0)}
              {part.max > 0 && !negative ? ` / ${part.max.toFixed(0)}` : ''}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function TeamCard({
  lib,
  team,
  ctx,
  locked = [],
  title,
  actions,
  compact = false,
  onRemove,
}: {
  lib: Lib;
  team: TeamResult;
  ctx: Context;
  locked?: string[];
  title?: string;
  actions?: ReactNode;
  compact?: boolean;
  onRemove?: (slug: string) => void;
}) {
  const members = [team.carry, ...team.members.filter((slug) => slug !== team.carry)];
  const label = fitLabel(team.fit);
  return (
    <div className={compact ? 'rounded-xl border border-line bg-panel-2 p-3' : ''}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <FitBadge fit={team.fit} label={label} size={compact ? 'sm' : 'md'} />
        <div className="min-w-0 flex-1">
          {title && <p className="text-[0.9rem] font-bold leading-tight">{title}</p>}
          <p className="flex flex-wrap items-center gap-1.5 text-[0.75rem] text-muted">
            <span className="chip max-w-full whitespace-normal">{team.breakdown.realm.label}</span>
            <span className="chip max-w-full whitespace-normal" title="How well this team plays itself on auto-battle. An estimate from the kits.">
              Auto {team.breakdown.auto.toFixed(1)}/5 · {AUTO_LABEL[Math.max(1, Math.min(5, Math.round(team.breakdown.auto)))]}
            </span>
            {compact && <span className="text-faint">{label}</span>}
          </p>
        </div>
        {actions}
      </div>

      <ul className={`mt-3 grid gap-2 ${compact ? 'grid-cols-4' : 'grid-cols-2 lg:grid-cols-4'}`}>
        {members.map((slug) => {
          const unit = lib.unit.get(slug);
          if (!unit) return null;
          const lead = slug === team.carry;
          const reasons = team.breakdown.reasons[slug] ?? [];
          return (
            <li key={slug} className={`relative flex min-w-0 ${compact ? 'flex-col items-center gap-1 text-center' : 'gap-2.5 rounded-lg border border-line bg-panel-2 p-2'}`}>
              <Portrait lib={lib} unit={unit} size={compact ? 52 : 60} lead={lead} tier={tileTier(unit, ctx.mode)} />
              <div className="min-w-0 flex-1">
                <a className="block truncate text-[0.84rem] font-semibold leading-tight hover:text-accent-strong" href={link(lib, `/awakeners/${slug}/`)}>
                  {unit.name}
                </a>
                {!compact && (
                  <>
                    <p className="text-[0.7rem] font-medium text-accent-strong">
                      {lead ? 'Main damage' : locked.includes(slug) ? 'Your pick' : 'Recommended'}
                    </p>
                    <ul className="mt-1 grid gap-0.5 text-[0.74rem] leading-snug text-muted">
                      {reasons.slice(0, 3).map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
              {!compact && onRemove && locked.includes(slug) && (
                <button type="button" className="absolute right-1 top-1 rounded p-0.5 text-faint hover:bg-panel-3 hover:text-text" onClick={() => onRemove(slug)} aria-label={`Remove ${unit.name}`}>
                  <Ico name="close" size={14} />
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {!compact && (
        <>
          <div className="mt-3">
            <Needs needs={team.breakdown.needs} />
          </div>
          {team.breakdown.realm.notes.length > 0 && (
            <ul className="mt-2.5 grid gap-1 text-[0.8rem] text-muted">
              {team.breakdown.realm.notes.map((note) => (
                <li key={note} className="flex gap-2">
                  <Ico name="star" size={14} className="mt-0.5 flex-none text-accent" />
                  {note}
                </li>
              ))}
            </ul>
          )}
          {team.breakdown.warnings.length > 0 && (
            <ul className="callout mt-3 grid gap-1" data-tone="warn">
              {team.breakdown.warnings.map((warning) => (
                <li key={warning} className="flex gap-2">
                  <Ico name="warn" size={15} className="mt-0.5 flex-none" />
                  {warning}
                </li>
              ))}
            </ul>
          )}
          <details className="mt-3 rounded-lg border border-line bg-panel-2 px-3 py-2">
            <summary className="cursor-pointer text-[0.8rem] font-semibold text-muted hover:text-text">How this score adds up</summary>
            <div className="mt-2.5">
              <ScoreBars team={team} />
              <p className="mt-2 text-[0.72rem] text-faint">
                Team strength compares this total with the best team anyone could field in this mode.{' '}
                <a className="link" href={link(lib, '/about/#builder')}>
                  How the builder works
                </a>
              </p>
            </div>
          </details>
        </>
      )}
    </div>
  );
}

function Pick({ lib, kind, id, why, small = false }: { lib: Lib; kind: 'wheel' | 'covenant' | 'posse'; id: string; why?: string; small?: boolean }) {
  const item = kind === 'wheel' ? lib.wheel.get(id) : kind === 'covenant' ? lib.covenant.get(id) : lib.posse.get(id);
  if (!item) return null;
  const href = kind === 'wheel' ? link(lib, `/wheels/${item.slug}/`) : link(lib, `/${kind}s/#${item.slug}`);
  const rarity = kind === 'wheel' ? lib.wheel.get(id)?.rarity : undefined;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <GearIcon lib={lib} path={item.img} size={small ? 26 : 36} realm={'realm' in item ? (item.realm as string) : undefined} />
      <div className="min-w-0">
        <a className="block truncate text-[0.82rem] font-semibold leading-tight hover:text-accent-strong" href={href} title={item.text}>
          {item.name}
          {rarity && <span className="ml-1.5 text-[0.65rem] font-bold text-faint">{rarity}</span>}
        </a>
        {why && <p className="truncate text-[0.72rem] leading-snug text-faint" title={why}>{why}</p>}
      </div>
    </div>
  );
}

export function GearPanel({ lib, team, gear }: { lib: Lib; team: TeamResult; gear: TeamGear }) {
  const order = [team.carry, ...team.members.filter((slug) => slug !== team.carry)];
  const members = order.map((slug) => gear.members.find((member) => member.slug === slug)).filter((member): member is MemberGear => !!member);
  return (
    <div className="grid gap-3">
      <ul className="grid gap-2.5 md:grid-cols-2">
        {members.map((member) => {
          const unit = lib.unit.get(member.slug);
          if (!unit) return null;
          return (
            <li key={member.slug} className="rounded-xl border border-line bg-panel-2 p-3">
              <div className="flex items-center gap-2.5">
                <Portrait lib={lib} unit={unit} size={40} lead={member.slug === team.carry} />
                <div className="min-w-0">
                  <p className="truncate text-[0.9rem] font-bold leading-tight">{unit.name}</p>
                  <p className="text-[0.72rem] text-accent-strong">{JOB_LABEL[member.job]}</p>
                </div>
              </div>
              <p className="eyebrow mt-3">Wheels</p>
              <div className="mt-1.5 grid gap-1.5">
                {member.wheels.map((pick) => (
                  <Pick key={pick.id} lib={lib} kind="wheel" id={pick.id} why={pick.why} />
                ))}
              </div>
              {member.budget.length > 0 && (
                <p className="mt-1.5 text-[0.74rem] text-muted">
                  <span className="font-semibold text-faint">Easier to get: </span>
                  {member.budget.map((pick, index) => {
                    const wheel = lib.wheel.get(pick.id);
                    return wheel ? (
                      <span key={pick.id}>
                        {index > 0 && ', '}
                        <a className="link" href={link(lib, `/wheels/${wheel.slug}/`)} title={pick.why}>
                          {wheel.name}
                        </a>
                      </span>
                    ) : null;
                  })}
                </p>
              )}
              <p className="eyebrow mt-3">Covenant set</p>
              <div className="mt-1.5 grid gap-1.5">
                {member.covenant && <Pick lib={lib} kind="covenant" id={member.covenant.id} why={member.covenant.why} />}
                {member.covenantAlt && (
                  <p className="text-[0.74rem] text-muted">
                    <span className="font-semibold text-faint">Or: </span>
                    <a className="link" href={link(lib, `/covenants/#${lib.covenant.get(member.covenantAlt.id)?.slug ?? ''}`)} title={member.covenantAlt.why}>
                      {lib.covenant.get(member.covenantAlt.id)?.name}
                    </a>
                  </p>
                )}
              </div>
              {(member.mainstats.length > 0 || member.substats.length > 0) && (
                <p className="mt-2.5 text-[0.74rem] leading-snug text-muted">
                  {member.mainstats.length > 0 && (
                    <>
                      <span className="font-semibold text-faint">Main stats: </span>
                      {member.mainstats.map(statLabel).join(', ')}
                    </>
                  )}
                  {member.substats.length > 0 && (
                    <>
                      <br />
                      <span className="font-semibold text-faint">Substats: </span>
                      {member.substats.map((group) => group.map(statLabel).join(' or ')).join(' > ')}
                    </>
                  )}
                </p>
              )}
              {member.notes.map((note) => (
                <p key={note} className="mt-2 text-[0.74rem] leading-snug text-warn">
                  {note}
                </p>
              ))}
            </li>
          );
        })}
      </ul>

      <div className="grid gap-2.5 md:grid-cols-2">
        <div className="rounded-xl border border-line bg-panel-2 p-3">
          <p className="eyebrow">Posse</p>
          <div className="mt-1.5">{gear.posse && <Pick lib={lib} kind="posse" id={gear.posse.id} why={gear.posse.why} />}</div>
          {gear.posseAlts.length > 0 && (
            <p className="mt-2 text-[0.74rem] text-muted">
              <span className="font-semibold text-faint">Also good: </span>
              {gear.posseAlts.map((pick, index) => {
                const posse = lib.posse.get(pick.id);
                return posse ? (
                  <span key={pick.id}>
                    {index > 0 && ', '}
                    <a className="link" href={link(lib, `/posses/#${posse.slug}`)} title={`${pick.why}. ${posse.text}`}>
                      {posse.name}
                    </a>
                  </span>
                ) : null;
              })}
            </p>
          )}
        </div>
        <div className="rounded-xl border border-line bg-panel-2 p-3">
          <p className="eyebrow">Keyflare plan</p>
          <p className="mt-1.5 text-[0.84rem] leading-snug text-muted">{gear.keyflare.text}</p>
        </div>
      </div>

      {gear.exploration.length > 0 && (
        <div className="rounded-xl border border-line bg-panel-2 p-3">
          <p className="eyebrow">For story exploration under Faded Legacy rules</p>
          <p className="mt-1 text-[0.8rem] text-muted">
            R wheels give run-long bonuses here. Put one or two of these on supports in place of their second wheel.
          </p>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {gear.exploration.slice(0, 4).map((pick) => (
              <li key={pick.id}>
                <Pick lib={lib} kind="wheel" id={pick.id} why={pick.why} small />
              </li>
            ))}
          </ul>
        </div>
      )}

      {gear.notes.length > 0 && (
        <ul className="callout grid gap-1" data-tone="accent">
          {gear.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
