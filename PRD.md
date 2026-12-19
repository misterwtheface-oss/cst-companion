# CST Companion — Product Requirements Document

A field guide for **Card Survival: Tropical Island**: for every area, what you can do there and what you can find
there; for every resource, where it turns up, what makes it and what it is used for.

## Status

- 2026-12-05: PRD, SPEC and PLAN written. Nothing built yet. Data source ready: `_cst_extract/data/app/`
  (see `_cst_extract/CONTEXT_MAP.md` § App data).
- Decisions taken by default, open to change: name `cst-companion`; headings in the game's Lezerno font, body in
  Liberation Sans (both ship with the game; the game's main Splendid 66 face is a serif typewriter font, which the
  house sans-serif rule excludes); English only.

## 1. Purpose

Card Survival hides most of what an area offers behind exploring, trial and error, and outcomes whose odds the
game never shows. A player in the middle of a run wants quick answers:

- "I'm at the Rocks. What can I do here, and what's worth doing?"
- "I need Flint. Where do I get it, and how likely am I to find it?"
- "What is Fiber Cord for, and how do I make it?"
- "How do I get to the Swamp from here?"

The app answers these from the game's own data and code, with exact chances. It is a **reference, not a
planner**: there is no build to save and no route to optimise (user, 2026-12-05).

## 2. Users

- **The user**, on a phone (Remote Control, Android Chrome), with the game running elsewhere. Mobile first.
- Later, at public release: other players, mostly on desktop next to the game. The desktop layout scales the phone
  layout up; it does not need extra features.

## 3. Core principles

1. **The game's data decides.** Every chance, time and requirement comes from the extract, which follows the
   decoded game code (`_cst_extract/code/procedural/`). No guessed or community values.
2. **Exact chances, shown simply.** The app shows the real chance (the game rolls item counts before it picks an
   outcome, so raw weights mislead). Default view: a starting character (skills at 0). One switch shows the same
   numbers with skills maxed.
