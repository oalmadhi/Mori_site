# Mori Guide: working notes

An unofficial, free, non-commercial guide site for the card game Morimens. Static Astro site, deployed to GitHub Pages.
Read `docs/PLAN.md` for the product plan and `docs/REVIEW.md` before touching ratings, write-ups or comps.

## Commands

```bash
npm run dev          # local site at http://localhost:4321/Mori_site/
npm run verify       # validate data, run tests, type-check, build, check links. Run before every commit.
npm run validate     # data checks only. Errors block a deploy, warnings are the review list.
npm run sync -- --source <SKeyDB checkout>   # pull game facts (the workflow does this four times a day)
npm run sync:news    # pull official headlines from the Steam Web API (the same workflow does this)
npm run calibrate    # refresh the 0-100 "fit" scale. Run after changing ratings, profiles, comps or engine weights.
npm run review       # what changed in the game since the last editorial review
npm run review:mark  # record that every opinion was checked against today's data
npm run recommend -- <slug> [--mode story|farm|endgame|boss] [--auto] [--free]   # ask the engine from a terminal
```

Node 22 or newer. Scripts import the engine's TypeScript directly, so engine files use explicit `.ts` import paths and must
not depend on `import.meta.env` or any framework.

## Where things live

| Path | What | Who changes it |
| --- | --- | --- |
| `src/data/game/`, `public/assets/game/` | Game facts and images, converted from SKeyDB | Only `scripts/sync-skeydb.mjs`. Never edit by hand. |
| `src/data/game/news.json` | Official headlines (title, date, link) from the Steam Web API | Only `scripts/sync-news.mjs` |
| `src/data/knowledge/` | Our analysis: `profiles.json`, `ratings.json`, `comps.json`, `modes.json`, `rules.json`, `glossary.json`, `sources.json` | People, through review |
| `src/data/knowledge/calibration.json`, `reviewed.json` | Written by `npm run calibrate` and `npm run review:mark` | Scripts only |
| `src/content/guides/*.md` | Written guides | People |
| `src/engine/` | Recommendation engine (pure TypeScript, tested) | Code changes with tests |
| `src/lib/` | Typed data access and build-time helpers | Code |
| `src/pages/`, `src/components/` | Astro pages. The builder is a React island in `src/components/builder/` | Code |
| `scripts/` | Sync, validation, calibration, review and link checks | Code |
| `.github/workflows/` | `site.yml` (check and publish), `update-data.yml` (facts, four times a day), `weekly-review.yml` | Code |

## Rules that are not negotiable

1. **Facts and opinions stay apart.** Facts come from the sync and publish on their own. Opinions (tiers, write-ups, comps,
   mode notes, guides) change only through a reviewed commit. Never "fix" a fact by editing `src/data/game`.
2. **Our own words, our own synthesis.** Mythag Library and Kaiden.gg are all-rights-reserved references. Read them to check
   a claim. Never copy their text, tables, tier placements as a dataset, or team lists. Store only our blended result.
   SKeyDB data is CC BY-NC-SA 4.0 and must keep its attribution (`DATA-LICENSE.md`).
3. **Say what is not known.** Do not invent numbers, dates, unlock conditions or card effects. Auto-battle scores are
   estimates from reading kits and every page that shows them says so. If official notes do not confirm something, the
   site says "not confirmed".
4. **Upstream data is untrusted input.** The sync never runs upstream code, refuses unsafe ids and paths, and re-checks
   every image. All upstream text is escaped before it reaches a page (`src/lib/describe.ts`). Keep it that way.
5. **Non-commercial.** No ads, no tracking, no paywalls, no affiliate links. The data license depends on it.
6. **A new Awakener must never break the site.** The engine estimates a profile from the cards (`src/engine/derive.ts`)
   until a person writes one. Missing write-ups are validator warnings, not errors.

## Writing style for anything a player reads

- The reader finds the game hard and has little time. Lead with what to do. Short sentences, plain words, second person.
- No hype words, no filler openers, no rhetorical questions. No semicolons, em dashes or en dashes in site copy.
- Use the game's terms with the game's capitals: Awakener, Wheel of Destiny (wheel), Covenant, Posse, Keyflare, Aliemus,
  Arithmetica, Rouse, Exalt, Enlighten, Realm. Write "D-Tide (D-Effect Zone)" the first time, then "D-Tide".
- Links inside data and guides are site-relative and start with a slash (`/awakeners/ramona/`). The build adds the base path.

## Common jobs

- **"Do the weekly review"**: follow `docs/REVIEW.md` step by step.
- **"The automatic update failed"**: read the open issue and the failed run's log. Typical causes: SKeyDB changed its export
  format (fix `scripts/sync-skeydb.mjs`), or it renamed something our analysis points at (fix the entry in
  `src/data/knowledge`). Run `npm run verify`, commit, and the next scheduled run picks up from there.
- **Rename the site**: change `SITE.name` in `src/site.config.ts`.
- **Tune recommendations**: weights live in `TUNING` and `MODES` in `src/engine/score.ts`. Change, run `npm run calibrate`,
  then `npm test`. The About page prints the weights from the code, so it stays in step.

## Git

Commit with explicit paths. Do not open a pull request unless the owner asks for one. The weekly review is the exception
written into `docs/REVIEW.md`: it ends in a pull request because the owner approves opinion changes by merging it.
