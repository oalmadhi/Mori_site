/**
 * Generic client-side filter for card grids.
 *
 *   <section data-filter-root>
 *     <input data-filter-text>
 *     <button data-filter-key="realm" data-filter-value="CHAOS" aria-pressed="false">
 *     <select data-filter-key="tag">
 *     <span data-filter-count>
 *     <div data-filter-item data-name="..." data-realm="CHAOS" data-tag="poison bleed">
 *
 * Values chosen under one key are alternatives (OR); different keys must all match (AND).
 * An item attribute may hold several space-separated values.
 */
function setup(root: HTMLElement) {
  const items = Array.from(root.querySelectorAll<HTMLElement>('[data-filter-item]'));
  const text = root.querySelector<HTMLInputElement>('[data-filter-text]');
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-filter-key]'));
  const selects = Array.from(root.querySelectorAll<HTMLSelectElement>('select[data-filter-key]'));
  const count = root.querySelector<HTMLElement>('[data-filter-count]');
  const empty = root.querySelector<HTMLElement>('[data-filter-empty]');
  const reset = root.querySelector<HTMLButtonElement>('[data-filter-reset]');

  function apply() {
    const query = (text?.value ?? '').trim().toLowerCase();
    const wanted = new Map<string, Set<string>>();
    for (const button of buttons) {
      if (button.getAttribute('aria-pressed') !== 'true') continue;
      const key = button.dataset.filterKey as string;
      if (!wanted.has(key)) wanted.set(key, new Set());
      wanted.get(key)?.add(button.dataset.filterValue ?? '');
    }
    for (const select of selects) {
      if (select.value) wanted.set(select.dataset.filterKey as string, new Set([select.value]));
    }
    let shown = 0;
    for (const item of items) {
      let visible = !query || (item.dataset.name ?? '').toLowerCase().includes(query);
      if (visible) {
        for (const [key, values] of wanted) {
          const have = (item.dataset[key] ?? '').split(' ');
          if (!have.some((value) => values.has(value))) {
            visible = false;
            break;
          }
        }
      }
      item.hidden = !visible;
      if (visible) shown += 1;
    }
    if (count) count.textContent = String(shown);
    if (empty) empty.hidden = shown > 0;
    for (const group of root.querySelectorAll<HTMLElement>('[data-filter-group]')) {
      group.hidden = group.querySelectorAll('[data-filter-item]:not([hidden])').length === 0;
    }
  }

  text?.addEventListener('input', apply);
  for (const button of buttons) {
    button.addEventListener('click', () => {
      button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
      apply();
    });
  }
  for (const select of selects) select.addEventListener('change', apply);
  reset?.addEventListener('click', () => {
    if (text) text.value = '';
    for (const button of buttons) button.setAttribute('aria-pressed', 'false');
    for (const select of selects) select.value = '';
    apply();
  });
  apply();
}

document.querySelectorAll<HTMLElement>('[data-filter-root]').forEach(setup);
