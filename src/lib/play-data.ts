/** What the line-up builder needs to draw "How to play it" for any team: card kits and the hand-written steps. */
import { buildPlayKit, type CuratedStep, type PlayData } from '../engine/play.ts';
import { compViews } from './comp-data.ts';
import { isPosseStep } from './flow.ts';
import { awakenerDetail, awakeners, posses } from './game.ts';
import { cardHtml } from './terms.ts';

/** Other Awakeners a caption names. Longer names first, so "Doll: Inferno" is not read as "Doll". */
function namedIn(text: string, self: string): string[] {
  let rest = text;
  const found: string[] = [];
  for (const other of [...awakeners].sort((a, b) => b.name.length - a.name.length)) {
    if (!rest.includes(other.name)) continue;
    rest = rest.split(other.name).join(' ');
    if (other.slug !== self) found.push(other.slug);
  }
  return found;
}

const kits: PlayData['kits'] = {};
for (const item of awakeners) {
  const detail = awakenerDetail(item.slug);
  const kit = buildPlayKit(detail);
  for (const card of kit.cards) card.html = cardHtml(detail.skills.find((skill) => skill.id === card.id)?.desc, item.slug) || undefined;
  kits[item.slug] = kit;
}

const posseText: Record<string, string> = {};
for (const posse of posses) {
  const html = cardHtml(posse.desc);
  if (html) posseText[posse.id] = html;
}

const curated: PlayData['curated'] = {};
for (const view of compViews) {
  // The first comp of a damage dealer wins: comps are listed with the main one first.
  if (curated[view.lead] || !view.comp.flow) continue;
  const steps: CuratedStep[] = [];
  for (const step of view.comp.flow) {
    if (isPosseStep(step)) continue;
    steps.push({
      who: step.who,
      card: step.card,
      goal: step.goal,
      text: step.text,
      needs: namedIn(step.text, step.who),
      posse: /\bPosse\b/.test(step.text) ? (view.primary.gear.posse?.id ?? 'none') : undefined,
    });
  }
  curated[view.lead] = steps;
}

export const playData: PlayData = { kits, curated, posses: posseText };
