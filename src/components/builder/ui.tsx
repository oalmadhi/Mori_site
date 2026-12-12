/** Small shared pieces for the line-up builder. */
import { useEffect, useState, type ReactNode } from 'react';
import type { EngineCovenant, EngineData, EnginePosse, EngineUnit, EngineWheel, ModeId, Tier } from '../../engine/types.ts';
import { TIER_VALUE } from '../../engine/mechanics.ts';
import type { PlayData } from '../../engine/play.ts';
import type { SeasonLite } from '../../lib/season.ts';

export interface BuilderPayload {
  engine: EngineData;
  play: PlayData;
  seasons: SeasonLite[];
  version: string;
}

/** Lookups built once from the payload. */
export interface Lib {
  base: string;
  data: EngineData;
  unit: Map<string, EngineUnit>;
  wheel: Map<string, EngineWheel>;
  covenant: Map<string, EngineCovenant>;
  posse: Map<string, EnginePosse>;
  free: string[];
}

export function makeLib(base: string, data: EngineData): Lib {
  return {
    base: base.replace(/\/+$/, ''),
    data,
    unit: new Map(data.units.map((item) => [item.slug, item])),
    wheel: new Map(data.wheels.map((item) => [item.id, item])),
    covenant: new Map(data.covenants.map((item) => [item.id, item])),
    posse: new Map(data.posses.map((item) => [item.id, item])),
    free: data.units.filter((item) => isFree(item)).map((item) => item.slug),
  };
}

export const isFree = (unit: EngineUnit) => unit.availability === 'PERMANENT' || unit.availability === 'WELFARE';

export const link = (lib: Lib, path: string) => `${lib.base}${path.startsWith('/') ? path : `/${path}`}`;
export const img = (lib: Lib, path: string | undefined) => (path ? `${lib.base}/${path.replace(/^\/+/, '')}` : undefined);

export const REALM_LABEL: Record<string, string> = { CHAOS: 'Chaos', AEQUOR: 'Aequor', CARO: 'Caro', ULTRA: 'Ultra' };
export const AVAILABILITY_SHORT: Record<string, string> = {
  PERMANENT: 'Permanent',
  WELFARE: 'Free',
  LIMITED_FADED_LEGACY: 'Limited',
  LIMITED_ASTRAL_REIGN: 'Limited',
  EVENT: 'Event',
  BATTLE_PASS: 'Battle pass',
};
export const STAT_LABEL: Record<string, string> = {
  ALIEMUS_REGEN: 'Aliemus Regen',
  CRIT_DMG: 'Crit DMG',
  CRIT_RATE: 'Crit Rate',
  DEATH_RESISTANCE: 'Death Resistance',
  DMG_AMP: 'DMG Amplification',
  KEYFLARE_REGEN: 'Keyflare Regen',
  REALM_MASTERY: 'Realm Mastery',
  SIGIL_YIELD: 'Sigil Yield',
  ATK: 'ATK',
  DEF: 'DEF',
  CON: 'CON',
  HP: 'HP',
};
export const statLabel = (id: string) =>
  STAT_LABEL[id] ??
  id
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

/** The tier shown on a tile: the unit's best rating in the mode's column. */
export function tileTier(unit: EngineUnit, mode: ModeId): Tier | undefined {
  const rating = unit.rating?.[mode === 'endgame' || mode === 'boss' ? 'endgame' : 'story'];
  if (!rating) return undefined;
  const cells = [rating.carry, rating.support].filter((cell) => cell !== undefined);
  cells.sort((a, b) => TIER_VALUE[b.tier] - TIER_VALUE[a.tier]);
  return cells[0]?.tier;
}

const ICONS: Record<string, string> = {
  close: 'm6 6 12 12M18 6 6 18',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  warn: 'M12 4 2.8 19.5h18.4zM12 10v4.5M12 17v.2',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  swap: 'M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4',
  star: 'M12 3.5 14.3 9l5.7.5-4.3 3.8 1.3 5.7-5-3-5 3 1.3-5.7L4 9.5 9.7 9z',
  down: 'm6 9 6 6 6-6',
  search: 'M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM16 16l4.5 4.5',
  reset: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v4.5h4.5',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  turn: 'M5 4.5v8a3 3 0 0 0 3 3h11M14.5 11l4.5 4.5-4.5 4.5',
  info: 'M12 11v5.5M12 7.8v.2M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0z',
  user: 'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM5 20c.8-3.8 3.5-5.7 7-5.7s6.2 1.9 7 5.7',
};

export function Ico({ name, size = 16, className }: { name: keyof typeof ICONS | string; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name] ?? ICONS.info} />
    </svg>
  );
}

