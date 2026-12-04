# Mori Guide

An unofficial, free guide site for the card game **Morimens**: every Awakener and Wheel of Destiny, a tier list per game
mode, meta team comps with setup steps, auto-battle comps and a line-up builder that explains its picks.

"Mori Guide" is a working title. Change it in `src/site.config.ts`.

## How it works

| Layer | Where | Updated by |
| --- | --- | --- |
| Game facts (kits, wheels, covenants, posses, D-Tide seasons, banners) | `src/data/game/` | `npm run sync`, daily, from [SKeyDB](https://github.com/dansa/SKeyDB) open data |
| Editorial layer (profiles, ratings, comps, mode notes) | `src/data/knowledge/` | People. Changes go through review |
| Recommendation engine | `src/engine/` | Code, covered by tests |
| Site | `src/pages/`, `src/components/` | Astro static build, deployed to GitHub Pages |

Facts update automatically. Opinions never do: when the game data changes, affected profiles are flagged for review
instead of being rewritten.

## Commands

```bash
npm install
npm run dev        # local site at http://localhost:4321/Mori_site/
npm run sync       # pull game data from a SKeyDB checkout (see below)
npm run validate   # check data integrity
npm test           # engine tests
npm run build      # static site in dist/
npm run verify     # validate + test + type-check + build
```

`npm run sync` reads a local SKeyDB checkout. Point it at one with `--source <dir>` or the `SKEYDB_DIR` variable:

```bash
git clone --depth 1 https://github.com/dansa/SKeyDB .cache/skeydb
npm run sync
```

## Documentation

- `docs/PLAN.md`: product plan, sources and roadmap.
- `CLAUDE.md`: conventions for contributors and AI assistants.

## Licenses and credits

- Code: MIT (`LICENSE`).
- Data: CC BY-NC-SA 4.0 (`DATA-LICENSE.md`). Contains SKeyDB community data/content for Morimens, created by dansa and
  SKeyDB contributors: https://github.com/dansa/SKeyDB
- Game art and text: owned by B.I.A.V. Studio, Qookka Games and their licensors (`ASSET-NOTICE.md`).
- Ratings and team advice are our own synthesis. The sources we read are credited on the site's "Sources & method" page.

This project is non-commercial: no ads, no paywalls, no tracking.
