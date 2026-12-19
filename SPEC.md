# CST Companion — Technical design (SPEC)

Implements `PRD.md`. Requirement IDs (ARE-1, ...) refer to it. Source of all data and art:
`../_cst_extract/` (Unity 2022.3 Mono datamine; entry `CONTEXT_MAP.md`).

## 1. Architecture at a glance

A static single-page app. **No backend server**: the "backend" is a build step that turns the extract into one
compact data file plus an asset folder, committed to the repo and served by GitHub Pages.

```
Steam install ──(extract job)──> _cst_extract/data/tables/*.json        raw game objects, refs + enum labels
                                         │  _cst_extract/tools/build_app_data.py
                                         v
                                 _cst_extract/data/app/*.json            areas, actions + exact chances, crafting
                                         │  cst-companion/tools/build_data.py --strict
                                         v
              cst-companion/data/data.js  (window.CST)   +   assets/ (webp, woff2)   +   data/provenance.json
                                         │  git push -> GitHub Pages (main /)
                                         v
                         index.html + app.js render everything client-side; sw.js caches it for offline
```

- Chances are computed **once, in the extract** (`build_app_data.py`, rules in `02_actions_drops.md` § 5). The app
  only displays them; it never re-derives drop maths. One place to fix a rule.
- The app build is the boundary for G-extract-not-in-app: it copies only what the app shows (names, text,
  numbers, images, fonts). No decompiled code, raw dumps or tables reach the repo.

## 2. Repository layout

```
cst-companion/
  index.html  styles.css  app.js      app (app.js holds FEATURES flags)
  sw.js  manifest.webmanifest  precache-list.json
  data/data.js                        GENERATED: window.CST (§ 3)
  data/provenance.json                GENERATED: every shipped asset -> source file + pathID in the extract
  assets/cards/<id>.webp              GENERATED: card art
  assets/ui/*.webp                    GENERATED: textures, frames, icons (§ 5)
  assets/fonts/*.woff2                GENERATED: subset fonts
  tools/build_data.py                 extract -> data/ + assets/ (--strict fails on any gap)
  tools/check_data.mjs                DAT-2 numbers check (node, no dependencies)
  .githooks/pre-commit                re-stamps ?v= tokens (tools/app/stamp_cache.py)
  PRD.md  SPEC.md  PLAN.md  Progress.md  README.md
```

## 3. Data model (`window.CST`)

One file, loaded with a `<script>` tag (works from `file://` and offline). Records are keyed by the game's own
object name (`Env_Beach`, `TidePool`), which is stable across game patches and readable in URLs. Short field
names keep the file small; the table below is the contract between `build_data.py` and `app.js`.

```js
window.CST = {
  v: "<data hash>",                        // also used by the service worker
  cards:   { [id]: Card },
  areas:   { [id]: Area },
  actions: [ Action ],                     // index = action id
  bps:     { [id]: Blueprint },
  recipes: [ Recipe ],
  stats:   { [id]: "Display name" },       // for requirement / modifier text
  tags:    { [id]: { n: "Display name", cards: [id] } },
  idx: { src: { [cardId]: [actionId] },    // RES-2 found in
         made: { [cardId]: [Ref] },        // RES-3 made by  (Ref = {bp} | {rc} | {act})
         used: { [cardId]: [Ref] },        // RES-4 used in
         area_of: { [cardId]: [areaId] } } // card -> areas it is placed in
}
```

