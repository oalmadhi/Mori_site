/** Helpers that keep every link and asset correct under the GitHub Pages base path. */
const BASE = import.meta.env.BASE_URL.replace(/\/+$/, '');

/** Link to a page on this site. Pass paths like `/awakeners/` or `/awakeners/thais/`. */
export function href(path = '/'): string {
  if (/^(https?:)?\/\//.test(path) || path.startsWith('#') || path.startsWith('mailto:')) return path;
  const [pathname = '/', hash = ''] = path.split('#');
  const [route = '/', query = ''] = pathname.split('?');
  let clean = route.startsWith('/') ? route : `/${route}`;
  if (!clean.endsWith('/') && !/\.[a-z0-9]+$/i.test(clean)) clean += '/';
  return `${BASE}${clean}${query ? `?${query}` : ''}${hash ? `#${hash}` : ''}`;
}

/** URL of a file under `public/`, given a path relative to it (for example `assets/game/realms/chaos.webp`). */
export function asset(path: string | undefined): string | undefined {
  if (!path) return undefined;
  return `${BASE}/${path.replace(/^\/+/, '')}`;
}

/** True when `current` is the page at `path`, or sits below it. */
export function isActive(current: string, path: string): boolean {
  const here = current.replace(/\/+$/, '') || '/';
  const target = href(path).replace(/\/+$/, '') || '/';
  if (target === (BASE || '/')) return here === target;
  return here === target || here.startsWith(`${target}/`);
}
