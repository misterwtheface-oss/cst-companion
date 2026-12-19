/*
  map.js — island map (#/map, #/map/<areaId>). A schematic of how the areas connect, not a survey: positions are
  hand-placed on a grid (south = Beach at the bottom, highlands at the top, the Cove on the west coast, the Desolate
  Beach on the east) so the paths cross as little as possible. Paths come from the area data (trips() in app.js).
  Two layers: the surface, and the cave system under it, stacked by depth (High → Medium → Low → Crystal →
  Flooded). An area shown on the other layer is a faded "way through" node; tapping it switches layer.
  Loaded before app.js; uses its helpers at call time.
*/
"use strict";

// [column, row] per layer; an id listed in a layer it does not live in (MAP_HOME) is drawn as a way-through node
const MAP_LAYOUT = {
  surface: {
    Env_CaveBats: [1, 1], Env_MacaqueDen: [2, 1], Env_HighlandHole: [4, 1], Env_Tunnel: [5, 1],
    Env_DarkChamber: [4, 0], Env_HighChamber: [5, 0],
    Env_MudHutRuins: [0, 2], Env_JungleHighlands: [2, 2], Env_HighlandsWestern: [4, 2], Env_HighlandsEastern: [5, 2],
    Env_AcidLake: [6, 2],
    Env_SecretValley: [0, 3], Env_DeepJungle: [1, 3], Env_CrashedPlane: [3, 3], Env_GrasslandsE: [5, 3], Env_Volcano: [6, 3],
    Env_Wetlands: [2, 4], Env_CaveGrasslands: [3, 4], Env_GrasslandsW: [4, 4], Env_DesolateBeach: [6, 4],
    Env_FloodedChamber: [0, 5], Env_Cove: [1, 5], Env_CaveDark: [2, 5], Env_Jungle: [3, 5], Env_Mangroves: [5, 5],
    Env_CaveTidal: [7, 5],
    Env_Outskirts: [2, 6], Env_Bay: [4, 6],
    Env_Beach: [3, 7], Env_Raft: [0, 8], Env_Rocks: [4, 8], Env_CaveSea: [5, 8],
    Env_Atoll: [0, 9], Env_BirdRock: [3, 9],
  },
  under: {
    Env_Wetlands: [0, 0], Env_HighlandHole: [3, 0], Env_Tunnel: [5, 0],
    Env_CaveDark: [0, 1], Env_DarkChamber: [3, 1], Env_HighChamber: [5, 1],
    Env_DampChamber: [0, 2], Env_MidChamber: [4, 2],
    Env_NarrowTunnel: [1, 3], Env_LowChamber: [3, 3],
    Env_CrystalChamber: [3, 4],
    Env_Cove: [1, 5], Env_FloodedChamber: [3, 5],
  },
};
const MAP_HOME = {};
for (const id of ["Env_CaveDark", "Env_DampChamber", "Env_NarrowTunnel", "Env_LowChamber", "Env_CrystalChamber",
  "Env_FloodedChamber", "Env_MidChamber", "Env_DarkChamber", "Env_HighChamber"]) MAP_HOME[id] = "under";
const homeLayer = (id) => MAP_HOME[id] || "surface";
const mapPos = (id) => MAP_LAYOUT[homeLayer(id)][id];

// long swims bend round the coast instead of cutting across the island: control point of a quadratic curve
const MAP_BEND = { "Env_BirdRock|Env_Cove": [0.5, 8.5], "Env_BirdRock|Env_DesolateBeach": [7.5, 9] };

const CELL = 112;
const NODE = 56;
const mapState = { layer: "surface", sel: null, t: null };

