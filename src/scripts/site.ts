/**
 * Small progressive enhancements shared by every page:
 * mobile navigation, site search, keyword tooltips and level pickers.
 */
const base = (document.body.dataset.base ?? '/').replace(/\/+$/, '');

/* ---------- Mobile navigation ---------- */
const sidebar = document.getElementById('sidebar');
const backdrop = document.getElementById('nav-backdrop');
const toggle = document.getElementById('nav-toggle');

function setNav(open: boolean) {
  if (!sidebar || !backdrop || !toggle) return;
  sidebar.toggleAttribute('data-open', open);
  backdrop.classList.toggle('hidden', !open);
  toggle.setAttribute('aria-expanded', String(open));
}
toggle?.addEventListener('click', () => setNav(!sidebar?.hasAttribute('data-open')));
backdrop?.addEventListener('click', () => setNav(false));

/* ---------- Search ---------- */
interface SearchEntry {
  t: string; // title
  u: string; // url
  k: string; // kind
  s?: string; // subtitle
  i?: string; // image
  a?: string; // extra match text (aliases)
}

const dialog = document.getElementById('search-dialog') as HTMLDialogElement | null;
const input = document.getElementById('search-input') as HTMLInputElement | null;
const results = document.getElementById('search-results');
const empty = document.getElementById('search-empty');
let index: SearchEntry[] | undefined;
let active = 0;

async function loadIndex(): Promise<SearchEntry[]> {
  if (!index) {
    const response = await fetch(`${base}/search.json`);
    index = (await response.json()) as SearchEntry[];
  }
  return index;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function score(entry: SearchEntry, query: string): number {
  const title = normalize(entry.t);
  if (title === query) return 100;
  if (title.startsWith(query)) return 80;
  if (title.split(' ').some((word) => word.startsWith(query))) return 60;
  if (title.includes(query)) return 40;
  const extra = normalize(`${entry.a ?? ''} ${entry.s ?? ''}`);
  if (extra.includes(query)) return 15;
  return 0;
}

const KIND_ORDER = ['Page', 'Awakener', 'Comp', 'Mode', 'Guide', 'Wheel', 'Covenant', 'Posse', 'Term'];

function renderResults(entries: SearchEntry[]) {
  if (!results || !empty) return;
  results.replaceChildren();
  empty.hidden = entries.length > 0;
  entries.forEach((entry, position) => {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = `${base}${entry.u}`;
    link.setAttribute('role', 'option');
    link.className =
      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-panel-2 aria-selected:bg-panel-3 aria-selected:text-accent-strong';
    link.setAttribute('aria-selected', String(position === active));
    if (entry.i) {
      const image = document.createElement('img');
      image.src = `${base}/${entry.i}`;
      image.alt = '';
      image.width = 32;
      image.height = 32;
      image.loading = 'lazy';
      image.className = 'h-8 w-8 flex-none rounded-md object-cover';
      link.append(image);
    }
    const text = document.createElement('span');
    text.className = 'min-w-0 flex-1';
    const title = document.createElement('span');
    title.className = 'block truncate font-semibold';
    title.textContent = entry.t;
    text.append(title);
    if (entry.s) {
      const subtitle = document.createElement('span');
      subtitle.className = 'block truncate text-xs text-faint';
      subtitle.textContent = entry.s;
      text.append(subtitle);
    }
    const kind = document.createElement('span');
    kind.className = 'chip flex-none';
    kind.textContent = entry.k;
    link.append(text, kind);
    item.append(link);
    results.append(item);
  });
}

async function runSearch() {
  if (!input || !empty) return;
  const query = normalize(input.value);
  active = 0;
  if (!query) {
    renderResults([]);
    empty.textContent = 'Start typing to search the whole site.';
    empty.hidden = false;
    return;
  }
  const entries = await loadIndex();
  const ranked = entries
    .map((entry) => ({ entry, rank: score(entry, query) }))
    .filter((row) => row.rank > 0)
    .sort((a, b) => b.rank - a.rank || KIND_ORDER.indexOf(a.entry.k) - KIND_ORDER.indexOf(b.entry.k) || a.entry.t.localeCompare(b.entry.t))
    .slice(0, 30)
    .map((row) => row.entry);
  renderResults(ranked);
  if (ranked.length === 0) {
    empty.textContent = `No matches for "${input.value}".`;
    empty.hidden = false;
  }
}

function openSearch() {
  if (!dialog || !input) return;
  if (!dialog.open) dialog.showModal();
  input.value = '';
  void runSearch();
  input.focus();
  void loadIndex();
}

document.getElementById('search-open')?.addEventListener('click', openSearch);
document.getElementById('search-close')?.addEventListener('click', () => dialog?.close());
dialog?.addEventListener('click', (event) => {
  if (event.target === dialog) dialog.close();
});
input?.addEventListener('input', () => void runSearch());
input?.addEventListener('keydown', (event) => {
  const options = results ? Array.from(results.querySelectorAll<HTMLAnchorElement>('a')) : [];
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (options.length === 0) return;
    active = (active + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
    options.forEach((option, position) => option.setAttribute('aria-selected', String(position === active)));
    options[active]?.scrollIntoView({ block: 'nearest' });
  } else if (event.key === 'Enter') {
    const target = options[active];
    if (target) window.location.href = target.href;
  }
});
document.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement | null;
  const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
  if ((event.key === '/' && !typing) || (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey))) {
    event.preventDefault();
    openSearch();
  }
});