3. **Answer first, detail on tap.** A page opens on the answer (what's here, where to find it); requirements,
   modifiers and outcome tables sit one tap deeper.
4. **Looks like the game.** The game's card art, paper and frame textures, icons and colours, scaled sharply.
5. **Minimal chrome.** No counts, feature blurbs or explanatory sub-labels.
6. **Works offline.** Once loaded, the whole app works without a connection.

## 4. Scope

### In scope
- Every area (44), every action on the cards found there, every resource, blueprint and cooking recipe the game
  ships.
- Paths between areas.
- Search across areas and cards.
- A switch between the two chance views (skills 0, skills maxed).

### Non-goals (not built unless a decision changes this)
- Planning, saved builds, checklists, progress tracking.
- Reading save files or syncing with a running game.
- A combat simulator (encounters appear as outcomes, with what they drop).
- Perk / character / stat browsers (possible later; the extract has the data in `03_stats_time_perks.md`).
- Card Survival: Fantasy Forest or other games.
- Languages other than English (the extract has 9 more; possible later).
- Accounts, servers, anything that stores user data.

## 5. Requirements

IDs are referenced by SPEC and PLAN. **Must** = release 1; **Should** = release 1 if cheap; **Later** = after.

### ARE — Areas
- **ARE-1 (Must)** An area list as the home screen: every reachable area with its name and art. Areas that share
  a name (three "Cave", several "Volcano") are told apart (the extract keys them; SPEC § 6.2).
- **ARE-2 (Must)** An area page listing what is there: the cards present at the start, those that turn up by
  exploring (with the exploration % at which they appear) and those produced by other cards.
- **ARE-3 (Must)** "Found here": every resource obtainable in the area with its best chance and the action that
  gives it, strongest first.
- **ARE-4 (Must)** "Things to do": the actions on the area's cards, grouped by card, each with its time cost.
- **ARE-5 (Must)** "Paths": the areas reachable from here, through which card and action, how long it takes, and
  the chance the trip succeeds (climbs and swims can fail).
- **ARE-6 (Should)** Hazards: wounds you risk in this area and from which action.
- **ARE-7 (Should)** Exploration: the explore action, how much one use fills the bar, finds per use, and the
  milestones in order.
- **ARE-8 (Later)** Improvements and damages the area can receive.
- **MAP-1 (Must, user 2026-12-18)** A map of how the areas connect: every area you can travel to, its paths drawn
  by kind (walk, climb, swim), tap an area for its paths and the easiest route from the Beach.

### ACT — Actions
- **ACT-1 (Must)** An action card that opens on tap: name, time, what it needs (items, light, skills, cards on
  the board, the card's state) and what it changes on the card (used up, transformed, destroyed).
- **ACT-2 (Must)** Its outcomes: each outcome's chance, the items it gives with count ranges, the chance of getting
  at least one of each item, liquids, and any fight it starts.
- **ACT-3 (Must)** What changes the odds, in words: skills ("Fishing raises the fish chance"), tools on the board
  ("each Fishing Rod lowers 'nothing'"), the card's condition, the world state.
- **ACT-4 (Should)** For drag actions, the items you can use ("drag any fishing line onto the Sea").
- **ACT-5 (Should)** Automatic actions (what happens when a card spoils, burns out or fills up).

### RES — Resources
- **RES-1 (Must)** A resource page: card art, name and description.
- **RES-2 (Must)** "Found in": every area and action that yields it with the chance, best first.
- **RES-3 (Must)** "Made by": blueprints (with ingredients and build time), cooking recipes (cooker, time) and
  actions that turn other items into it.
- **RES-4 (Must)** "Used in": blueprints and recipes that take it as an ingredient.

### NAV — Navigation and search
- **NAV-1 (Must)** One search box finds areas and cards by name (partial matches, case-insensitive).
- **NAV-2 (Must)** Every name in the app is a link: area, card, blueprint.
- **NAV-3 (Must)** Back returns to the previous page at the same scroll position (phone back gesture included).
- **NAV-4 (Must)** Every page has a link you can share or bookmark.

### SKL — Chance view
- **SKL-1 (Must)** A switch "Skills: none / maxed" changes every chance in the app at once and is remembered.

### LOOK — Game look
- **LOOK-1 (Must)** Cards drawn as in the game: the card's art, the game's paper and frame textures, the game's
  colours.
- **LOOK-2 (Must)** Readable on a phone: no text below 14 px, tap targets at least 44 px.
- **LOOK-3 (Must)** Sans-serif only (house rule), one font stack.

### DAT — Data quality
- **DAT-1 (Must)** Every number traces back to the extract; the data build fails on any missing asset or
  unresolved reference.
- **DAT-2 (Must)** The app reproduces the worked examples in `_cst_extract/code/procedural/02_actions_drops.md`
  (Tide Pool forage, Sea fishing, Acid Lake explore) exactly; this is an automated check.
- **DAT-3 (Should)** Game quirks the extract found (unreachable outcomes, a path that can never appear) are shown as
  the game behaves, not "fixed".

### OPS — Delivery
- **OPS-1 (Must)** Live on GitHub Pages, deployed automatically on every push. No manual step.
- **OPS-2 (Must)** Every script, stylesheet and image is cache-busted, so a deploy is seen at once.
- **OPS-3 (Must)** Works offline after the first visit.
- **OPS-4 (Must)** Ships game art and data only, never the extract (decompiled code, raw dumps).
- **OPS-5 (Later)** Analytics beacon only at public release.

## 6. Success

- From the home screen, any of the four questions in § 1 is answered in at most two taps (plus typing a search).
- The automated checks (DAT-1, DAT-2) pass on every build.
- First load on a phone over 4G under 3 seconds; later loads instant (offline cache).

## 7. Open questions for the user

1. Name: `cst-companion` (house pattern) or something else?
2. Spoilers: show late-game and secret areas from the start (default: yes, it's a reference), or hide them
   behind a "show spoilers" setting?
3. Lezerno ships as a *demo* font inside the game. Fine to reuse in a public app, or Liberation Sans everywhere?