| Type | Fields |
|---|---|
| **Card** | `n` name, `t` type (Item, Location, Event, Blueprint, Liquid, Explorable, Environment, Weather, Base, EnvImprovement, EnvDamage), `d` description, `img` art key or null (→ `CST.art[key]` = [full URL, thumb URL]), `bg` card background art key, `tags` [tagId], `w` weight |
| **Area** | `n` name, `n2` disambiguator (§ 6.2), `img`, `ex` explorable card id, `dark`, `hot`, `inst` (interior, one per entrance), `cards` [{`c` card, `how` origin code (§ 3.1)}], `acts` [actionId], `res` {itemId: [actionId]} sorted by best chance, `haz` {woundId: [actionId]}, `links` [{`to` areaId or "previous", `via` card, `a` actionId, `p` chance, `min`}], `imp` [cardId], `dmg` [cardId] |
| **Action** | `c` card, `k` kind (`b` button, `d` drag, `a` automatic, `m` milestone), `n` name, `ds` description, `min` minutes, `req` (§ 3.2), `chg` card change code: `D` destroy / `T` transform / `U` durability changes, `:<cardId>` = becomes that card, `out` [Outcome], drag only: `use` [cardId] named directly, `useTags` [tagId] (cards qualifying through a tag: `tags[t].cards`), `both` (works both ways), `unreach` (cannot be triggered); explore only: `ex` bar % per use, `finds` [min,max]; milestone only: `at` bar %; automatic only: `when` text |
| **Outcome** | `n` name, `msg` game message, `p` [chance at skills 0, chance at skills max], `it` [{`c` card, `lo`, `hi` count range, `p` [at least one: skills 0, max], `e` [expected count, both views]}], `liq` {`c`, `lo`, `hi`} or null, `enc` encounter name or null, `uses` [min,max] per card (absent = unlimited), `mods` [index into `CST.mods`] |
| **Mod** | `{k:"stat", s, r:[lo,hi], w:[a,b], oor}` weight moves from a to b as stat s goes lo→hi; `{k:"card", c or tag, per, max}` per matching card on the board; `{k:"dur", d, r, w, oor}` the acted-on card's condition. `oor` = what happens outside the range (none / clamp / blocked) |
| **Blueprint** | `n`, `img`, `unlock` text, `res_h` research hours, `min` minutes per stage, `st` [[{`cs` [cardId] (any one of), `g` group name, `q` quantity, `keep` tool not used up}]], `out` [{`c`, `q`}], `where` [{`c` or `tag`, `absent`}] |
| **Recipe** | `ck` cooker card, `n` name, `in` [cardId], `min`, `out` [cardId] |

Chance pairs `[skills0, skillsMax]` let the SKL-1 switch flip every number without recomputing; a chance that is the
same in both views is a single number (most actions do not scale with skills). Top level also holds `art`
(art key → [full, thumb]), `mods` (shared Mod table), `ui` (frame / icon URLs) and `fonts`. These compactions
(2026-12-05) brought data.js from 1.94 MB to 1.49 MB; dropping "unreachable" actions was rejected because no
complete card-origin model exists yet (D-ground-truth).

### 3.1 Origin codes (`Area.cards[].how`)
`s` start (`DefaultEnvCards`), `r` arrives with you (dropped with the trip), `x:<pct>` exploration milestone at
pct %, `f` exploration find, `p:<cardId>` produced by that card, `t:<cardId>` that card transforms into it, `e`
area event. From `area_places.py` WHY lists (`01_areas_exploration.md` App data notes).

### 3.2 Requirements (`Action.req`)
`stats` [{`s`, `r`:[lo,hi]}], `cards` [{`c`, `not`, `hand`}], `tags` [{`tag`, `not`}], `dur` {Usage: 0.1, ...}
(fraction of the card's maximum, "at least"). The app turns these into short phrases (§ 6.4).

### 3.3 Size budget
Raw extract app data is ~3.5 MB. Target for `data.js`: **under 1.5 MB raw, under 300 KB gzipped** (Pages serves
gzip). Levers, in order: short keys (above); drop empty fields; intern repeated strings (outcome names, messages);
round chances to 4 digits; drop actions whose card is never placed and never obtainable. `build_data.py`
prints the size and fails `--strict` over budget so growth is noticed.

## 4. Where the numbers come from

| Shown | Source | Rule |
|---|---|---|
| Outcome chance | `actions[].results[].chance` | exact, incl. empty rolls dropping out (`02` § 5.4); two views |
| Item "at least one" | `results[].items[].chance` | P(outcome chosen given it rolled something) x P(count ≥ 1) |
| Time | `minutes` | 1 game tick = 15 min (`03` § time); 0 ticks = instant, or 3 min when the action costs a mini tick |
| Area resources | `areas[].resources` | union over the area's actions; per resource the best single-action chance (never summed across actions) |
| Paths | `areas[].connections` | trip outcome chance; "previous" = exit an interior back to where you came from |
| Research time | `blueprints[].research_hours` | `BlueprintUnlockSunsCost` is days of research (`04` finding 1) |

Not folded into the numbers (shown as Mods instead): tools on the board, card condition other than its start
state, and populations that drop as you harvest (`Pop_*` stats).

## 5. Assets

All art comes from the extract's AssetStudio export, matched by **pathID**, never by name alone (names repeat:
795 card-art files for 785 names). Every shipped file gets a `provenance.json` row: app path -> extract file +
pathID + source asset file. `--strict` fails on any card whose image is missing or ambiguous (house rule
A-provenance-guards); 38 cards have no art in the game and get the generic card back.

