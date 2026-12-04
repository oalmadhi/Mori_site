// Prints the engine's answer for one or more awakeners. Handy for checking recommendations from a terminal.
// Usage: node scripts/recommend.mjs <slug> [slug ...] [--mode story|farm|endgame|boss] [--auto] [--astral] [--invested] [--carry slug] [--any-carry] [--free] [--brief]
import { engineSources } from './lib/load.mjs';
import { assignGear, buildEngineData, defaultLead, findTeams } from '../src/engine/index.ts';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const locked = args.filter((arg, index) => !arg.startsWith('--') && !['--mode', '--carry'].includes(args[index - 1]));
if (!locked.length) {
  console.error('Usage: node scripts/recommend.mjs <slug> [slug ...] [--mode story|farm|endgame|boss] [--auto] [--astral] [--invested] [--carry slug]');
  process.exit(1);
}
const mode = value('mode') ?? 'story';
const ctx = {
  mode,
  auto: flag('auto'),
  ruleset: flag('astral') || mode === 'endgame' || mode === 'boss' ? 'astral' : 'faded',
  invest: flag('invested') ? 'high' : 'low',
};
const data = buildEngineData(engineSources());
const started = performance.now();
const FREE = new Set(['PERMANENT', 'WELFARE']);
const pool = flag('free') ? data.units.filter((unit) => FREE.has(unit.availability) || locked.includes(unit.slug)).map((unit) => unit.slug) : undefined;
const carry = value('carry') ?? (flag('any-carry') ? undefined : defaultLead(data, locked, ctx));
const result = findTeams(data, { locked, ctx, carry, pool, limit: 3 });
const ms = Math.round(performance.now() - started);
if (result.problem) {
  console.error(result.problem);
  process.exit(1);
}
const name = (slug) => data.units.find((unit) => unit.slug === slug)?.name ?? slug;
const wheel = (id) => data.wheels.find((item) => item.id === id)?.name ?? id;
console.log(`${result.evaluated} teams scored in ${ms} ms  [${JSON.stringify(ctx)}]\n`);
for (const team of result.teams) {
  console.log(`Fit ${team.fit}  score ${team.score.toFixed(1)}  ${team.members.map((slug) => (slug === team.carry ? `*${name(slug)}*` : name(slug))).join(' + ')}  (${team.breakdown.realm.label})`);
  console.log(`  ${team.breakdown.parts.map((part) => `${part.label} ${part.value.toFixed(1)}/${part.max}`).join(' | ')}`);
  console.log(`  ${team.breakdown.needs.map((need) => `${need.label} ${Math.round(need.level * 100)}%`).join(' | ')}  auto ${team.breakdown.auto}`);
  if (flag('brief')) continue;
  for (const slug of team.members) console.log(`    ${name(slug)}: ${team.breakdown.reasons[slug].join('; ')}`);
  for (const warning of team.breakdown.warnings) console.log(`  ! ${warning}`);
  const gear = assignGear(data, team, { ctx });
  for (const member of gear.members) {
    const covenant = data.covenants.find((item) => item.id === member.covenant?.id)?.name ?? '-';
    console.log(`    gear ${name(member.slug)} [${member.job}] ${member.wheels.map((pick) => wheel(pick.id)).join(' + ')} | ${covenant}${member.budget.length ? ` | budget: ${member.budget.map((pick) => wheel(pick.id)).join(' + ')}` : ''}`);
  }
  console.log(`    posse ${data.posses.find((item) => item.id === gear.posse?.id)?.name} (${gear.posse?.why}); alts ${gear.posseAlts.map((pick) => data.posses.find((item) => item.id === pick.id)?.name).join(', ')}`);
  console.log(`    keyflare: ${gear.keyflare.text}`);
  for (const note of gear.notes) console.log(`    note: ${note}`);
  console.log('');
}
if (flag('brief')) process.exit(0);
console.log('Best partners:');
for (const partner of result.partners.slice(0, 12)) {
  console.log(`  ${name(partner.slug).padEnd(18)} fit ${partner.fit}  (-${partner.gap.toFixed(1)})  ${partner.reasons.join('; ')}`);
}