function mapEdges(layer) {
  const pos = MAP_LAYOUT[layer];
  const pairs = new Map();
  for (const id of Object.keys(pos)) {
    for (const t of trips(id)) {
      if (!pos[t.to]) continue;
      if (homeLayer(id) !== layer && homeLayer(t.to) !== layer) continue; // two way-through nodes: drawn on their own layer
      const key = [id, t.to].sort().join("|");
      if (!pairs.has(key)) pairs.set(key, { a: key.split("|")[0], b: key.split("|")[1], dirs: new Set(), kinds: new Set() });
      const e = pairs.get(key);
      e.dirs.add(id);
      e.kinds.add(t.kind);
    }
  }
  return [...pairs.values()].map((e) => ({
    ...e,
    kind: e.kinds.has("swim") ? "swim" : e.kinds.has("climb") ? "climb" : "walk",
    oneWay: e.dirs.size === 1 ? [...e.dirs][0] : null,
  }));
}

function wrapLabel(s, max = 13) {
  const words = s.split(" ");
  const lines = [""];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    if (cur && (cur + " " + w).length > max && lines.length < 2) lines.push(w);
    else lines[lines.length - 1] = cur ? `${cur} ${w}` : w;
  }
  return lines;
}

function mapSvg(layer) {
  const pos = MAP_LAYOUT[layer];
  const xy = (id) => [(pos[id][0] + 0.5) * CELL, (pos[id][1] + 0.5) * CELL];
  const cols = Math.max(...Object.values(pos).map((p) => p[0])) + 1;
  const rows = Math.max(...Object.values(pos).map((p) => p[1])) + 1;
  const edges = mapEdges(layer).map((e) => {
    const [x1, y1] = xy(e.a);
    const [x2, y2] = xy(e.b);
    const bend = MAP_BEND[`${e.a}|${e.b}`];
    const d = bend
      ? `M${x1},${y1} Q${(bend[0] + 0.5) * CELL},${(bend[1] + 0.5) * CELL} ${x2},${y2}`
      : `M${x1},${y1} L${x2},${y2}`;
    // one-way: arrow at the far end, drawn on a path running from the side you can leave
    const fwd = e.oneWay === e.b ? `M${x2},${y2} L${x1},${y1}` : d;
    return `<path class="edge ${e.kind}${e.oneWay ? " oneway" : ""}" data-a="${e.a}" data-b="${e.b}" d="${e.oneWay ? fwd : d}"${e.oneWay ? ' marker-end="url(#arrow)"' : ""}/>`;
  });
  const nodes = Object.keys(pos).map((id) => {
    const a = D.areas[id];
    if (!a) return "";
    const [x, y] = xy(id);
    const img = art(a.img);
    const way = homeLayer(id) !== layer;
    const h = NODE / 2;
    const label = wrapLabel(areaShort(id)).map((l, i) => `<tspan x="0" dy="${i ? 16 : 0}">${esc(l)}</tspan>`).join("");
    return `<g class="node${way ? " way" : ""}${a.dark ? " dark" : ""}${a.hot ? " hot" : ""}" data-id="${id}" transform="translate(${x},${y})">
      <rect class="halo" x="${-h - 5}" y="${-h - 5}" width="${NODE + 10}" height="${NODE + 10}" rx="10"/>
      ${img ? `<image href="${img}" x="${-h}" y="${-h}" width="${NODE}" height="${NODE}" preserveAspectRatio="xMidYMid slice" clip-path="url(#clip)"/>` : `<rect class="noart" x="${-h}" y="${-h}" width="${NODE}" height="${NODE}" rx="6"/>`}
      <rect class="frame" x="${-h}" y="${-h}" width="${NODE}" height="${NODE}" rx="6"/>
      ${way ? `<text class="way-mark" x="${h - 2}" y="${-h + 14}" text-anchor="end">${layer === "surface" ? "↓" : "↑"}</text>` : ""}
      <text class="label" y="${h + 17}" text-anchor="middle">${label}</text></g>`;
  });
  return `<svg id="map-svg" xmlns="http://www.w3.org/2000/svg" data-w="${cols * CELL}" data-h="${rows * CELL}">
    <defs><clipPath id="clip"><rect x="${-NODE / 2}" y="${-NODE / 2}" width="${NODE}" height="${NODE}" rx="6"/></clipPath>
      <marker id="arrow" viewBox="0 0 10 10" refX="24" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse" markerUnits="strokeWidth"><path d="M0,0 L10,5 L0,10 z"/></marker></defs>
    <g id="vp"><rect class="sea" x="0" y="0" width="${cols * CELL}" height="${rows * CELL}" rx="16"/>${edges.join("")}${nodes.join("")}</g></svg>`;
}

