# Mori Guide: plan

## The goal

Morimens is a hard card game with a small community and few clear guides. This site is meant to do for it what the big
guide sites do for larger games: tell a player with little time which Awakeners to use, who to pair them with, what to
equip, and how to play the team, for every mode, and stay current without anyone maintaining it by hand.

"Mori Guide" is a working title. It is set in one place: `src/site.config.ts`.

## What the site offers

| Section | Path | What a player gets |
| --- | --- | --- |
| Home | `/` | Pick a damage dealer and get a team, the current D-Tide season, live banners, shortcuts |
| Awakeners | `/awakeners/` | Every Awakener: verdict, tiers, how to play, full kit with level sliders, gear, best teams and partners |
| Wheels, Covenants, Posses | `/wheels/` and so on | The full database, with who uses each item |
| Tier list | `/tier-list/` | Story and D-Tide tiers by job (damage, support, sustain), plus an auto-battle estimate |
| Meta comps | `/comps/` | Curated teams to copy: who, why, how to play (a row of cards in play order, then full steps), substitutes, exact gear, budget version |
| Auto comps | `/comps/auto/` | The best teams for auto-battle in farming, story, D-Tide and raids |
| Line-up builder | `/builder/` | Pick any Awakeners and get the best partners, wheels, Covenants and Posse, with the reasons. A full team gets a generated card plan ("How to play it"). A Realm filter recommends Awakeners and teams from one or two Realms. Also plans five D-Tide teams with no shared units or gear |
| Game modes | `/modes/` | What each mode is, which rules apply, which team to bring, what is and is not confirmed |
| Guides | `/guides/` | Beginner guide, team building, Realms and rules, auto-battle, glossary |
| Sources and method | `/about/` | Where every number comes from and how ratings and recommendations are made |

## Sources

| Source | Kind | How it is used |
| --- | --- | --- |
| [SKeyDB](https://github.com/dansa/SKeyDB) open data export | Game facts, CC BY-NC-SA 4.0 | Everything factual: kits, wheels, Covenants, Posses, keywords, D-Tide seasons and bosses, banners, events, images. Synced four times a day. |
| Official notes on [Steam](https://store.steampowered.com/news/app/3052450) | Official | The only basis for calling a rule or feature "confirmed". The Steam Web API also supplies the headlines on the home page, four times a day: title, date and link only. |
| Mythag Library, Kaiden.gg | Community references, all rights reserved | Signals for our blended ratings and a check on which teams players run. Read, credited and linked. Never copied. |
| Morimens Wiki (Fandom) | Community reference | Cross-check for names and basic rules |

Two layers follow from this and they never mix:

- **Facts** live in `src/data/game/`. Only the sync script writes there. They publish automatically once they pass validation.
- **Opinions** live in `src/data/knowledge/` and `src/content/guides/`. They are our own synthesis in our own words, and
  they change only when the owner approves them.

## How it stays current

```
SKeyDB export ──► sync (safety checks) ──► validate ──► recalibrate ──► tests + build + link check ──► commit ──► publish
   four times a day, no person involved                                             any failure: nothing publishes, one issue opens

weekly: compare kits with the last review ──► short issue "what needs a decision" ──► review ──► pull request ──► owner merges
```

- `update-data.yml` runs at 01:23, 07:23, 13:23 and 19:23 UTC (the game resets at 01:00 UTC). It always rebuilds, so
  banners and the D-Tide season on the home page are never more than a few hours old.
- The same run fetches the official headlines from Steam. Posts about maintenance, patches and version previews are
  marked as updates and listed in the weekly review. If Steam cannot be reached, the old headlines stay and the run goes on.
- A new Awakener shows up within hours with complete facts. Until someone writes about them, the engine estimates their
  role from their cards, and their page and the tier list say that a review is pending.
- When a patch changes an existing kit, the card text updates at once and the page says our rating is being re-checked.
- `weekly-review.yml` opens one short issue on Wednesdays, only when something needs a decision. `docs/REVIEW.md` is the
  routine that turns that list into a pull request for the owner to approve.
- Safety: the export is treated as untrusted input. The sync runs no upstream code, refuses unsafe names and paths,
  decodes every image before publishing it, and refuses to publish if upstream suddenly loses a large share of its records.

## How recommendations are calculated

The engine (`src/engine/`, pure TypeScript, tested against the real data) scores every legal team of four around the
Awakeners you pick, about ten to sixteen thousand per search:

`score = power + coverage + synergy + realm − conflicts` and, with auto-battle on, `+ auto`

- **Power**: our tier ratings, for the job each member does in that team, in that mode.
- **Coverage**: does the team have what the mode needs (damage amplification, sustain, Keyflare, card flow, and so on).
- **Synergy**: what each kit provides against what the others want, plus pairs proven together in the meta comps.
- **Realm**: pure and two-Realm bonuses, divine Realms, and the rules that differ between Faded Legacy and Astral Reign.
- **Auto**: how much of each kit still works when the game plays the cards.
- **Conflicts**: units that fight over the same resource or break each other's conditions.

The result is shown as a 0 to 100 fit against the best team possible in that situation (`calibration.json`), with the
reasons in plain words. Gear is then assigned across the whole team so no wheel or team-unique Covenant is used twice.
The weights are in `src/engine/score.ts` and are printed on the About page straight from the code.

Honest limits: ratings are a blend of community opinion and kit reading, not measured clear data. Auto-battle scores
are estimates. Both are stated on the pages that show them.

## Decisions made with the owner

- **Audience**: public and free. No ads, tracking or paywalls. Official art is shown with a fan-site notice.
- **Data**: SKeyDB open data as the backbone.
- **Updates**: facts publish automatically after validation. Opinion changes arrive as a short weekly summary to approve.
- **Auto-battle targets**: daily farming and dungeons, story, D-Tide, events and raids.
- Defaults nobody objected to: GitHub Pages hosting, English only, dark layout with its own branding, recommendations that
  assume low investment unless told otherwise, no accounts (your roster stays in your browser).

## Going live and running it

1. Switch on GitHub Pages: repository Settings, Pages, Source: **GitHub Actions**. The next run of "Check and publish"
   puts the site online. Until then every run only builds and checks.
2. Courtesy before promoting the site: tell the SKeyDB maintainer about the project (their data license asks projects
   that mirror the data in bulk to get in touch), and consider a note to Mythag Library.
3. After that, the only regular job is the weekly review, and only in weeks when the issue appears.

A custom domain needs no code change: the publish workflow reads the address from GitHub Pages.

## Not done yet

- Auto-battle is not confirmed by official notes for every mode, and our auto scores are not measured. Logged runs
  from players would replace the estimate.
- Ratings exist for story and D-Tide. Farming and raids reuse them with different weights.
- D-Tide advice is per season ring, not per boss. The boss table is there, boss-specific team picks are not.
- English only. No roster import from the game.
- No Awakener Trials or Arcane Dominion pages: the sources do not say enough about them yet.
