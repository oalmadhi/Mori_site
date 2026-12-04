/**
 * Guides are written in Markdown with site-root links such as `/awakeners/xu/`.
 * This adds the site's base path to those links, marks external links, and wraps tables
 * so that a wide table scrolls on a phone instead of stretching the page.
 */
import { href } from './url';

export function prepareGuideHtml(html: string): string {
  return html
    .replace(/(<a\b[^>]*?\bhref=")(\/[^"/][^"]*|\/)(")/g, (_match, before: string, path: string, after: string) => `${before}${href(path)}${after}`)
    .replace(/<a\b([^>]*?\bhref="https?:\/\/[^"]*"[^>]*)>/g, (match, attributes: string) => (/\brel=/.test(attributes) ? match : `<a${attributes} rel="noopener">`))
    .replace(/<table\b/g, '<div class="table-wrap"><table')
    .replace(/<\/table>/g, '</table></div>');
}
