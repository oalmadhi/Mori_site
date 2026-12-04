/** Modal for choosing awakeners: one pick for a team slot, or many for the "my roster" editor. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { EngineUnit, ModeId } from '../../engine/types.ts';
import { AVAILABILITY_SHORT, Ico, Portrait, REALM_LABEL, isFree, tileTier, type Lib } from './ui.tsx';

type RoleFilter = 'all' | 'damage' | 'support' | 'sustain';

const ROLE_FILTERS: { value: RoleFilter; label: string }[] = [
  { value: 'all', label: 'All roles' },
  { value: 'damage', label: 'Damage' },
  { value: 'support', label: 'Support' },
  { value: 'sustain', label: 'Sustain' },
];

function matchesRole(unit: EngineUnit, role: RoleFilter): boolean {
  if (role === 'all') return true;
  if (role === 'damage') return unit.roles.includes('carry') || unit.roles.includes('subdps');
  if (role === 'sustain') return unit.roles.includes('sustain');
  return unit.roles.some((item) => item === 'support' || item === 'battery' || item === 'keyflare' || item === 'control');
}

export interface PickerProps {
  lib: Lib;
  title: string;
  mode: ModeId;
  onClose: () => void;
  /** Single pick: called with the chosen slug. */
  onPick?: (slug: string) => void;
  /** Why a unit cannot be picked right now, if it cannot. */
  blocked?: (unit: EngineUnit) => string | undefined;
  /** Multi-select (roster editor). */
  selected?: Set<string>;
  onToggle?: (slug: string) => void;
  onSetAll?: (slugs: string[]) => void;
  /** Owned awakeners, to offer an "owned only" filter. */
  roster?: Set<string>;
}

export default function Picker({ lib, title, mode, onClose, onPick, blocked, selected, onToggle, onSetAll, roster }: PickerProps) {
  const [query, setQuery] = useState('');
  const [realm, setRealm] = useState<string>('all');
  const [role, setRole] = useState<RoleFilter>('all');
  const [ownedOnly, setOwnedOnly] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const multi = selected !== undefined;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    // Phones open the keyboard on focus, which hides the list. Only focus the search box where a keyboard is likely.
    if (window.matchMedia('(pointer: fine)').matches) input.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previous?.focus?.();
    };
  }, [onClose]);

  const units = useMemo(() => {
    const text = query.trim().toLowerCase();
    return lib.data.units
      .filter((unit) => (realm === 'all' || unit.realm === realm) && matchesRole(unit, role))
      .filter((unit) => !ownedOnly || !roster || roster.has(unit.slug))
      .filter((unit) => !text || unit.name.toLowerCase().includes(text) || unit.slug.includes(text))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [lib, query, realm, role, ownedOnly, roster]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[92dvh] w-full max-w-3xl flex-col rounded-t-2xl border border-line bg-panel shadow-2xl sm:rounded-2xl">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <h2 className="text-[1.02rem] font-bold">{title}</h2>
          {multi && <span className="chip">{selected.size} selected</span>}
          <button type="button" className="btn btn-sm ml-auto" onClick={onClose}>
            {multi ? 'Done' : 'Close'}
          </button>
        </div>
        <div className="grid gap-2 border-b border-line px-4 py-3">
          <label className="relative block">
            <span className="sr-only">Search awakeners</span>
            <Ico name="search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input ref={input} className="input w-full !pl-8" type="search" placeholder="Search by name" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {['all', 'CHAOS', 'AEQUOR', 'CARO', 'ULTRA'].map((id) => (
              <button key={id} type="button" className="chip" aria-pressed={realm === id} data-realm={id === 'all' ? undefined : id} onClick={() => setRealm(id)}>
                {id !== 'all' && <span className="realm-dot" />}
                {id === 'all' ? 'All realms' : REALM_LABEL[id]}
              </button>
            ))}
            <span className="mx-1 hidden w-px bg-line sm:block" />
            {ROLE_FILTERS.map((item) => (
              <button key={item.value} type="button" className="chip" aria-pressed={role === item.value} onClick={() => setRole(item.value)}>
                {item.label}
              </button>
            ))}
            {roster && roster.size > 0 && !multi && (
              <button type="button" className="chip" aria-pressed={ownedOnly} onClick={() => setOwnedOnly(!ownedOnly)}>
                My roster only
              </button>
            )}
          </div>
          {multi && onSetAll && (
            <div className="flex flex-wrap gap-1.5 text-[0.78rem]">
              <button type="button" className="btn btn-sm" onClick={() => onSetAll(lib.free)}>
                Select free and permanent
              </button>
              <button type="button" className="btn btn-sm" onClick={() => onSetAll(lib.data.units.map((unit) => unit.slug))}>
                Select all
              </button>
              <button type="button" className="btn btn-sm" onClick={() => onSetAll([])}>
                Clear
              </button>
            </div>
          )}
        </div>
        <ul className="grid grid-cols-3 gap-2 overflow-y-auto p-3 sm:grid-cols-5 md:grid-cols-6" aria-label="Awakeners">
          {units.map((unit) => {
            const reason = blocked?.(unit);
            const on = selected?.has(unit.slug) ?? false;
            return (
              <li key={unit.slug}>
                <button
                  type="button"
                  disabled={!!reason}
                  title={reason ?? unit.name}
                  aria-pressed={multi ? on : undefined}
                  onClick={() => (multi ? onToggle?.(unit.slug) : onPick?.(unit.slug))}
                  className={`group flex w-full flex-col items-center gap-1 rounded-lg border p-1.5 text-center transition-colors ${
                    reason ? 'cursor-not-allowed border-line opacity-35' : on ? 'border-accent bg-accent/10' : 'border-line bg-panel-2 hover:border-line-strong hover:bg-panel-3'
                  }`}
                >
                  <span className="relative">
                    <Portrait lib={lib} unit={unit} size={64} tier={tileTier(unit, mode)} />
                    {on && (
                      <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-accent-ink">
                        <Ico name="check" size={11} />
                      </span>
                    )}
                  </span>
                  <span className="w-full truncate text-[0.72rem] font-semibold leading-tight">{unit.name}</span>
                  <span className="w-full truncate text-[0.62rem] leading-tight text-faint">{isFree(unit) ? AVAILABILITY_SHORT[unit.availability] : 'Limited'}</span>
                </button>
              </li>
            );
          })}
          {units.length === 0 && <li className="col-span-full py-6 text-center text-sm text-faint">No awakener matches these filters.</li>}
        </ul>
      </div>
    </div>
  );
}