| Asset | Source in the extract | Processing |
|---|---|---|
| Card art (~785) | `assets/images/Sprite/<CardImage> @<pathID>.png`, 341x512 mostly | WebP quality 88 at native size; a 128 px-wide thumbnail for lists (Lanczos downscale; no upscaling, no AI, house rule) |
| Card frame / paper | `PaperTexture`, `PaperGrunge`, `CardboardTexture`, `PageFrame*`, `RoundedRect*`, `RoundedFrame` | WebP lossless; used as 9-slice / background per the game's prefab margins (survey: PLAN P0) |
| Area backgrounds | `CardBackground` / `LocationsBackground` (`BG_SandTop`, `BG_GrassTop`, ...), area art | WebP; area header |
| Icons | stat / category sprites: `Exploration`, `Cooking`, `Construction`, `Combat`, `Hunger`, `Cold`, `Hot`, `Light`-type icons, `Durability`, `Spoilage`, `Fuel`, `Weight`, `Search`, `Lock`, arrows | WebP lossless, displayed at whole-pixel multiples |
| Fonts | `assets/fonts/Lezerno DEMO.otf` (headings, all caps, hand-drawn sans), `LiberationSans.ttf` (body) | fontTools subset to Latin + digits + punctuation, woff2 |

Not used: `SplendidB/N` (Splendid 66, a serif typewriter face; house rule A-sans-serif), `digital-7` (clock
display), CJK fonts.

## 6. App behaviour

### 6.1 Screens and routes (hash routes, NAV-4)
| Route | Screen |
|---|---|
| `#/` | Home: search box + "Open the map" + area tiles grouped Island / Underground / Built (map layer decides). Order: distance from the Beach, then name. |
| `#/area/<id>` | Area page: header art + name + `n2`, easiest route from the Beach, "Show on the map"; sections Paths (ARE-5), Found here (ARE-3: ranked by the best *pull* = a button on the area's own cards, i.e. the deck draw on a fresh deck; "runs out after n" when every outcome giving it has `uses`; other sources referenced as "also …"), Found with an item (drag actions only), From events (Event cards, cards used up when opened) (user 2026-12-19), Things to do (ARE-4, grouped by card, path actions left to Paths), Exploring (ARE-7), Hazards (ARE-6), Cards here (ARE-2, caption = origin, § 3.1). |
| `#/map`, `#/map/<id>` | Island map (MAP-1, § 6.7). Tapping an area selects it (URL replaced, not pushed); the info sheet lists its trips. |
| `#/card/<id>` | Resource / card page: art, name, description; Found in (RES-2), Made by (RES-3), Used in (RES-4); for Location / Explorable cards also its actions. |
| `#/act/<id>` | Action overlay (on top of the current page): ACT-1..5. |
| `#/bp/<id>` | Blueprint overlay: stages, ingredients, time, result, where it can be started. |

Overlays follow the house overlay model (`skill_vault/build-calc-planner/references/ui-conventions.md`): pages
stack, Back pops one layer (phone gesture via `history`), scroll position kept per layer (A-no-scroll-reset).

### 6.2 Names
Card names are the game's English `DefaultText`. Areas sharing a name get `n2`, preferring the name of the card
that leads in ("High Chamber · Crystal Chamber": the game names five chambers "High Chamber"), skipping generic
ways in (Exit, Shaft, "… Path") and the area's own name; one area of a group may stay plain (Volcano, Jungle);
the rest fall back to "from <area>" on the shortest path from the Beach / "built" ("Cave · from Rocks"). Computed
in `build_data.py`; checked unique. Map labels use the entrance-card label alone when there is one.

### 6.7 Paths and the map (2026-12-18)
- **Trips** (`trips()` in `app.js`, shared by the area page and the map sheet): one per (destination, action).
  Arrival = sum of the action's outcomes that drop the destination's `Env_` card (falls land you there with a wound);
  fall = the arriving outcomes that also drop an `Event_` card; both follow the skills switch. Kind from the action
  name: Climb… / Swim / else walk. Found = the path card's origin codes (explore % first). A link to its own area
  (Jungle Highlands, an extract attribution quirk) is skipped.
- **Route from the Beach**: cheapest by 1 per trip + 5 × fail chance + 2 × fall chance, so sure walks beat a 5 % climb.
- **Map** (`map.js`): hand-placed grid, schematic not survey (south = Beach). Two layers: surface, and the cave system
  stacked by depth; an area on the other layer shows faded with ↓/↑ and switches layer on tap. Edge style = hardest
  trip kind of the pair (walk solid, climb dashed, swim dotted); arrow when only one direction exists; long swims
  bend round the coast (`MAP_BEND`). Drag pans, pinch / wheel zooms, + / − / Show all buttons. `check_data.mjs`
  fails if an area you can travel to has no place, or two areas share a cell.

### 6.3 Chances on screen
Percent with no decimals, except below 1 % (one decimal) and above 0 but rounding to 0 ("<0.1%"). Resource lists
show a magnitude bar per row: the chance as a share of the largest chance in that list (house rule
A-magnitude-bars, one shared helper). Count ranges as "1-3". The SKL-1 switch sits in the header.

### 6.4 Requirement and modifier phrases
Generated in `app.js` from § 3.2 / Mod records with the game's stat names: `Light 1-100` → "needs light";
`Skill_Fishing 0-150, weight 0 → -15` on "Nothing" → "Fishing skill makes 'Nothing' less likely"; card mod
`FishingRod -5` → "each Fishing Rod on the board: less 'Nothing'". A short table of special cases (Light, time of
day, tides, seasons) lives in `app.js`; everything else uses the generic phrase.

### 6.5 Look
Built from the game's UI (house rule A-game-ui): paper background, cards in the game's card frame with their art,
the game's text colours. Survey done: `_cst_extract/code/procedural/06_ui.md` (card frame = Sliced
`PageFrameTextureAlphaSquareLighter` tinted `#a6a6a6`; panels `RoundedRect` / `RoundedFrame`; colours and fonts
there). Sliced corners are drawn at border / the Image's pixels-per-unit multiplier (paper frame 130 / 8.5 ≈ 15 px),
so CSS `border-image` widths use that, not the raw border. Fonts follow the game's own sans-serif `LegacySet`. Phone first: one column at 360-480 px; at ≥ 900 px the area
page shows Found here and Things to do side by side. One font-stack variable; numbers use tabular figures.

