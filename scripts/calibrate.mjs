// Measures the best score any team can reach in each situation (mode, auto on or off, investment).
// The line-up builder divides by these numbers to show a 0-100 "fit", so they must be refreshed when
// ratings, profiles, comps, engine weights or the roster change. The data update workflow runs it after every
// sync that changed something, and `npm run validate` fails when it was made for an older game version.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, engineSources } from './lib/load.mjs';
import { MODE_LIST, bestPossibleScore, buildEngineData, nominalKey } from '../src/engine/index.ts';

const data = buildEngineData(engineSources({ calibrated: false }));
const nominal = {};
const best = {};
const started = performance.now();
for (const mode of MODE_LIST) {
  for (const auto of [false, true]) {
    for (const invest of ['low', 'high']) {
      const ctx = { mode: mode.id, auto, ruleset: mode.id === 'endgame' || mode.id === 'boss' ? 'astral' : 'faded', invest };
      const top = bestPossibleScore(data, ctx);
      nominal[nominalKey(ctx)] = Math.round(top.score * 10) / 10;
      best[nominalKey(ctx)] = `${top.members.join(' + ')} (lead: ${top.carry})`;
    }
  }
}
const file = path.join(ROOT, 'src', 'data', 'knowledge', 'calibration.json');
fs.writeFileSync(file, `${JSON.stringify({ gameDataVersion: data.version, nominal, best }, null, 2)}\n`);
console.log(`calibration: ${Object.keys(nominal).length} situations in ${Math.round(performance.now() - started)} ms`);
for (const [key, value] of Object.entries(nominal)) console.log(`  ${key.padEnd(22)} ${String(value).padStart(6)}  ${best[key]}`);
