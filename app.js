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
  return a ? a.n + (a.n2 ? ` — ${a.n2}` : "") : id;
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

function tile(id, href = `#/card/${id}`) {
  const c = card(id);
  const img = art(c.img);
  return `<a class="tile" href="${href}">${img ? `<img src="${img}" alt="" loading="lazy">` : `<span class="noart"></span>`}<span>${esc(c.n)}</span></a>`;
}
const section = (title, body) => (body ? `<section><h2>${esc(title)}</h2>${body}</section>` : "");
const actLink = (i) => {
  const a = D.actions[i];
  return `<a class="row" href="#/act/${i}"><span>${esc(a.n || "(automatic)")}</span><small>${esc(cardName(a.c))} · ${minutes(a.min)}</small></a>`;
};

// ---- pages ----------------------------------------------------------------------------------------------------
const areaOrder = Object.keys(D.areas).sort(
  (a, b) =>
    (D.areas[a].built ? 1 : 0) - (D.areas[b].built ? 1 : 0) ||
    (D.areas[a].hops ?? 99) - (D.areas[b].hops ?? 99) ||
    areaName(a).localeCompare(areaName(b))
);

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
  return `<input id="q" class="search" type="search" placeholder="Search areas and cards" value="${esc(state.q || "")}">
    ${section("Areas", `<div class="grid">${areas.map((id) => {
      const img = art(D.areas[id].img);
      return `<a class="tile" href="#/area/${id}">${img ? `<img src="${img}" alt="" loading="lazy">` : `<span class="noart"></span>`}<span>${esc(areaName(id))}</span></a>`;
    }).join("")}</div>`)}
    ${cards.length ? section("Cards", `<div class="grid">${cards.map((id) => tile(id)).join("")}</div>`) : ""}`;
}

function resourceList(pool) {
  const rows = Object.entries(pool || {}).map(([it, acts]) => {
    const best = Math.max(...acts.map((i) => itemChance(D.actions[i], it)));
    return { it, acts, best };
  });
  const max = Math.max(0, ...rows.map((r) => r.best));
  return rows
    .map((r) => `<a class="row" href="#/card/${r.it}"><span>${esc(cardName(r.it))}</span>${bar(r.best, max)}<b>${pct(r.best)}</b></a>`)
    .join("");
}
// chance of at least one of the item from one action = sum over its outcomes (outcomes are exclusive)
const itemChance = (a, it) =>
  (a.out || []).reduce((s, o) => s + (o.it || []).filter((x) => x.c === it).reduce((t, x) => t + view(x.p), 0) +
    (o.liq && o.liq.c === it ? view(o.p) : 0), 0);

function areaPage(id) {
  const a = D.areas[id];
  if (!a) return notFound();
  const img = art(a.img, true);
  const links = (a.links || [])
    .map((l) => `<a class="row" href="${l.to === "previous" ? "#/" : `#/area/${l.to}`}"><span>${esc(l.to === "previous" ? "Back to where you came from" : areaName(l.to))}</span><small>${esc(cardName(l.via))} · ${minutes(l.min)}</small><b>${pct(l.p)}</b></a>`)
    .join("");
  return `<div class="hero">${img ? `<img src="${img}" alt="">` : ""}<h1>${esc(areaName(id))}</h1></div>
    ${section("Found here", resourceList(a.res))}
    ${section("Things to do", (a.acts || []).filter((i) => D.actions[i].k !== "a").map(actLink).join(""))}
    ${section("Paths", links)}
    ${FEATURES.hazards ? section("Hazards", resourceList(a.haz)) : ""}
    ${section("Cards here", `<div class="grid">${(a.cards || []).map((x) => tile(x.c)).join("")}</div>`)}`;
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
const PAGES = { "": home, area: areaPage, card: cardPage };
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
  paint(location.hash || "#/");
}

function paint(hash) {
  const main = $("#main");
  if (main.dataset.route === hash) return; // same page under a closed overlay: keep its DOM and scroll
  const { kind, id } = parse(hash);
  main.innerHTML = (PAGES[kind] || notFound)(id);
  main.dataset.route = hash;
  state.base = hash;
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
    if (t.matches("a")) return rememberScroll();
    if (t.dataset.action === "back") history.length > 1 ? history.back() : (location.hash = state.base);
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