### 6.6 FEATURES flags (`app.js`)
`hazards`, `exploration`, `improvements`, `skillSwitch`: script flags that hide a feature (house meaning of
"feature toggle"), all on by default except `improvements` (ARE-8, Later).

## 7. Offline and caching
Service worker per `skill_vault/build-calc-planner/references/cache-and-pwa.md`: network-first for HTML,
cache-first for `?v=`-stamped files, background precache of `precache-list.json` (all data + art) after first
load. `tools/app/stamp_cache.py` stamps content hashes into `index.html` and the precache list from the data
build and the pre-commit hook (house rule A-cache-bust).

## 8. Build, checks and deploy
- `python tools/build_data.py --strict`: reads `../_cst_extract/data/app/` and `../_cst_extract/assets/`; writes
  data, assets, provenance; stamps the cache. Fails on: missing / ambiguous art, a reference to an unknown card
  or area, duplicate area display names, data over budget.
- `node tools/check_data.mjs`: DAT-2. Asserts the doc's worked examples from `data/data.js`: Tide Pool forage
  outcome chances 8.9 / 67.2 / 23.9 % and at-least-one Prawns 77.5 %, Crab 58.1 %, Seaweed 13.0 %, Urchin 4.8 %;
  Sea (Atoll) fishing "Nothing" 83.3 % at skills 0 and 71.4 % at skills max (no rod); Acid Lake explore
  69.6 / 17.4 / 6.5 / 6.5 %.
- Screens: `python ../tools/app/shot.py . out.png` at phone width for each route (starts and stops its own server,
  house rule G-server-lifecycle).
- Deploy: public repo `misterwtheface-oss/cst-companion`, GitHub Pages serves `main` / (legacy branch publishing,
  as mcb-companion) on push. Live: https://misterwtheface-oss.github.io/cst-companion/
  Data and assets are committed (Pages serves the repo as-is; no build runs on GitHub because the extract is
  local-only).

## 9. Risks
- **Game patches** change names or data: rebuild extract → app; `--strict` and DAT-2 catch breakage.
- **Font licence** (Lezerno is a demo font): PRD open question 3; fallback Liberation Sans (SIL OFL).
- **Data size** grows past budget: levers in § 3.3; if still over, split `actions` into a second file loaded on
  first action tap.
- **Placement gaps**: 149 Location cards are built or placed by the player and belong to no fixed area; they appear
  on card pages (their actions and outputs) but not under an area. Stated in the area page's Cards section only
  when relevant.
