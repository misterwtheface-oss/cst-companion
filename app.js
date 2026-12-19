/*
  app.js — CST Companion (SPEC.md § 6). Vanilla, explicit re-render, one delegated click handler.
  Pages (#/, #/area/<id>, #/card/<id>) render into #main; overlays (#/act/<n>, #/bp/<id>) stack on #overlay-root
  above the page they were opened from. Back = history.back(), one layer at a time (NAV-4). Scroll is remembered
  per route and restored after every render (A-no-scroll-reset). Data: window.CST (data/data.js, SPEC § 3).
*/
"use strict";

// script flags that hide a feature (house meaning of "feature toggle"; SPEC § 6.6)
const FEATURES = { hazards: true, exploration: true, improvements: false, skillSwitch: true };

const D = window.CST;
const $ = (sel, root = document) => root.querySelector(sel);
const state = { skilled: localStorage.getItem("cst.skilled") === "1", base: "#/", scroll: {} };

// ---- helpers --------------------------------------------------------------------------------------------------
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const view = (p) => (Array.isArray(p) ? p[state.skilled ? 1 : 0] : p ?? 0);
const card = (id) => D.cards[id] || { n: id };
const cardName = (id) => card(id).n;
const areaName = (id) => {
  const a = D.areas[id];
  return a ? a.n + (a.n2 ? ` · ${a.n2}` : "") : id;
};
const art = (key, full = false) => (key && D.art[key] ? D.art[key][full ? 0 : 1] || D.art[key][0] : null);

// SPEC § 6.3: whole percent; one decimal below 1 %; "<0.1%" above 0 but rounding to 0
function pct(p) {
  const v = p * 100;
  if (v <= 0) return "0%";
  if (v < 0.05) return "<0.1%";
  if (v < 1) return `${v.toFixed(1)}%`;
  return `${Math.round(v)}%`;
}
const range = (lo, hi) => (lo === hi ? `${lo}` : `${lo}-${hi}`);
function minutes(m) {
  if (!m) return "instant";
  const h = Math.floor(m / 60);
  return h ? `${h}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`;
}

// one shared magnitude bar (A-magnitude-bars): value as a share of the largest value of that field in the list
const bar = (v, max) => `<span class="bar"><i style="width:${max > 0 ? (100 * v) / max : 0}%"></i></span>`;

function tile(id, href = `#/card/${id}`, note = "") {
  const c = card(id);
  const img = art(c.img);
  return `<a class="tile" href="${href}">${img ? `<img src="${img}" alt="" loading="lazy">` : `<span class="noart"></span>`}<span>${esc(c.n)}${note ? `<small>${esc(note)}</small>` : ""}</span></a>`;
}
const section = (title, body) => (body ? `<section><h2>${esc(title)}</h2>${body}</section>` : "");
const actLink = (i) => {
  const a = D.actions[i];
  return `<a class="row" href="#/act/${i}"><span>${esc(a.n || "(automatic)")}</span><small>${esc(cardName(a.c))} · ${minutes(a.min)}</small></a>`;
};

// ---- travel (shared by the area page and the map) --------------------------------------------------------------
// one trip per (destination, action): a climb has several outcomes that all land you there, some with a fall wound
const TRAVEL_KIND = (name) => (/^climb/i.test(name) ? "climb" : /^swim/i.test(name) ? "swim" : "walk");
const KIND_LABEL = { walk: "Walk", climb: "Climb", swim: "Swim" };

function trips(id) {
  const a = D.areas[id];
  const seen = new Map();
  for (const l of a?.links || []) {
    if (l.to === id) continue; // extract attributes a return card to its own area (Jungle Highlands); not a real trip
    const k = `${l.to}|${l.a}`;
    if (seen.has(k)) continue;
    const act = D.actions[l.a];
    const lands = (act.out || []).filter((o) => (o.it || []).some((x) => x.c === l.to));
    const arrive = lands.length ? lands.reduce((s, o) => s + view(o.p), 0) : l.p;
    const hurt = lands.filter((o) => o.it.some((x) => x.c.startsWith("Event_"))).reduce((s, o) => s + view(o.p), 0);
    const placed = (a.cards || []).find((x) => x.c === l.via);
    seen.set(k, { to: l.to, a: l.a, via: l.via, kind: TRAVEL_KIND(act.n || ""), min: act.min ?? l.min, arrive, hurt,
      need: reqText(act.req), how: placed ? placed.how : [] });
  }
  return [...seen.values()];
}

