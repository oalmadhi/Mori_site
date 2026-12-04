// Where the site is served from. The publish workflow passes both values from GitHub Pages, so a renamed
// repository or a custom domain needs no code change. The defaults are for local work and plain checks.
const given = process.env.SITE_URL || undefined;

export const SITE_URL = given ?? 'https://oalmadhi.github.io';
/** Path the site lives under, without a trailing slash: "/Mori_site", or "" on a domain of its own. */
export const BASE_PATH = (given ? process.env.BASE_PATH || '' : process.env.BASE_PATH || '/Mori_site').replace(/\/+$/, '');