/* ---------- Keyword tooltips ---------- */
interface KeywordEntry {
  n: string;
  d: string;
  /** Colour family, as the game prints the word. */
  c?: string;
}
let keywordData: Record<string, KeywordEntry> | undefined;
let keywordLoad: Promise<Record<string, KeywordEntry>> | undefined;
let tip: HTMLDivElement | undefined;
let tipOwner: HTMLElement | undefined;
/** When the current tooltip was asked for. A tap fires hover, focus and click in a row: only the first counts. */
let tipAskedAt = 0;

function loadKeywords(): Promise<Record<string, KeywordEntry>> {
  keywordLoad ??= fetch(`${base}/data/keywords.json`)
    .then((response) => response.json() as Promise<Record<string, KeywordEntry>>)
    .then((data) => (keywordData = data));
  return keywordLoad;
}

function hideTip() {
  tip?.remove();
  tip = undefined;
  tipOwner = undefined;
}

async function showTip(element: HTMLElement) {
  const id = element.dataset.kw;
  if (!id) return;
  tipOwner = element;
  tipAskedAt = performance.now();
  const data = keywordData ?? (await loadKeywords());
  if (tipOwner !== element) return;
  const entry = data[id];
  if (!entry) return;
  tip?.remove();
  tip = document.createElement('div');
  tip.className = 'kw-tip';
  tip.setAttribute('role', 'tooltip');
  const title = document.createElement('strong');
  title.textContent = entry.n;
  if (entry.c && /^[a-z]+$/.test(entry.c)) title.dataset.c = entry.c;
  tip.append(title, document.createTextNode(entry.d));
  document.body.append(tip);
  const rect = element.getBoundingClientRect();
  const width = tip.offsetWidth;
  const height = tip.offsetHeight;
  let left = rect.left + window.scrollX;
  left = Math.max(window.scrollX + 12, Math.min(left, window.scrollX + document.documentElement.clientWidth - width - 12));
  let top = rect.bottom + window.scrollY + 8;
  if (rect.bottom + height + 16 > window.innerHeight && rect.top > height + 16) top = rect.top + window.scrollY - height - 8;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

function keywordTarget(event: Event): HTMLElement | null {
  const target = event.target;
  return target instanceof Element ? target.closest<HTMLElement>('.kw[data-kw]') : null;
}

// On a touch screen a tap also fires made-up mouse events. Taps are handled by the click handler alone,
// so a tooltip opened by a tap stays until the next tap.
let touchedAt = -Infinity;
document.addEventListener(
  'pointerdown',
  (event) => {
    if (event.pointerType !== 'mouse') touchedAt = performance.now();
  },
  true,
);
const afterTouch = () => performance.now() - touchedAt < 1000;
document.addEventListener('mouseover', (event) => {
  const element = keywordTarget(event);
  if (element && element !== tipOwner && !afterTouch()) void showTip(element);
});
document.addEventListener('mouseout', (event) => {
  const element = keywordTarget(event);
  if (element && element === tipOwner && !afterTouch()) hideTip();
});
document.addEventListener('focusin', (event) => {
  const element = keywordTarget(event);
  if (element) void showTip(element);
});
document.addEventListener('focusout', (event) => {
  if (keywordTarget(event)) hideTip();
});
document.addEventListener('click', (event) => {
  const element = keywordTarget(event);
  if (element) {
    if (tipOwner === element && performance.now() - tipAskedAt < 600) return;
    if (tipOwner === element && tip) hideTip();
    else void showTip(element);
  } else if (tip) {
    // Anywhere else closes it, the tooltip itself included: on a phone it can cover the next word.
    hideTip();
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') hideTip();
});
// A tooltip is placed once. When the text under it scrolls, it would point at the wrong word.
document.addEventListener(
  'scroll',
  (event) => {
    // Only a scrolling box around the word counts. The page itself scrolls the tooltip along.
    if (tip && tipOwner && event.target instanceof Element && event.target.contains(tipOwner)) hideTip();
  },
  { capture: true, passive: true },
);

/* ---------- Card flow: show a card's text on the card ----------
 * <li data-flow-step> <button data-flow-open aria-controls> ... <div class="flow-desc" hidden> <button data-flow-close>
 * The builder draws the same markup from React and keeps its own state, without these attributes.
 */
function setFlowOpen(step: HTMLElement, open: boolean) {
  const card = step.querySelector<HTMLElement>('[data-flow-open]');
  const panel = step.querySelector<HTMLElement>('.flow-desc');
  if (!card || !panel) return;
  step.toggleAttribute('data-open', open);
  panel.hidden = !open;
  card.setAttribute('aria-expanded', String(open));
}
document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const opener = target?.closest<HTMLElement>('[data-flow-open]');
  const closer = target?.closest<HTMLElement>('[data-flow-close]');
  const step = (opener ?? closer)?.closest<HTMLElement>('[data-flow-step]');
  if (!step) return;
  setFlowOpen(step, opener ? !step.hasAttribute('data-open') : false);
  if (closer) step.querySelector<HTMLElement>('[data-flow-open]')?.focus();
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !(event.target instanceof Element)) return;
  const step = event.target.closest<HTMLElement>('[data-flow-step][data-open]');
  if (!step) return;
  setFlowOpen(step, false);
  step.querySelector<HTMLElement>('[data-flow-open]')?.focus();
});