// stat requirements as the game checks them: value within [lo, hi] inclusive (02_actions_drops.md § 2)
function reqText(req) {
  return (req?.stats || []).map((s) => {
    const n = D.stats[s.s] || s.s;
    const [lo, hi] = s.r;
    return lo > 0 && hi >= 100 ? `${n} ${lo}+` : lo <= 0 ? `${n} ${hi} or less` : `${n} ${lo}-${hi}`;
  });
}

// how a card comes to be in an area (SPEC § 3.1); `to` names the far side for a path card that arrives with you
function howText(codes, to) {
  return codes.map((h) => {
    const [k, v] = h.split(/:(.*)/);
    if (k === "s") return "From the start";
    if (k === "x") return `Explore ${v}%`;
    if (k === "f") return "Exploring";
    if (k === "r") return to && to !== "previous" ? `Arrive from ${areaShort(to)}` : "Arrives with you";
    if (k === "p" || k === "t") return `From ${cardName(v)}`;
    if (k === "e") return "Area event";
    return h;
  });
}

const areaShort = (id) => {
  const a = D.areas[id];
  if (!a) return id;
  return a.n2 && !/^(from |built$)/.test(a.n2) ? a.n2 : a.n; // map labels: "Crystal Chamber", not "High Chamber"
};

// link(to) gives the row's target attributes (the map selects the area instead of opening it)
function tripRow(t, link = (to) => `href="#/area/${to}"`) {
  const prev = t.to === "previous";
  const bits = [KIND_LABEL[t.kind], minutes(t.min)];
  if (t.hurt > 0) bits.push(`fall ${pct(t.hurt)}`);
  bits.push(...t.need);
  const found = howText(t.how.filter((h) => h !== "s").sort((x, y) => (y[0] === "x") - (x[0] === "x")), t.to);
  if (found.length) bits.push(found.map((f, i) => (i ? f[0].toLowerCase() + f.slice(1) : f)).join(" or "));
  return `<a class="row trip ${t.kind}" ${prev ? 'href="#/"' : link(t.to)}><span>${esc(prev ? "Back to where you came from" : areaName(t.to))}</span><small>${esc(bits.join(" · "))}</small>${t.arrive < 0.9995 ? `<b>${pct(t.arrive)}</b>` : ""}</a>`;
}

// easiest route from the Beach: each trip costs 1, plus 5 x its chance to fail and 2 x its chance of a fall wound
// (at the current skills view), so a sure walk round beats a 5% cliff climb
function routeFrom(start, goal) {
  const cost = { [start]: 0 };
  const prev = { [start]: null };
  const open = new Set([start]);
  while (open.size) {
    const cur = [...open].reduce((a, b) => (cost[a] <= cost[b] ? a : b));
    open.delete(cur);
    if (cur === goal) break;
    for (const t of trips(cur)) {
      if (!D.areas[t.to]) continue;
      const c = cost[cur] + 1 + 5 * (1 - t.arrive) + 2 * t.hurt;
      if (!(t.to in cost) || c < cost[t.to]) { cost[t.to] = c; prev[t.to] = cur; open.add(t.to); }
    }
  }
  if (!(goal in prev)) return null;
  const path = [];
  for (let n = goal; n; n = prev[n]) path.unshift(n);
  return path;
}
const routeLine = (path, link = (n) => `href="#/area/${n}"`) =>
  path.map((n, i) => (i === path.length - 1 ? `<b>${esc(areaShort(n))}</b>` : `<a ${link(n)}>${esc(areaShort(n))}</a>`)).join(" → ");

// ---- pages ----------------------------------------------------------------------------------------------------
const areaOrder = Object.keys(D.areas).sort(
  (a, b) =>
    (D.areas[a].hops ?? 99) - (D.areas[b].hops ?? 99) ||
    areaName(a).localeCompare(areaName(b))
);
const areaGroup = (id) => (D.areas[id].built ? "built" : (typeof MAP_HOME !== "undefined" && MAP_HOME[id]) || "surface");

function areaTile(id) {
  const a = D.areas[id];
  const img = art(a.img);
  return `<a class="tile" href="#/area/${id}">${img ? `<img src="${img}" alt="" loading="lazy">` : `<span class="noart"></span>`}<span>${esc(a.n)}${a.n2 ? `<small>${esc(a.n2)}</small>` : ""}</span></a>`;
}

