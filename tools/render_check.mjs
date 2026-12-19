// Render check: runs every page renderer (home, each area page, card pages of each area's resources, both map
// layers, each route from the Beach) against the shipped data in Node with a stub DOM, and fails on any throw.
// Catches a crash that blanks a page before a browser ever loads it.  usage: node tools/render_check.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const noop = () => {};
const ctx = {
  window: {}, localStorage: { getItem: () => null, setItem: noop }, location: { hash: "#/" },
  document: { querySelector: () => null, addEventListener: noop, createElement: () => ({}), head: { appendChild: noop },
    body: { classList: { toggle: noop } } },
  addEventListener: noop, requestAnimationFrame: noop, console,
};
vm.createContext(ctx);
vm.runInContext(read("data/data.js"), ctx);
// app.js without its boot block (which wires the DOM); map.js first, as index.html loads them
const app = read("app.js").replace(/\(function boot\(\)[\s\S]*$/, "");
vm.runInContext(`${read("map.js")}\n${app}\n;this.T = { home, areaPage, cardPage, mapSvg, routeFrom };`, ctx);
const { T, window: { CST } } = ctx;
let fails = 0;
const run = (what, fn) => {
  try { fn(); } catch (e) { fails++; console.log(`FAIL ${what}: ${e.message}`); }
};
run("home", () => T.home());
for (const layer of ["surface", "under"]) run(`map ${layer}`, () => T.mapSvg(layer));
for (const [id, a] of Object.entries(CST.areas)) {
  run(`area ${id}`, () => T.areaPage(id));
  if (!a.built) run(`route to ${id}`, () => T.routeFrom("Env_Beach", id));
  for (const it of Object.keys(a.res || {})) run(`card ${it}`, () => T.cardPage(it));
}
console.log(fails ? `render: ${fails} failed` : "render: every page renders");
process.exit(fails ? 1 : 0);
