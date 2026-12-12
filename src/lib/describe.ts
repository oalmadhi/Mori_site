/**
 * Turns the game's description templates into readable text or safe HTML.
 *
 * Template grammar (as shipped in the upstream data):
 *   [Arg1] [Damage:Arg1] [{Poison}:Arg2]   value tokens, optionally typed
 *   [{Devour}: ...]                        a bracketed conditional clause (may nest value tokens)
 *   {Keyword}                              a game keyword (may contain a colon, e.g. {Primordia: Chaos})
 *   {plural:[Arg2]|time|times}             singular or plural word chosen by a value
 *   {derived:Name} {derived:id|Label}      reference to a generated card; likewise overlay/skill/relic/orison
 *   {ordinal:7th}                          plain ordinal
 *   <Italic:...> <Bold:...>                emphasis
 *
 * This module has no dependencies so it can run in the browser, at build time and in Node scripts.
 */
import type { Desc, DescArg } from './types.ts';

export type RefKind = 'derived' | 'overlay' | 'skill' | 'relic' | 'orison';

export type DescNode =
  | { t: 'text'; v: string }
  | { t: 'val'; arg: string; type?: string; raw: string; pctAfter: boolean }
  | { t: 'kw'; name: string }
  | { t: 'ref'; kind: RefKind; id?: string; label: string }
  | { t: 'plural'; of?: DescNode; one: string; many: string }
  | { t: 'clause'; children: DescNode[] }
  | { t: 'em'; children: DescNode[] }
  | { t: 'strong'; children: DescNode[] };

const REF_PREFIX = /^(derived|overlay|skill|relic|orison):(?=\S)/;
const VALUE_TOKEN = /^(?:(\{[^{}]+\}|[A-Za-z]+):)?([A-Za-z_][A-Za-z_0-9]*)$/;

export function parseTemplate(template: string): DescNode[] {
  const src = template;
  let i = 0;

  function parseSquare(): DescNode {
    const start = i;
    const children = parseUntil(']');
    const raw = src.slice(start, i);
    if (src[i] === ']') i += 1;
    const match = VALUE_TOKEN.exec(raw);
    if (match) {
      const type = match[1]?.replace(/^\{|\}$/g, '');
      return { t: 'val', arg: match[2] as string, type, raw, pctAfter: src[i] === '%' };
    }
    return { t: 'clause', children };
  }

  function parseCurly(): DescNode {
    const rest = src.slice(i);
    if (rest.startsWith('plural:')) {
      i += 'plural:'.length;
      let of: DescNode | undefined;
      if (src[i] === '[') {
        i += 1;
        of = parseSquare();
      }
      const end = src.indexOf('}', i);
      const stop = end === -1 ? src.length : end;
      const [, one = '', many = ''] = src.slice(i, stop).split('|');
      i = Math.min(stop + 1, src.length);
      return { t: 'plural', of, one, many };
    }
    const end = src.indexOf('}', i);
    if (end === -1) {
      // Unbalanced brace: keep it as literal text.
      return { t: 'text', v: '{' };
    }
    const inner = src.slice(i, end);
    i = end + 1;
    if (inner.startsWith('ordinal:')) return { t: 'text', v: inner.slice('ordinal:'.length) };
    const ref = REF_PREFIX.exec(inner);
    if (ref) {
      const body = inner.slice(ref[0].length);
      const bar = body.indexOf('|');
      return bar === -1
        ? { t: 'ref', kind: ref[1] as RefKind, label: body }
        : { t: 'ref', kind: ref[1] as RefKind, id: body.slice(0, bar), label: body.slice(bar + 1) };
    }
    return { t: 'kw', name: inner };
  }

  function parseUntil(stop: string | null): DescNode[] {
    const out: DescNode[] = [];
    let text = '';
    const flush = () => {
      if (text) out.push({ t: 'text', v: text });
      text = '';
    };
    while (i < src.length) {
      const ch = src[i] as string;
      if (stop !== null && ch === stop) break;
      if (ch === '[') {
        flush();
        i += 1;
        out.push(parseSquare());
        continue;
      }
      if (ch === '{') {
        flush();
        i += 1;
        out.push(parseCurly());
        continue;
      }
      if (ch === '<') {
        const tag = /^<(Italic|Bold):/.exec(src.slice(i, i + 8));
        if (tag) {
          flush();
          i += tag[0].length;
          const children = parseUntil('>');
          if (src[i] === '>') i += 1;
          out.push({ t: tag[1] === 'Bold' ? 'strong' : 'em', children });
          continue;
        }
      }
      text += ch;
      i += 1;
    }
    flush();
    return out;
  }

  return parseUntil(null);
}