function home() {
  const q = (state.q || "").trim().toLowerCase();
  const areas = areaOrder.filter((id) => !q || areaName(id).toLowerCase().includes(q));
  const cards = q
    ? Object.keys(D.cards)
        .filter((id) => !id.startsWith("Env_") && cardName(id).toLowerCase().includes(q) &&
          (D.idx.src[id] || D.idx.made[id] || D.idx.area_of[id]))
        .sort((a, b) => cardName(a).localeCompare(cardName(b)))
        .slice(0, 60)
    : [];
  const group = (g) => `<div class="grid">${areas.filter((id) => areaGroup(id) === g).map(areaTile).join("")}</div>`;
  const has = (g) => areas.some((id) => areaGroup(id) === g);
  return `<div class="home-top"><input id="q" class="search" type="search" placeholder="Search areas and cards" value="${esc(state.q || "")}">
      <a class="btn" href="#/map">Open the map</a></div>
    ${has("surface") ? section("Island", group("surface")) : ""}
    ${has("under") ? section("Underground", group("under")) : ""}
    ${has("built") ? section("Built", group("built")) : ""}
    ${cards.length ? section("Cards", `<div class="grid">${cards.map((id) => tile(id)).join("")}</div>`) : ""}`;
}

// where a drop comes from: "pull" = a button on the area's own cards (explore, forage, dive: the deck draw),
// "item" = dragging something onto a card (fishing rod, dynamite), "event" = a one-off (event pop-up, or a card
// used up when opened). The headline chance is the best pull on a fresh deck; outcomes with `uses` drop out of the
// deck once drawn that many times, so the live rate shifts as the area is worked ("runs out after n").
const SOURCE_ORDER = ["pull", "item", "event"];
function sourceKind(a) {
  const c = card(a.c);
  if (c.t === "Event" || (/^D/.test(a.chg || "") && c.t !== "Location" && c.t !== "Explorable")) return "event";
  return a.k === "d" ? "item" : "pull";
}
const usedWith = (a) => [...(a.useTags || []).map((t) => D.tags[t]?.n || t), ...(a.use || []).map(cardName)][0];
function runsOut(a, it) {
  const outs = (a.out || []).filter((o) => (o.it || []).some((x) => x.c === it));
  return outs.length && outs.every((o) => o.uses) ? outs.reduce((s, o) => s + o.uses[1], 0) : 0;
}
function sourceText(a, it, p) {
  const k = sourceKind(a);
  const name = k === "event" ? cardName(a.c) : `${cardName(a.c)} · ${a.n || "automatic"}`;
  const w = k === "item" && usedWith(a) ? ` with ${usedWith(a)}` : "";
  return { name: name + w, p };
}

// split = Found here (grouped by source kind); hazards keep one list by best chance
function resourceList(pool, split = false) {
  const rows = Object.entries(pool || {}).map(([it, acts]) => {
    const scored = acts.map((i) => ({ i, a: D.actions[i], p: itemChance(D.actions[i], it) })).sort((x, y) => y.p - x.p);
    const kinds = SOURCE_ORDER.filter((k) => scored.some((x) => sourceKind(x.a) === k));
    const kind = split ? kinds[0] : "pull";
    const main = split ? scored.find((x) => sourceKind(x.a) === kind) : scored[0];
    const also = split ? scored.filter((x) => x !== main && sourceKind(x.a) !== kind) : [];
    return { it, kind, main, also, best: main?.p || 0 };
  });
  const list = (rs) => {
    rs.sort((x, y) => y.best - x.best);
    const max = Math.max(0, ...rs.map((r) => r.best));
    return rs.map((r) => {
      const n = runsOut(r.main.a, r.it);
      const others = [...new Map(r.also.map((x) => { const t = sourceText(x.a, r.it, x.p); return [t.name, t]; })).values()]
        .slice(0, 2).map((t) => `${t.name} ${pct(t.p)}`);
      const bits = [sourceText(r.main.a, r.it).name, n ? `runs out after ${n}` : "", others.length ? `also ${others.join(", ")}` : ""];
      return `<a class="row" href="#/card/${r.it}"><span>${esc(cardName(r.it))}</span>${bar(r.best, max)}<b>${pct(r.best)}</b><small>${esc(bits.filter(Boolean).join(" · "))}</small></a>`;
    }).join("");
  };
  if (!split) return list(rows);
  return Object.fromEntries(SOURCE_ORDER.map((k) => [k, list(rows.filter((r) => r.kind === k))]));
}
// chance of at least one of the item from one action = sum over its outcomes (outcomes are exclusive)
const itemChance = (a, it) =>
  (a.out || []).reduce((s, o) => s + (o.it || []).filter((x) => x.c === it).reduce((t, x) => t + view(x.p), 0) +
    (o.liq && o.liq.c === it ? view(o.p) : 0), 0);

