#!/usr/bin/env node
/**
 * Print every awakener's kit as plain text (one block per awakener).
 * A reading aid for editors: `node scripts/dump-kits.mjs [slug ...] > kits.txt`
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderText } from '../src/lib/describe.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/game', file), 'utf8'));

const wheels = new Map(read('wheels.json').map((wheel) => [wheel.id, wheel]));
const covenants = new Map(read('covenants.json').map((covenant) => [covenant.id, covenant]));
const posses = new Map(read('posses.json').map((posse) => [posse.id, posse]));
const only = new Set(process.argv.slice(2));

const oneLine = (text) => text.replace(/\s*\n\s*/g, ' / ');

for (const lite of read('awakeners.json')) {
  if (only.size > 0 && !only.has(lite.slug)) continue;
  const a = read(`awakeners/${lite.slug}.json`);
  const lines = [];
  lines.push(`=== ${a.displayName} [slug: ${a.slug}] ${a.realm}${a.isDivine ? ' (divine realm)' : ''} | ${a.type} | ${a.rarity} | ${a.availability} | released ${a.releaseDate ?? '?'}`);
  lines.push(`Tags: ${a.tags.join(', ')}`);
  const stats = a.stats ?? {};
  lines.push(`Base stats: ${Object.entries(stats.base ?? {}).map(([k, v]) => `${k} ${v}`).join(', ')} | Keyflare Regen ${stats.substats?.KeyflareRegen ?? '?'} | Aliemus Regen ${stats.substats?.AliemusRegen ?? '?'}`);
  for (const skill of a.skills) {
    const keywords = skill.keywords?.length ? ` {${skill.keywords.join(', ')}}` : '';
    const cost = skill.cost === undefined ? '' : ` (cost ${skill.cost})`;
    lines.push(`- ${skill.slot}: ${skill.name}${cost}${keywords}: ${oneLine(renderText(skill.desc))}`);
  }
  for (const skill of a.derivedSkills ?? []) {
    const cost = skill.cost === undefined ? '' : ` (cost ${skill.cost})`;
    lines.push(`- Generated card: ${skill.name}${cost}: ${oneLine(renderText(skill.desc))}`);
  }
  for (const talent of a.talents ?? []) {
    if (talent.family === 'gnostic_potential' || talent.family === 'madness_omen') continue;
    lines.push(`- Talent (${talent.family}): ${talent.name}: ${oneLine(renderText(talent.desc, { maxLevel: talent.maxLevel }))}`);
  }
  for (const enlighten of a.enlightens ?? []) {
    lines.push(`- ${enlighten.slot}: ${enlighten.name}: ${oneLine(renderText(enlighten.desc))}`);
  }
  for (const overlay of a.overlays ?? []) {
    lines.push(`- Status/term: ${overlay.name}: ${oneLine(renderText(overlay.desc))}`);
  }
  for (const id of a.signatureWheelIds ?? []) {
    const wheel = wheels.get(id);
    if (wheel) lines.push(`- Signature wheel: ${wheel.name} (${wheel.rarity}, ${wheel.mainstat}): ${oneLine(renderText(wheel.desc))}`);
  }
  for (const id of a.posseIds ?? []) {
    const posse = posses.get(id);
    if (posse) lines.push(`- Own posse: ${posse.name}: ${oneLine(renderText(posse.desc))}`);
  }
  for (const build of a.builds ?? []) {
    const names = (ids) => (ids ?? []).map((id) => wheels.get(id)?.name ?? id).join(', ');
    const wheelText = (build.wheels ?? []).map((entry) => `${entry.tier}: ${names(entry.wheelIds)}`).join(' | ');
    const covenantText = (build.covenantIds ?? []).map((id) => covenants.get(id)?.name ?? id).join(', ');
    lines.push(`- Open-data build "${build.label}": covenants ${covenantText || '-'} || wheels ${wheelText || '-'} || substats ${(build.substatPriority ?? []).map((g) => g.join('/')).join(' > ')}`);
  }
  console.log(lines.join('\n'));
  console.log('');
}