/* ---------- Level pickers ----------
 * <div data-levels> ... <button data-level="0"> ... <span class="dv" data-v="10|12|14" data-s="%">
 */
function applyLevel(group: HTMLElement, level: number) {
  group.querySelectorAll<HTMLElement>('.dv[data-v]').forEach((value) => {
    const values = (value.dataset.v ?? '').split('|');
    const picked = values[Math.min(level, values.length - 1)] ?? '';
    value.textContent = `${picked}${value.dataset.s ?? ''}`;
  });
  group.querySelectorAll<HTMLButtonElement>('button[data-level]').forEach((button) => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.level) === level));
  });
}

document.addEventListener('click', (event) => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-level]') : null;
  const group = button?.closest<HTMLElement>('[data-levels]');
  if (button && group) applyLevel(group, Number(button.dataset.level));
});

/* ---------- Copy buttons: <button data-copy="text"> ---------- */
document.addEventListener('click', async (event) => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-copy]') : null;
  if (!button) return;
  const label = button.querySelector<HTMLElement>('[data-copy-label]') ?? button;
  const original = label.textContent;
  try {
    await navigator.clipboard.writeText(button.dataset.copy ?? '');
    label.textContent = 'Copied';
  } catch {
    label.textContent = 'Copy failed';
  }
  window.setTimeout(() => {
    label.textContent = original;
  }, 1600);
});

/* ---------- Tabs: <div data-tabs> <button data-tab="story"> ... <section data-tab-panel="story"> ---------- */
function showTab(root: HTMLElement, id: string, updateHash: boolean) {
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-tab]'));
  if (!buttons.some((button) => button.dataset.tab === id)) return;
  for (const button of buttons) {
    const on = button.dataset.tab === id;
    button.setAttribute('aria-selected', String(on));
    button.tabIndex = on ? 0 : -1;
  }
  root.querySelectorAll<HTMLElement>('[data-tab-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.tabPanel !== id;
  });
  if (updateHash) window.history.replaceState(null, '', `#${id}`);
}

document.querySelectorAll<HTMLElement>('[data-tabs]').forEach((root) => {
  const fromHash = window.location.hash.slice(1);
  if (fromHash) showTab(root, fromHash, false);
  root.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-tab]') : null;
    if (button?.dataset.tab) showTab(root, button.dataset.tab, true);
  });
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-tab]'));
    const index = buttons.findIndex((button) => button.getAttribute('aria-selected') === 'true');
    if (index < 0 || !(event.target instanceof Element) || !event.target.closest('button[data-tab]')) return;
    const next = buttons[(index + (event.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
    if (next?.dataset.tab) {
      showTab(root, next.dataset.tab, true);
      next.focus();
    }
  });
});
window.addEventListener('hashchange', () => {
  const id = window.location.hash.slice(1);
  if (id) document.querySelectorAll<HTMLElement>('[data-tabs]').forEach((root) => showTab(root, id, false));
});

/* ---------- Time-limited blocks: <li data-until="2026-12-07T00:59:58Z"> hides itself once that time has passed ---------- */
document.querySelectorAll<HTMLElement>('[data-until]').forEach((element) => {
  const end = Date.parse(element.dataset.until ?? '');
  if (!Number.isNaN(end) && end < Date.now()) element.hidden = true;
});