function areaPage(id) {
  const a = D.areas[id];
  if (!a) return notFound();
  const img = art(a.img, true);
  const route = a.built ? null : routeFrom("Env_Beach", id);
  const onMap = typeof MAP_HOME !== "undefined" && mapPos(id);
  return `<div class="hero">${img ? `<img src="${img}" alt="">` : ""}<div class="hero-text"><h1>${esc(a.n)}</h1>${a.n2 ? `<p class="n2">${esc(a.n2)}</p>` : ""}
      ${route && route.length > 1 ? `<p class="route">${routeLine(route)}</p>` : ""}
      ${onMap ? `<a class="btn" href="#/map/${id}">Show on the map</a>` : ""}</div></div>
    ${section("Paths", trips(id).map((t) => tripRow(t)).join(""))}
    ${(() => {
      const r = resourceList(a.res, true);
      return section("Found here", r.pull) + section("Found with an item", r.item) + section("From events", r.event);
    })()}
    ${section("Things to do", thingsToDo(a))}
    ${FEATURES.exploration ? section("Exploring", exploring(a)) : ""}
    ${FEATURES.hazards ? section("Hazards", resourceList(a.haz)) : ""}
    ${section("Cards here", `<div class="grid">${(a.cards || []).filter((x) => !(a.links || []).some((l) => l.via === x.c))
      .map((x) => tile(x.c, `#/card/${x.c}`, howText(x.how).join(" · "))).join("")}</div>`)}`;
}

// ARE-4: actions grouped by the card they sit on
function thingsToDo(a) {
  const by = new Map();
  const travel = new Set((a.links || []).map((l) => l.a)); // trips are listed under Paths
  for (const i of a.acts || []) {
    const act = D.actions[i];
    if (act.k === "a" || act.k === "m" || !act.n || travel.has(i)) continue;
    if (!by.has(act.c)) by.set(act.c, []);
    by.get(act.c).push(i);
  }
  return [...by].map(([c, acts]) => `<div class="group"><h3><a href="#/card/${c}">${esc(cardName(c))}</a></h3>${acts.map((i) => {
    const act = D.actions[i];
    return `<a class="row" href="#/act/${i}"><span>${esc(act.n)}</span><small>${esc([minutes(act.min), ...reqText(act.req)].join(" · "))}</small></a>`;
  }).join("")}</div>`).join("");
}

// ARE-7: the explore action and its milestones in order
function exploring(a) {
  if (!a.ex) return "";
  const acts = D.actions.map((x, i) => [x, i]).filter(([x]) => x.c === a.ex);
  const go = acts.filter(([x]) => x.ex);
  const ms = acts.filter(([x]) => x.k === "m").sort(([x], [y]) => x.at - y.at);
  return go.map(([x, i]) => `<a class="row" href="#/act/${i}"><span>${esc(x.n)}</span><small>${esc([minutes(x.min), `+${+(x.ex * 100).toFixed(1)}% explored`, x.finds ? `${range(...x.finds)} finds` : "", ...reqText(x.req)].filter(Boolean).join(" · "))}</small></a>`).join("") +
    ms.map(([x, i]) => `<a class="row" href="#/act/${i}"><span>${esc(x.n)}</span><b>${Math.round(x.at * 100)}%</b></a>`).join("");
}

// one row per blueprint / recipe (a blueprint can use the same card in several stages)
const uniqRefs = (refs) => [...new Map((refs || []).map((r) => [r.bp ? `bp:${r.bp}` : `rc:${r.rc}`, r])).values()];

function refRow(r) {
  if (r.bp) return `<a class="row" href="#/bp/${r.bp}"><span>${esc(D.bps[r.bp]?.n || r.bp)}</span><small>Blueprint${r.keep ? " · kept" : ""}</small></a>`;
  const rc = D.recipes[r.rc];
  return `<a class="row" href="#/card/${rc.ck}"><span>${esc(rc.n || cardName(rc.ck))}</span><small>${esc(cardName(rc.ck))} · ${minutes(rc.min)}</small></a>`;
}