function mapPage(id) {
  if (id && D.areas[id] && mapPos(id)) {
    mapState.layer = homeLayer(id);
    mapState.sel = id;
  } else mapState.sel = null;
  const legend = ["walk", "climb", "swim"].map((k) =>
    `<span><svg width="28" height="10"><path class="edge ${k}" d="M2,5 L26,5"/></svg>${KIND_LABEL[k]}</span>`).join("");
  return `<div class="map-page layer-${mapState.layer}">
    <div class="map-bar"><div class="seg dark" role="group" aria-label="Layer">${[["surface", "Surface"], ["under", "Underground"]]
      .map(([k, t]) => `<button data-action="map-layer" data-v="${k}" class="${mapState.layer === k ? "on" : ""}">${t}</button>`).join("")}</div>
      <div class="legend">${legend}</div></div>
    <div id="map-box" class="map-box">${mapSvg(mapState.layer)}
      <div class="map-zoom"><button data-action="map-zoom" data-v="1.4" aria-label="Zoom in">+</button><button data-action="map-zoom" data-v="0.7" aria-label="Zoom out">−</button><button data-action="map-fit">Show all</button></div>
      <div id="map-sheet" class="sheet hidden"></div></div></div>`;
}

// ---- view transform (drag to pan, pinch / wheel to zoom) ---------------------------------------------------------
function mapApply() {
  const t = mapState.t;
  $("#vp")?.setAttribute("transform", `translate(${t.x},${t.y}) scale(${t.k})`);
}
function mapSize() {
  const svg = $("#map-svg");
  return { W: svg.clientWidth, H: svg.clientHeight, w: +svg.dataset.w, h: +svg.dataset.h };
}
function mapFit() {
  const { W, H, w, h } = mapSize();
  const k = Math.min(W / w, H / h) * 0.96;
  mapState.t = { k, x: (W - w * k) / 2, y: (H - h * k) / 2 };
  mapApply();
}
function mapCenter(id, k = mapState.t?.k ?? 1) {
  const p = MAP_LAYOUT[mapState.layer][id];
  if (!p) return mapFit();
  const { W, H } = mapSize();
  // centre in the part of the map the info panel leaves free (bottom sheet on phones, side panel on wide screens)
  const sheet = $("#map-sheet");
  const open = sheet && !sheet.classList.contains("hidden");
  const side = open && sheet.offsetHeight > H * 0.9;
  const fw = W - (side ? sheet.offsetWidth : 0);
  const fh = H - (open && !side ? sheet.offsetHeight : 0);
  mapState.t = { k, x: fw / 2 - (p[0] + 0.5) * CELL * k, y: Math.max(fh, 160) / 2 - (p[1] + 0.5) * CELL * k };
  mapApply();
}
function mapZoom(f, cx, cy) {
  const t = mapState.t;
  const k = Math.min(2.5, Math.max(0.25, t.k * f));
  const { W, H } = mapSize();
  cx ??= W / 2;
  cy ??= H / 2;
  mapState.t = { k, x: cx - ((cx - t.x) * k) / t.k, y: cy - ((cy - t.y) * k) / t.k };
  mapApply();
}

