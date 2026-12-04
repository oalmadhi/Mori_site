/** The engine's data bundle, assembled once per build from game data and the editorial layer. */
import { buildEngineData } from '../engine/data.ts';
import type { EngineData, PairEdge } from '../engine/types.ts';
import { awakenerDetail, awakeners, covenants, meta, posses, wheels } from './game.ts';
import { calibration, comps, profiles, ratings, rules } from './knowledge.ts';

/** Units that appear together in one of our curated comps get a small "proven together" bonus. */
function compPairs(): PairEdge[] {
  const pairs: PairEdge[] = [];
  const seen = new Set<string>();
  for (const comp of comps) {
    const slugs = comp.members.map((member) => member.slug);
    for (let i = 0; i < slugs.length; i += 1) {
      for (let j = i + 1; j < slugs.length; j += 1) {
        const a = slugs[i] as string;
        const b = slugs[j] as string;
        const key = [a, b].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        pairs.push({ a, b, bonus: 1.5, why: 'Proven together in our meta comps' });
      }
    }
  }
  return pairs;
}

export const engineData: EngineData = buildEngineData({
  version: meta.gameDataVersion,
  awakeners: awakeners.map((item) => awakenerDetail(item.slug)),
  wheels,
  covenants,
  posses,
  profiles,
  ratings,
  rules: { ...rules, pairs: [...rules.pairs, ...compPairs()] },
  nominal: calibration.nominal,
});

export const unitBySlug = new Map(engineData.units.map((unit) => [unit.slug, unit]));