function cardPage(id) {
  const c = D.cards[id];
  if (!c) return notFound();
  const img = art(c.img, true);
  const found = (D.idx.src[id] || []).map((i) => ({ i, p: itemChance(D.actions[i], id) }));
  const max = Math.max(0, ...found.map((f) => f.p));
  const own = D.actions.map((a, i) => (a.c === id && a.k !== "a" ? i : -1)).filter((i) => i >= 0);
  return `<div class="hero card-hero">${img ? `<img src="${img}" alt="">` : ""}<div><h1>${esc(c.n)}</h1><p>${esc(c.d || "")}</p>
      ${(D.idx.area_of[id] || []).map((a) => `<a class="chip" href="#/area/${a}">${esc(areaName(a))}</a>`).join("")}</div></div>
    ${section("Found in", found.sort((a, b) => b.p - a.p).map((f) => {
      const a = D.actions[f.i];
      return `<a class="row" href="#/act/${f.i}"><span>${esc(cardName(a.c))}</span><small>${esc(a.n)}</small>${bar(f.p, max)}<b>${pct(f.p)}</b></a>`;
    }).join(""))}
    ${section("Made by", uniqRefs(D.idx.made[id]).map(refRow).join(""))}
    ${section("Used in", uniqRefs(D.idx.used[id]).map(refRow).join(""))}
    ${section("Actions", own.map(actLink).join(""))}`;
}

const notFound = () => `<p class="empty">Not found. <a href="#/">Back to areas</a></p>`;

// ---- overlays -------------------------------------------------------------------------------------------------
function actOverlay(i) {
  const a = D.actions[i];
  if (!a) return notFound();
  const outs = (a.out || []).filter((o) => view(o.p) > 0 || (o.it || []).length);
  const max = Math.max(0, ...outs.map((o) => view(o.p)));
  return `<h1>${esc(a.n || "(automatic)")}</h1><p class="sub"><a href="#/card/${a.c}">${esc(cardName(a.c))}</a> · ${minutes(a.min)}</p>
    ${a.use?.length || a.useTags?.length ? `<p class="sub">Use with: ${[...(a.useTags || []).map((t) => D.tags[t]?.n || t), ...(a.use || []).map(cardName)].map(esc).join(", ")}</p>` : ""}
    ${outs.map((o) => `<div class="outcome"><div class="row"><span>${esc(o.n || "Result")}</span>${bar(view(o.p), max)}<b>${pct(view(o.p))}</b></div>
      ${(o.it || []).map((x) => `<a class="row item" href="#/card/${x.c}"><span>${esc(cardName(x.c))} ×${range(x.lo, x.hi)}</span><b>${pct(view(x.p))}</b></a>`).join("")}
      ${o.liq ? `<a class="row item" href="#/card/${o.liq.c}"><span>${esc(cardName(o.liq.c))} ${range(o.liq.lo, o.liq.hi)}</span></a>` : ""}</div>`).join("")}`;
}

function bpOverlay(id) {
  const b = D.bps[id];
  if (!b) return notFound();
  return `<h1>${esc(b.n)}</h1><p class="sub">${b.res_h ? `Research ${b.res_h}h · ` : ""}${minutes(b.min)} per stage</p>
    ${(b.st || []).map((st, n) => section(`Stage ${n + 1}`, st.map((e) =>
      `<div class="row"><span>${e.q}× ${esc(e.g || cardName(e.cs[0]))}</span><small>${esc(e.cs.slice(0, 6).map(cardName).join(", "))}${e.cs.length > 6 ? "…" : ""}</small></div>`).join(""))).join("")}
    ${section("Makes", (b.out || []).map((o) => tile(o.c)).join(""))}`;
}

// ---- router ---------------------------------------------------------------------------------------------------
const PAGES = { "": home, area: areaPage, card: cardPage, map: mapPage };
const MOUNT = { map: () => mapMount() }; // pages with live behaviour after their HTML is in place
const OVERLAYS = { act: actOverlay, bp: bpOverlay };

function parse(hash) {
  const [, kind = "", id = ""] = (hash || "#/").split("/");
  return { kind, id: decodeURIComponent(id) };
}

