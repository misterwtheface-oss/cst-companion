// DAT-2: the shipped data reproduces the worked examples in ../_cst_extract/code/procedural/02_actions_drops.md § 5.6
// (exact enumeration of the game's drop rule). Node, no dependencies.  usage: node tools/check_data.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ctx = { window: {} };
vm.runInNewContext(readFileSync(new URL("../data/data.js", import.meta.url), "utf8"), ctx);
const CST = ctx.window.CST;
const pair = (p) => (Array.isArray(p) ? p : [p, p]);
let fails = 0;

function near(label, got, want) {
  const ok = Math.abs(got * 100 - want) < 0.05 + 1e-9; // the doc gives one decimal
  if (!ok) fails++;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}: ${(got * 100).toFixed(2)}% (doc ${want}%)`);
}

function action(card, name, pick = () => true) {
  const hits = CST.actions.filter((a) => a.c === card && a.n === name && a.out && pick(a));
  if (hits.length !== 1) throw new Error(`${card} / ${name}: ${hits.length} matching actions`);
  return hits[0];
}
const outcome = (a, n) => a.out.find((o) => o.n === n) || { p: 0 };
const atLeastOne = (a, card, view) =>
  a.out.reduce((s, o) => s + (o.it || []).filter((i) => i.c === card).reduce((t, i) => t + pair(i.p)[view], 0), 0);

// 5.6.2 Tide Pool forage
const tp = action("TidePool", "Forage");
near("Tide Pool: Urchin outcome", pair(outcome(tp, "Urchin").p)[0], 8.9);
near("Tide Pool: Standard outcome", pair(outcome(tp, "Standard").p)[0], 67.2);
near("Tide Pool: Seaweed outcome", pair(outcome(tp, "Seaweed").p)[0], 23.9);
for (const [c, want] of [["Prawns", 77.5], ["Crab", 58.1], ["Seaweed", 13.0], ["Urchin", 4.8]])
  near(`Tide Pool: at least one ${c}`, atLeastOne(tp, c, 0), want);

// 5.6.1 Sea (Atoll) fishing, no rod: "Nothing" at skills 0 / skills max (two "Fish" actions; the plain one)
const fish = action("Sea_Atoll", "Fish", (a) => Math.abs(pair(outcome(a, "Nothing").p)[0] - 0.8333) < 0.001);
near("Sea fishing: Nothing, skills 0", pair(outcome(fish, "Nothing").p)[0], 83.3);
near("Sea fishing: Nothing, skills max", pair(outcome(fish, "Nothing").p)[1], 71.4);

// 5.6.4 Acid Lake explore, flags off
const al = action("AcidLake", "Explore");
for (const [n, want] of [["Stones", 69.6], ["Brimstone Rich Stone", 17.4], ["Heavy Stone", 6.5], ["Geode", 6.5]])
  near(`Acid Lake: ${n}`, pair(outcome(al, n).p)[0], want);

// Map (map.js): every area you can walk to has a place on the map, one area per cell per layer
{
  const m = { D: CST, $: () => null, state: {} };
  vm.runInNewContext(`${readFileSync(new URL("../map.js", import.meta.url), "utf8")}; this.L = MAP_LAYOUT; this.mapPos = mapPos;`, m);
  for (const [id, a] of Object.entries(CST.areas)) {
    const needs = !a.inst || id === "Env_Raft" || id === "Env_Atoll"; // shelters you build open from where they stand
    if (needs && !m.mapPos(id)) { fails++; console.log(`FAIL map: ${id} has no place on the map`); }
  }
  for (const [layer, pos] of Object.entries(m.L)) {
    const cells = new Map();
    for (const [id, p] of Object.entries(pos)) {
      if (!CST.areas[id]) { fails++; console.log(`FAIL map: ${layer} places unknown area ${id}`); }
      const k = p.join(",");
      if (cells.has(k)) { fails++; console.log(`FAIL map: ${layer} cell ${k} holds ${cells.get(k)} and ${id}`); }
      cells.set(k, id);
    }
  }
  console.log("map: every reachable area placed");
}

console.log(fails ? `DAT-2: ${fails} failed` : "DAT-2: all worked examples match");
process.exit(fails ? 1 : 0);
