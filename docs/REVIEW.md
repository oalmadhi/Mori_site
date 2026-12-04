# The weekly review

Facts on the site update on their own. Opinions do not. This is the routine that keeps the opinions honest, written so
that either a person or an AI assistant can follow it. It should take one sitting.

The owner approves the result. Nothing in this routine publishes on its own: it ends in a pull request with a short
summary, and merging that pull request is the approval.

## 1. See what needs a look

```bash
npm install
npm run review
```

The report has three parts. "Needs a decision" is the work list:

- **New Awakeners**: in the database and builder already, with roles estimated from their cards. They need a profile, a
  rating, and a decision on whether a meta comp should include them.
- **Kits changed since the last review**: their ratings, write-ups and the comps that use them may be out of date.
- **The game version moved**: read the official patch notes for rule or mode changes.
- **Anything else**: low-rated comps, entries that point at something upstream removed, and so on.

If the list is empty, stop here. There is nothing to do.

## 2. Read before you write

For every Awakener on the list, read the full kit first:

```bash
node scripts/dump-kits.mjs <slug>          # every card, talent and enlighten as plain text
npm run recommend -- <slug> --mode endgame # what the engine pairs them with, and why
```

Then check what the community thinks. These are references, not sources to copy:

| Source | Use it for |
| --- | --- |
| Official patch notes on Steam (`https://store.steampowered.com/news/app/3052450`) | What changed, new modes, rule changes. The only source for "confirmed". |
| Mythag Library (`https://mythag.net/handbook/`) | How strong players rate a unit, and which teams they actually run |
| Kaiden.gg (`https://www.kaiden.gg/morimens/`) | A second opinion on tiers, events and raid notes |
| Morimens Wiki on Fandom | Background on modes and terms |

Rules, in short (the long version is in `CLAUDE.md`): write in our own words, never copy text, tables or lists, never
store another site's per-character data. We keep only our blended result. If sources disagree, say so with
`"confidence": "low"`. If nothing confirms a claim, leave it out or say it is not confirmed.

## 3. Make the changes

All of it lives in `src/data/knowledge/`.

**`ratings.json`**: one entry per Awakener.

```json
"slug": {
  "story":   { "carry": { "tier": "A", "at": "E2" }, "support": { "tier": "B" } },
  "endgame": { "carry": { "tier": "S" } },
  "confidence": "medium"
}
```

Tiers are S, A, B, C, D. `carry` rates them as the team's main damage dealer, `support` as anything else. Leave out the
one that does not apply. `at` names the dupe level the rating assumes when sources tie it to one (E0 to E3, OE, AA).
`confidence` is how well our sources agree: high, medium or low.

**`profiles.json`**: one entry per Awakener. Copy the shape of a similar unit. The fields the engine reads are `roles`,
`damage`, `provides`, `wants`, `avoids` (mechanics, strength 1 to 3) and `auto` (1 to 5, with reasons). The fields the
reader sees are `summary`, `playstyle`, `strengths`, `weaknesses`, `teamNote`, `investment`. Mechanic and role names are
listed at the top of `src/engine/types.ts`. Be strict with `provides`: a strength of 3 means the unit is one of the best
sources of that effect in the game. When an effect in `provides` only exists from an Enlighten level, also list it in
`unlocks`, such as `"unlocks": { "vulnerable": "E1" }`. The builder then leaves it out for accounts without dupes and
tells the player which Enlighten adds it.

**`comps.json`**: the curated teams. Change a comp when a member's kit changed enough to matter, add one when a new
damage dealer earns it, and remove one that the engine and the community have both moved past. Damage dealer first,
at most two Realms, and every substitute must also make a legal team. `npm run validate` checks all of that.

A comp explains its plan twice. `howTo` is the plan in full sentences. `flow` is the same plan as three to six cards, drawn
above it with arrows. A `flow` step names a member (`who`), one of that member's cards by its exact name (`card`), a tag
(`goal`: setup, find, charge, stack, protect, buff, debuff, burst or repeat) and one short line of at most 120 characters
(`text`). `{ "posse": true, "goal": ..., "text": ... }` shows the team's Posse instead of a card. Write only the name and
the line: cost, type and art come from the game data. When you change `howTo`, change `flow` to match. The validator
warns when a card name is no longer in the game data, which usually means upstream renamed the card.

**`modes.json` and `src/content/guides/`**: when the patch notes changed a rule or a mode. The guides also name a few
Awakeners by rating or auto score (the free first team, the best permanent picks). Search them for every Awakener whose
rating moved. Update the `updated` date of what you touch.

**`sources.json`**: set `checked` to today for every source you read.

## 4. Check the result

```bash
npm run calibrate   # the builder's 0-100 scale depends on ratings, profiles and comps
npm run verify      # data checks, tests, type-check, build, links
npm run recommend -- <slug> --mode endgame   # does the engine's answer for the changed units look sane?
```

Look at one changed Awakener page and the tier list in `npm run dev`. A rating that moved two tiers deserves a second look.

## 5. Mark it reviewed and ask for approval

```bash
npm run review:mark
```

This records the current kit of every Awakener as reviewed, so the "being re-checked" notes disappear from the pages.
Only run it when every item on the list was handled. If you skipped something on purpose, say so in the summary.

Commit `src/data/knowledge/` (and guides, if they changed) on a new branch and open a pull request titled
`Weekly review: <date>`. The description is the weekly summary for the owner. Keep it short enough to read on a phone:

- What moved and why, one line each. The shape, with made-up content: "Name: A to S for D-Tide. The patch doubled her main trigger."
- New Awakeners, one line each: the rating and the one-sentence verdict.
- Comps added, changed or removed.
- Anything you were unsure about, and anything left for next week.

When the pull request is merged, the site rebuilds and publishes within a few minutes, and the weekly review issue
closes itself on its next run.