function render() {
  const { kind, id } = parse(location.hash);
  const root = $("#overlay-root");
  if (OVERLAYS[kind]) {
    root.innerHTML = `<div class="backdrop" data-action="back"></div><div class="panel"><button class="close" data-action="back" aria-label="Close">X</button><div class="panel-body">${OVERLAYS[kind](id)}</div></div>`;
    root.classList.remove("hidden");
    $(".panel-body", root).scrollTop = state.scroll[location.hash] || 0;
    if (!$("#main").dataset.route) paint(state.base); // deep link straight to an overlay: paint home under it
    return;
  }
  root.classList.add("hidden");
  root.innerHTML = "";
  if (kind === "map" && $(".map-page") && D.areas[id] && mapPos(id)) {
    // another area picked while the map is up (Back through choices): move the selection, keep the view
    if (homeLayer(id) !== mapState.layer) mapSwitch(homeLayer(id), id);
    else mapSelect(id, { center: true });
    return;
  }
  paint(location.hash || "#/");
}

function paint(hash) {
  const main = $("#main");
  if (main.dataset.route === hash) return; // same page under a closed overlay: keep its DOM and scroll
  const { kind, id } = parse(hash);
  main.innerHTML = (PAGES[kind] || notFound)(id);
  main.dataset.route = hash;
  state.base = hash;
  document.body.classList.toggle("on-map", kind === "map");
  MOUNT[kind]?.();
  requestAnimationFrame(() => window.scrollTo(0, state.scroll[hash] || 0));
}

function rememberScroll() {
  const root = $("#overlay-root");
  if (!root.classList.contains("hidden")) {
    const body = $(".panel-body", root);
    if (body) state.scroll[location.hash] = body.scrollTop;
  } else state.scroll[location.hash || "#/"] = window.scrollY;
}

function skills() {
  if (!FEATURES.skillSwitch) return;
  $("#skills").innerHTML = ["Skills 0", "Skills max"]
    .map((t, i) => `<button data-action="skills" data-v="${i}" class="${state.skilled === !!i ? "on" : ""}">${t}</button>`)
    .join("");
}

function refresh() {
  // re-render in place (skills switch): keep every scroller where it is
  const y = window.scrollY;
  const body = $("#overlay-root .panel-body");
  const by = body ? body.scrollTop : 0;
  $("#main").dataset.route = "";
  render();
  window.scrollTo(0, y);
  const nb = $("#overlay-root .panel-body");
  if (nb) nb.scrollTop = by;
}

// ---- boot -----------------------------------------------------------------------------------------------------
(function boot() {
  const css = [];
  if (D.fonts.body) css.push(`@font-face{font-family:"Liberation Sans";src:url("${D.fonts.body}") format("woff2");font-display:swap}`);
  if (D.fonts.head) css.push(`@font-face{font-family:"Lezerno";src:url("${D.fonts.head}") format("woff2");font-display:swap}`);
  const vars = Object.entries(D.ui).map(([k, v]) => `--ui-${k}:url("${v}")`).join(";");
  css.push(`:root{${vars}}`);
  const style = document.createElement("style");
  style.textContent = css.join("\n");
  document.head.appendChild(style);

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-action],a[href^='#/']");
    if (!t) return;
    if (t.matches("a") && !t.dataset.action) return rememberScroll();
    e.preventDefault();
    if (t.dataset.action === "back") history.length > 1 ? history.back() : (location.hash = state.base);
    if (t.dataset.action === "map-layer") mapSwitch(t.dataset.v);
    if (t.dataset.action === "map-zoom") mapZoom(+t.dataset.v);
    if (t.dataset.action === "map-fit") mapFit();
    if (t.dataset.action === "map-close") mapSelect(null);
    if (t.dataset.action === "map-go") {
      const id = t.dataset.id;
      if (homeLayer(id) !== mapState.layer) mapSwitch(homeLayer(id), id);
      else mapSelect(id, { center: true });
    }
    if (t.dataset.action === "skills") {
      state.skilled = t.dataset.v === "1";
      localStorage.setItem("cst.skilled", state.skilled ? "1" : "0");
      skills();
      refresh();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#overlay-root").classList.contains("hidden")) history.back();
  });
  document.addEventListener("input", (e) => {
    if (e.target.id !== "q") return;
    state.q = e.target.value;
    const pos = e.target.selectionStart;
    $("#main").dataset.route = "";
    paint("#/");
    const q = $("#q");
    q.focus();
    q.setSelectionRange(pos, pos);
  });
  addEventListener("hashchange", render);
  skills();
  render();
})();
