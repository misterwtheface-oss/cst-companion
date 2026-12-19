# CST Companion — Build plan

Chunks in order; each ends with something you can see and a check that proves it. Requirement IDs from
`PRD.md`, design from `SPEC.md`. Heavy jobs (none expected after P0) go through Task Scheduler.

## P0 — Extract prep (in `_cst_extract/`) — DONE 2026-12-05
1. Keep the **pathID** on asset references in `tools/build_data.py` (sprite names repeat), so the app build can
   match art exactly (SPEC § 5).
2. Add to `data/app/`: area display disambiguator inputs (shortest path from the Beach), stat display names, tag
   names with their cards.
3. **UI survey** (house rule A-game-ui): read the card prefab (`CardGraphics.cs`, card / slot prefab dumps in
   `data/raw_mono`) and the inspection popup for frame sprites, 9-slice margins, text colours and sizes; take 3-4
   reference screenshots in the game (area board, card inspection, blueprint screen). Write the findings to
   `_cst_extract/code/procedural/06_ui.md`.
- **Check:** `build_app_data.py` report clean; every card art reference resolves to exactly one file.

## P1 — Scaffold and deploy (OPS-1..4) — DONE 2026-12-05
1. `git init`, public repo `misterwtheface-oss/cst-companion` (asks the user before creating it), Pages workflow,
   `.githooks/pre-commit` with `stamp_cache.py`, `.gitignore`.
2. `tools/build_data.py --strict`: data.js per SPEC § 3, art + fonts per § 5, provenance, size report.
3. `tools/check_data.mjs` (DAT-2).
4. Skeleton `index.html` / `app.js` / `styles.css` / `sw.js` / manifest from the house skeleton; router with the
   five routes rendering plain lists.
- **Check:** the live Pages URL loads on the phone and shows the area list; DAT-1 and DAT-2 pass; data.js within
  budget.

## P2 — Areas (ARE-1..5, NAV-2..4) + map (MAP-1) — DONE 2026-12-18
Home list (search box, area tiles ordered by distance from the Beach), area page with Found here, Things to do,
Paths, Cards here; links everywhere; Back keeps scroll.
- **Check:** phone screenshots of Home, Beach, Rocks, a Cave (disambiguated name); Beach resources match
  `areas.json`; tapping a path lands on the destination area.

## P3 — Actions (ACT-1..5, SKL-1)
Action overlay: time, requirement phrases, card change, outcome table with chances and item ranges, odds
modifiers in words; drag "use with" list; automatic actions; skill switch in the header.
- **Open items carried in (user 2026-12-19):**
  1. Show how the odds move as the deck empties: outcomes with `uses` drop out once drawn that many times, and the
     game never picks an empty collection, so the live rate of what is left rises. The overlay states the fresh-deck
     rate and what changes after each limited outcome is used up (02_actions_drops.md § drop rule).
  2. Show which skills and tools shift the odds (stat / card / durability modifiers, `CST.mods`), in words, with
     the skills switch.
  3. Found here keeps the general pull rate as headline (2026-12-19); the overlay is where the conditional detail lives.
- **Check:** Tide Pool forage and Sea fishing overlays show exactly the DAT-2 numbers in both switch positions;
  every requirement / modifier type in the data produces a phrase (a build-time audit lists any that fall back to
  the generic text).

## P4 — Resources and search (RES-1..4, NAV-1)
Card page with Found in / Made by / Used in; blueprint overlay; search across areas and cards.
- **Check:** Flint, Fiber Cord, Husked Coconut and Copper Knife pages list the sources and uses in
  `sources.json` / `made_by.json` / `used_in.json`; search "coco" finds every coconut card.

## P5 — Game look (LOOK-1..3)
Apply the P0 survey: paper background, card frames, game colours, Lezerno headings + Liberation Sans body, icons;
hazards (ARE-6) and exploration (ARE-7) sections.
- **Check:** side-by-side phone screenshots against the game reference shots; no serif text; text ≥ 14 px, tap
  targets ≥ 44 px.

## P6 — Offline and polish (OPS-3, success targets)
Service worker precache, offline test, first-load timing on phone over 4G, desktop two-column layout.
- **Check:** airplane-mode reload works; first load under 3 s; Lighthouse PWA/perf pass on the live URL.

## Release
User review on the phone. At public release only: Cloudflare analytics beacon (OPS-5) and a README for players.

## Later
ARE-8 improvements and damages; perk / character browser; other languages.

## Coverage check
| PRD | Chunk |
|---|---|
| ARE-1..5 | P2 |
| ARE-6, ARE-7 | P5 |
| ARE-8 | Later |
| MAP-1 | P2 |
| ACT-1..5, SKL-1 | P3 |
| RES-1..4, NAV-1 | P4 |
| NAV-2..4 | P2 |
| LOOK-1..3 | P0 survey, P5 |
| DAT-1, DAT-2 | P1 (kept green every chunk) |
| DAT-3 | P3 (shown as the game behaves) |
| OPS-1, 2, 4 | P1 |
| OPS-3 | P6 |
| OPS-5 | Release |
