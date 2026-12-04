#!/usr/bin/env node
/**
 * Checks every internal link, image and in-page anchor of the built site.
 *
 *   npm run build && node scripts/check-links.mjs
 *
 * The pages are generated from data, so a renamed Awakener or a removed guide can leave a dead link behind
 * without any code changing. This catches that before a deploy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib/load.mjs';
import { BASE_PATH as BASE } from './lib/site-address.mjs';

const DIST = path.join(ROOT, 'dist');
if (!fs.existsSync(DIST)) {
  console.error('No dist folder: run "npm run build" first.');
  process.exit(1);
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : [file];
  });
}

const files = walk(DIST);
const pages = files.filter((file) => file.endsWith('.html'));
const existing = new Set(files.map((file) => `/${path.relative(DIST, file).split(path.sep).join('/')}`));

/** Anchor targets of a page: element ids, plus tab names (tabs are switched by a script, not by an id). */
const anchorCache = new Map();
function anchorsOf(file) {
  let anchors = anchorCache.get(file);
  if (!anchors) {
    const html = fs.readFileSync(file, 'utf8');
    anchors = new Set();
    for (const match of html.matchAll(/\s(?:id|data-tab|data-tab-panel)="([^"]+)"/g)) anchors.add(match[1]);
    anchorCache.set(file, anchors);
  }
  return anchors;
}

const decode = (value) => value.replace(/&amp;/g, '&').replace(/&#38;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'");
const problems = [];
let checked = 0;

for (const page of pages) {
  const html = fs.readFileSync(page, 'utf8');
  const from = `/${path.relative(DIST, page).split(path.sep).join('/')}`.replace(/index\.html$/, '');
  const seen = new Set();
  for (const match of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    const raw = decode(match[1]);
    if (seen.has(raw)) continue;
    seen.add(raw);
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(raw)) continue; // external, mailto, data
    checked += 1;

    const [beforeHash, hash = ''] = raw.split('#');
    const target = beforeHash.split('?')[0];
    let file = page;
    if (target !== '') {
      if (!target.startsWith('/')) {
        problems.push(`${from}: relative link "${raw}" (use a path from the site root)`);
        continue;
      }
      if (target !== BASE && !target.startsWith(`${BASE}/`)) {
        problems.push(`${from}: "${raw}" is outside the site base ${BASE}/`);
        continue;
      }
      const inner = target.slice(BASE.length) || '/';
      const wanted = inner.endsWith('/') ? `${inner}index.html` : inner;
      if (!existing.has(wanted)) {
        problems.push(`${from}: "${raw}" does not exist`);
        continue;
      }
      file = path.join(DIST, wanted);
    }
    if (hash && file.endsWith('.html') && !anchorsOf(file).has(decodeURIComponent(hash))) {
      problems.push(`${from}: "${raw}" points at an anchor that is not on the page`);
    }
  }
}

if (problems.length) {
  console.error(`${problems.length} broken link${problems.length === 1 ? '' : 's'}:\n${problems.slice(0, 40).map((line) => `  - ${line}`).join('\n')}`);
  if (problems.length > 40) console.error(`  ...and ${problems.length - 40} more`);
  process.exit(1);
}
console.log(`Links: ${checked} internal links and assets on ${pages.length} pages, all resolve.`);
