// Loads the synced game data and the editorial layer from disk, for Node scripts and tests.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GAME = path.join(ROOT, 'src', 'data', 'game');
const KNOWLEDGE = path.join(ROOT, 'src', 'data', 'knowledge');

export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
export const game = (name) => readJson(path.join(GAME, name));
export const knowledge = (name) => readJson(path.join(KNOWLEDGE, name));
export const hasKnowledge = (name) => fs.existsSync(path.join(KNOWLEDGE, name));

/** Every awakener's full record, in the order of the list file. */
export function awakenerDetails() {
  return game('awakeners.json').map((item) => readJson(path.join(GAME, 'awakeners', `${item.slug}.json`)));
}

/** Curated comps contribute "proven together" pairings to the engine. */
export function compPairs(comps) {
  const pairs = [];
  const seen = new Set();
  for (const comp of comps) {
    const slugs = comp.members.map((member) => member.slug);
    for (let i = 0; i < slugs.length; i += 1) {
      for (let j = i + 1; j < slugs.length; j += 1) {
        const key = [slugs[i], slugs[j]].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        pairs.push({ a: slugs[i], b: slugs[j], bonus: 1.5, why: 'Proven together in our meta comps' });
      }
    }
  }
  return pairs;
}

/** Everything `buildEngineData` needs. Pass `calibrated: false` to leave out the fit calibration table. */
export function engineSources({ calibrated = true } = {}) {
  const rules = knowledge('rules.json');
  const comps = hasKnowledge('comps.json') ? knowledge('comps.json') : [];
  return {
    version: game('meta.json').gameDataVersion,
    awakeners: awakenerDetails(),
    wheels: game('wheels.json'),
    covenants: game('covenants.json'),
    posses: game('posses.json'),
    profiles: knowledge('profiles.json'),
    ratings: knowledge('ratings.json'),
    rules: { ...rules, pairs: [...rules.pairs, ...compPairs(comps)] },
    nominal: calibrated && hasKnowledge('calibration.json') ? knowledge('calibration.json').nominal : undefined,
  };
}