function trimNumber(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** Every level's value for an argument, without its suffix. Empty when the value depends on account level. */
export function argValues(arg: DescArg | undefined, maxLevel?: number): string[] {
  if (!arg) return [];
  switch (arg.kind) {
    case 'fixed':
      return [arg.value];
    case 'scaling':
      return arg.values;
    case 'linear': {
      const levels = Math.max(1, maxLevel ?? 1);
      const base = Number(arg.base);
      const gain = Number(arg.gain);
      return Array.from({ length: levels }, (_, index) => trimNumber(base + gain * index));
    }
    case 'computed':
      return arg.baseValue !== undefined ? [trimNumber(arg.baseValue)] : [];
    default:
      return [];
  }
}

export type Level = number | 'max' | 'min';

function pickLevel(values: string[], level: Level): string | undefined {
  if (values.length === 0) return undefined;
  if (level === 'min') return values[0];
  if (level === 'max') return values[values.length - 1];
  return values[Math.min(Math.max(level, 0), values.length - 1)];
}

/** Human names for the stat a value scales from. */
const STAT_LABEL: Record<string, string> = { ATK: 'ATK', DEF: 'DEF', CON: 'CON', HP: 'Max HP' };

interface ValueView {
  text: string;
  values: string[];
  suffix: string;
  stat?: string;
  scales: boolean;
}

function viewValue(node: Extract<DescNode, { t: 'val' }>, desc: Desc, level: Level, maxLevel?: number): ValueView | undefined {
  const arg = desc.args?.[node.arg];
  if (!arg) return undefined;
  const values = argValues(arg, maxLevel);
  const declaredSuffix = 'suffix' in arg && arg.suffix ? arg.suffix : '';
  const suffix = declaredSuffix && !(declaredSuffix === '%' && node.pctAfter) ? declaredSuffix : '';
  const stat = arg.kind === 'scaling' && arg.stat ? (STAT_LABEL[arg.stat] ?? arg.stat) : undefined;
  const scales = arg.kind === 'computed';
  const picked = pickLevel(values, level);
  return { text: picked ?? '', values, suffix, stat, scales };
}

/** A word with its own description: where its tooltip text lives and the colour the game prints it in. */
export interface Term {
  /** Key into the tooltip data. Missing when there is no description to show. */
  key?: string;
  color?: string;
}

/** Looks a keyword or a referenced card up. Returns nothing for a word the data does not describe. */
export type TermResolver = (kind: 'kw' | RefKind, name: string, id?: string) => Term | undefined;

export interface RenderOptions {
  /**
   * Colours keywords the way the game does and points each at its own tooltip text. Without it every keyword
   * points at the shared keyword list by name.
   */
  term?: TermResolver;
  /** Which level to show: an index into the value list, or the lowest/highest. Defaults to the highest. */
  level?: Level;
  /** Needed for values that grow linearly (talents): the number of levels. */
  maxLevel?: number;
}

/** Plain text, for search, tooltips and rule matching. */
export function renderText(desc: Desc | undefined, options: RenderOptions = {}): string {
  if (!desc?.template) return '';
  const level = options.level ?? 'max';
  const walk = (nodes: DescNode[]): string =>
    nodes
      .map((node) => {
        switch (node.t) {
          case 'text':
            return node.v;
          case 'val': {
            const view = viewValue(node, desc, level, options.maxLevel);
            if (!view) return `[${node.raw}]`;
            if (view.text === '') return 'X';
            return `${view.text}${view.suffix}${view.stat ? ` ${view.stat}` : ''}`;
          }
          case 'kw':
            return node.name;
          case 'ref':
            return node.label;
          case 'plural': {
            const view = node.of?.t === 'val' ? viewValue(node.of, desc, level, options.maxLevel) : undefined;
            return view && Number(view.text) === 1 ? node.one : node.many;
          }
          case 'clause':
            return `[${walk(node.children)}]`;
          case 'em':
          case 'strong':
            return walk(node.children);
          default:
            return '';
        }
      })
      .join('');
  return walk(parseTemplate(desc.template)).replace(/[ \t]+\n/g, '\n').trim();
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Stable id for a keyword name, used to look up its definition. */
export function keywordId(name: string): string {
  return name
    .toLowerCase()
    .replace(/▼/g, ' down')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Safe HTML for a description. All upstream text is escaped; the only markup comes from this function.
 * Values carry every level in `data-v` so a level picker can switch them without re-rendering.
 */
export function renderHtml(desc: Desc | undefined, options: RenderOptions = {}): string {
  if (!desc?.template) return '';
  const level = options.level ?? 'max';
  const text = (value: string) => escapeHtml(value).replace(/\n/g, '<br>');
  const term = (found: Term | undefined, className: string, label: string) => {
    const color = found?.color && /^[a-z]+$/.test(found.color) ? ` data-c="${found.color}"` : '';
    const tip = found?.key ? ` data-kw="${escapeHtml(found.key)}" tabindex="0"` : '';
    return `<span class="${className}"${tip}${color}>${text(label)}</span>`;
  };
  const walk = (nodes: DescNode[]): string =>
    nodes
      .map((node) => {
        switch (node.t) {
          case 'text':
            return text(node.v);
          case 'val': {
            const view = viewValue(node, desc, level, options.maxLevel);
            if (!view) return text(`[${node.raw}]`);
            const kind = node.type ? ` dv-${escapeHtml(node.type.toLowerCase().replace(/[^a-z]/g, ''))}` : '';
            const stat = view.stat ? `<span class="dv-stat"> ${escapeHtml(view.stat)}</span>` : '';
            if (view.text === '') {
              return `<span class="dv dv-scaled" title="Scales with your Keeper Level">scaled</span>`;
            }
            const levels = view.values.length > 1 ? ` data-v="${escapeHtml(view.values.join('|'))}" data-s="${escapeHtml(view.suffix)}"` : '';
            const marker = view.scales ? '<span class="dv-note" title="Base value. Scales further in Primordia realms.">*</span>' : '';
            return `<span class="dv${kind}"${levels}>${escapeHtml(view.text + view.suffix)}</span>${marker}${stat}`;
          }
          case 'kw': {
            if (!options.term) return `<span class="kw" data-kw="${escapeHtml(keywordId(node.name))}" tabindex="0">${text(node.name)}</span>`;
            return term(options.term('kw', node.name), 'kw', node.name);
          }
          case 'ref': {
            const found = options.term?.(node.kind, node.label, node.id);
            if (found?.key) return term(found, 'kw ref', node.label);
            return `<span class="ref" data-ref="${escapeHtml(node.kind)}">${text(node.label)}</span>`;
          }
          case 'plural': {
            const view = node.of?.t === 'val' ? viewValue(node.of, desc, level, options.maxLevel) : undefined;
            return text(view && Number(view.text) === 1 ? node.one : node.many);
          }
          case 'clause':
            return `<span class="clause">${walk(node.children)}</span>`;
          case 'em':
            return `<em>${walk(node.children)}</em>`;
          case 'strong':
            return `<strong>${walk(node.children)}</strong>`;
          default:
            return '';
        }
      })
      .join('');
  return walk(parseTemplate(desc.template));
}

/** Names of the keywords a description mentions, in order of first appearance. */
export function keywordsIn(desc: Desc | undefined): string[] {
  if (!desc?.template) return [];
  const names: string[] = [];
  const walk = (nodes: DescNode[]) => {
    for (const node of nodes) {
      if (node.t === 'kw' && !names.includes(node.name)) names.push(node.name);
      if (node.t === 'val' && node.type && /^[A-Z]/.test(node.type) && node.raw.startsWith('{') && !names.includes(node.type)) {
        names.push(node.type);
      }
      if ('children' in node) walk(node.children);
      if (node.t === 'plural' && node.of) walk([node.of]);
    }
  };
  walk(parseTemplate(desc.template));
  return names;
}

/** The number of selectable levels in a description (1 when nothing scales). */
export function levelCount(desc: Desc | undefined, maxLevel?: number): number {
  if (!desc?.args) return 1;
  return Math.max(1, ...Object.values(desc.args).map((arg) => argValues(arg, maxLevel).length));
}
