# Card Survival Companion

Areas, resources and actions of **Card Survival: Tropical Island**: what you can find in each area, with the
game's exact chances, and how to get any card. Phone first, works offline once loaded.

Live: https://misterwtheface-oss.github.io/cst-companion/

Data and art come from a local datamine of the game; this repo ships only the runtime files (data/data.js, art,
fonts). Build: `python tools/build_data.py --strict` then `node tools/check_data.mjs` (DAT-2 + map coverage) and
`node tools/render_check.mjs` (every page renders against the data, no browser). Design: PRD.md, SPEC.md,
PLAN.md. Not affiliated with WinterSpring Games.