function mapMount() {
  const box = $("#map-box");
  const svg = $("#map-svg");
  const { W, H, w, h } = mapSize();
  // phone: start at a readable size on the chosen area (or the Beach); wide screens: the whole layer if it reads
  const fitK = Math.min(W / w, H / h);
  if (mapState.sel) mapSelect(mapState.sel, { center: true, k: Math.max(fitK, 0.9) });
  else if (fitK >= 0.7) mapFit();
  else mapCenter(mapState.layer === "under" ? "Env_MidChamber" : "Env_Beach", 0.9);

  const pts = new Map();
  let moved = 0;
  let last = null;
  const mid = () => {
    const [a, b] = [...pts.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  svg.addEventListener("pointerdown", (e) => {
    const r = svg.getBoundingClientRect();
    pts.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
    svg.setPointerCapture(e.pointerId);
    if (pts.size === 1) moved = 0;
    last = pts.size === 2 ? mid() : null;
  });
  svg.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    const r = svg.getBoundingClientRect();
    const p = { x: e.clientX - r.left, y: e.clientY - r.top };
    const prev = pts.get(e.pointerId);
    pts.set(e.pointerId, p);
    if (pts.size === 1) {
      moved += Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y);
      mapState.t.x += p.x - prev.x;
      mapState.t.y += p.y - prev.y;
      mapApply();
    } else if (pts.size === 2 && last) {
      const m = mid();
      moved += 99;
      mapState.t.x += m.x - last.x;
      mapState.t.y += m.y - last.y;
      mapZoom(m.d / (last.d || m.d), m.x, m.y);
      last = m;
    }
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    last = pts.size === 2 ? mid() : null;
    if (pts.size || moved > 8) return;
    const node = document.elementFromPoint(e.clientX, e.clientY)?.closest(".node");
    if (!node) return mapSelect(null);
    const id = node.dataset.id;
    if (homeLayer(id) !== mapState.layer) return mapSwitch(homeLayer(id), id);
    mapSelect(id);
  };
  svg.addEventListener("pointerup", up);
  svg.addEventListener("pointercancel", (e) => pts.delete(e.pointerId));
  box.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = svg.getBoundingClientRect();
    mapZoom(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
}

function mapSwitch(layer, id = null) {
  mapState.layer = layer;
  mapState.sel = null;
  const page = $(".map-page");
  page.className = `map-page layer-${layer}`;
  page.querySelectorAll("[data-action='map-layer']").forEach((b) => b.classList.toggle("on", b.dataset.v === layer));
  $("#map-svg").outerHTML = mapSvg(layer);
  mapState.t = null;
  mapSelect(null);
  mapState.sel = id;
  mapMount();
}

function mapSelect(id, { center = false, k } = {}) {
  mapState.sel = id;
  const svg = $("#map-svg");
  svg.classList.toggle("has-sel", !!id);
  svg.querySelectorAll(".node").forEach((n) => n.classList.remove("sel", "near"));
  svg.querySelectorAll(".edge").forEach((p) => p.classList.toggle("on", !!id && (p.dataset.a === id || p.dataset.b === id)));
  const sheet = $("#map-sheet");
  const hash = id ? `#/map/${id}` : "#/map";
  if (location.hash !== hash) history.replaceState(null, "", hash);
  $("#main").dataset.route = hash;
  state.base = hash;
  if (!id) {
    sheet.classList.add("hidden");
    sheet.innerHTML = "";
    return;
  }
  svg.querySelector(`.node[data-id="${id}"]`)?.classList.add("sel");
  svg.querySelectorAll(".edge.on").forEach((p) =>
    svg.querySelector(`.node[data-id="${p.dataset.a === id ? p.dataset.b : p.dataset.a}"]`)?.classList.add("near"));
  const a = D.areas[id];
  const route = routeFrom("Env_Beach", id);
  sheet.innerHTML = `<div class="sheet-head"><div><h2>${esc(a.n)}</h2>${a.n2 ? `<p class="n2">${esc(a.n2)}</p>` : ""}</div>
      <a class="btn" href="#/area/${id}">Open area</a><button class="close" data-action="map-close" aria-label="Close">X</button></div>
    ${route && route.length > 1 ? `<p class="route">${routeLine(route, (n) => `href="#" data-action="map-go" data-id="${n}"`)}</p>` : ""}
    ${trips(id).map((t) => tripRow(t, (to) => (mapPos(to) ? `href="#" data-action="map-go" data-id="${to}"` : `href="#/area/${to}"`))).join("")}`;
  sheet.classList.remove("hidden");
  sheet.scrollTop = 0;
  if (center) mapCenter(id, k);
}