export function Portrait({
  lib,
  unit,
  size = 56,
  lead = false,
  tier,
  className = '',
}: {
  lib: Lib;
  unit: EngineUnit;
  size?: number;
  lead?: boolean;
  tier?: Tier;
  className?: string;
}) {
  return (
    <span className={`portrait ${className}`} data-realm={unit.realm} style={{ width: size, height: size }}>
      {unit.img && <img src={img(lib, unit.img)} alt="" width={size} height={size} loading="lazy" decoding="async" />}
      {lead && (
        <span
          className="absolute left-0 top-0 flex h-4 items-center rounded-br-md bg-accent px-1 text-[0.58rem] font-extrabold uppercase tracking-wide text-accent-ink"
          title="Main damage dealer"
        >
          DMG
        </span>
      )}
      {tier && (
        <span className="tier absolute bottom-0.5 right-0.5 !h-4 !min-w-4 !rounded !px-0.5 !text-[0.62rem]" data-tier={tier}>
          {tier}
        </span>
      )}
    </span>
  );
}

export function GearIcon({ lib, path, size = 36, realm }: { lib: Lib; path?: string; size?: number; realm?: string }) {
  return (
    <span
      className="flex flex-none items-center justify-center overflow-hidden rounded-md border border-line bg-panel-3"
      data-realm={realm}
      style={{ width: size, height: size }}
    >
      {path && <img src={img(lib, path)} alt="" width={size} height={size} loading="lazy" decoding="async" className="h-full w-full object-cover" />}
    </span>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-lg border border-line bg-panel-2 p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          title={option.title}
          onClick={() => onChange(option.value)}
          className={`rounded-md px-2.5 py-1.5 text-[0.8rem] font-semibold transition-colors ${
            value === option.value ? 'bg-accent text-accent-ink' : 'text-muted hover:bg-panel-3 hover:text-text'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (value: boolean) => void; label: string; hint?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      title={hint}
      className="group inline-flex items-center gap-2 rounded-lg border border-line bg-panel-2 px-2.5 py-1.5 text-[0.8rem] font-semibold text-muted hover:text-text"
    >
      <span className={`relative h-4 w-7 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-line-strong'}`}>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-bg transition-all ${checked ? 'left-3.5' : 'left-0.5'}`} />
      </span>
      <span className={checked ? 'text-text' : ''}>{label}</span>
    </button>
  );
}

const FIT_TONE = (fit: number) => (fit >= 90 ? 'var(--color-accent)' : fit >= 78 ? 'var(--color-good)' : fit >= 64 ? 'var(--color-info)' : fit >= 48 ? 'var(--color-warn)' : 'var(--color-faint)');

export function FitBadge({ fit, label, size = 'md' }: { fit: number; label: string; size?: 'sm' | 'md' }) {
  const tone = FIT_TONE(fit);
  const box = size === 'md' ? 'h-14 w-14 text-xl' : 'h-9 w-9 text-sm';
  return (
    <span className="inline-flex items-center gap-2.5" title="Team strength from 0 to 100, compared with the best possible team for this mode">
      <span
        className={`flex flex-none items-center justify-center rounded-full font-extrabold tabular-nums ${box}`}
        style={{ color: tone, background: `conic-gradient(${tone} ${fit * 3.6}deg, var(--color-panel-3) 0deg)` }}
      >
        <span className={`flex items-center justify-center rounded-full bg-panel ${size === 'md' ? 'h-11 w-11' : 'h-7 w-7'}`}>{fit}</span>
      </span>
      {size === 'md' && (
        <span className="leading-tight">
          <span className="block text-[0.95rem] font-bold" style={{ color: tone }}>
            {label}
          </span>
          <span className="block text-[0.7rem] text-faint">Team strength</span>
        </span>
      )}
    </span>
  );
}

export function Section({ title, hint, children, action }: { title: string; hint?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="card p-3.5 sm:p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-[1.02rem] font-bold">{title}</h2>
        {action}
        {hint && <p className="w-full text-[0.8rem] text-faint">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * Runs a slow calculation after the browser has painted, so taps feel instant on phones.
 * The previous result stays visible while the next one is worked out.
 */
export function useComputed<T>(compute: () => T, key: string): { value: T | undefined; pending: boolean } {
  const [state, setState] = useState<{ key: string; value: T } | undefined>();
  useEffect(() => {
    let cancelled = false;
    const handle = window.setTimeout(() => {
      const value = compute();
      if (!cancelled) setState({ key, value });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
    // The key lists every input of the calculation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { value: state?.value, pending: state?.key !== key };
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  title,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  title?: string;
}) {
  return (
    <label className="grid gap-1 text-[0.7rem] font-semibold uppercase tracking-wide text-faint" title={title}>
      {label}
      <select className="input !py-1.5 text-[0.84rem] font-medium normal-case tracking-normal text-text" value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
