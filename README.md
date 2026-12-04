# Mori Guide

An unofficial, free guide site for the card game **Morimens**: every Awakener and Wheel of Destiny, a tier list per game
mode, meta team comps with setup steps, auto-battle comps and a line-up builder that explains its picks.

"Mori Guide" is a working title. Change it in `src/site.config.ts`.

## How it works

| Layer | Where | Updated by |
| --- | --- | --- |
| Game facts (kits, wheels, covenants, posses, D-Tide seasons, banners) | `src/data/game/` | The "Update game data" workflow, four times a day, from [SKeyDB](https://github.com/dansa/SKeyDB) open data |
| Official news headlines | `src/data/game/news.json` | The same workflow, from the Steam Web API. Headline, date and link only |
| Our analysis (profiles, ratings, comps, mode notes, guides) | `src/data/knowledge/`, `src/content/guides/` | People, through the weekly review |
| Recommendation engine | `src/engine/` | Code, covered by tests |
| Site | `src/pages/`, `src/components/` | Astro static build, published to GitHub Pages |

Facts update automatically. Opinions never do: when the game changes a kit, the page says our rating is being
re-checked, and a short weekly issue lists what needs a decision.

## Commands

```bash
npm install
npm run dev          # local site at http://localhost:4321/Mori_site/
npm run verify       # validate data, run tests, type-check, build, check links
npm run sync         # pull game data from a SKeyDB checkout (see below)
npm run sync:news    # pull the latest official headlines from the Steam Web API
npm run review       # what changed in the game since the last editorial review
npm run recommend -- mouchette --mode endgame   # ask the engine from a terminal
```

`npm run sync` reads a local SKeyDB checkout. Point it at one with `--source <dir>` or the `SKEYDB_DIR` variable:

```bash
git clone --depth 1 https://github.com/dansa/SKeyDB .cache/skeydb
npm run sync
npm run calibrate
```

## Publishing

Switch on GitHub Pages once: repository **Settings**, **Pages**, **Source: GitHub Actions**. From then on the site is
rebuilt and published on every push to the default branch and after every data update. Until Pages is on, the workflows
only build and check.

## Documentation

- `docs/PLAN.md`: product plan, sources, how updates and recommendations work.
- `docs/REVIEW.md`: the weekly review routine for ratings, write-ups and comps.
- `CLAUDE.md`: conventions for contributors and AI assistants.

## Licenses and credits

- Code: MIT (`LICENSE`).
- Data: CC BY-NC-SA 4.0 (`DATA-LICENSE.md`). Contains SKeyDB community data/content for Morimens, created by dansa and
  SKeyDB contributors: https://github.com/dansa/SKeyDB
- Game art and text: owned by B.I.A.V. Studio, Qookka Games and their licensors (`ASSET-NOTICE.md`).
- Ratings and team advice are our own synthesis. The sources we read are credited on the site's "Sources & method" page.

This project is non-commercial: no ads, no paywalls, no tracking.
