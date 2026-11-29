// sushilraj.dev/jaden — the page around the engine.
import { STRINGS, format } from "./i18n.js";
import { Field, FORM, geoToWorld, drawStatic } from "./field.js";
import { Engine } from "./engine.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const touch = matchMedia("(hover: none)").matches;
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

// ------------------------------------------------------------------------------------------------ language
let lang = (() => {
  const q = new URLSearchParams(location.search).get("lang");
  if (q === "ja" || q === "en") return q;
  const saved = store.get("jaden.lang");
  if (saved === "ja" || saved === "en") return saved;
  return (navigator.languages || [navigator.language || "en"]).some((l) => /^ja\b/i.test(l)) ? "ja" : "en";
})();
const t = (key, vars) => format(STRINGS[lang][key] ?? STRINGS.en[key] ?? key, vars);
const pct = (p, d = 0) => `${(p * 100).toFixed(d)}%`;
const num = (n) => Number(n).toLocaleString("en-US");

function applyLang() {
  document.documentElement.lang = lang;
  document.title = t("meta.title");
  for (const el of $$("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of $$("[data-i18n-html]")) el.innerHTML = t(el.dataset.i18nHtml);
  for (const el of $$("[data-i18n-attr]")) {
    for (const pair of el.dataset.i18nAttr.split(";")) {
      const [attr, key] = pair.split(":");
      el.setAttribute(attr, t(key));
    }
  }
  $("#langBtn").setAttribute("lang", lang === "ja" ? "en" : "ja");
  $("#mapCaption").innerHTML = t(touch ? "hero.caption.touch" : "hero.caption");
  splitWords($("#hero-title"));
  renderChips();
  renderStage();
  renderChart();
  updateEngineUI();
  if (lastRender) render(lastRender.tool, lastRender.out, lastRender.opts, true);
  if (tickShown) showTick(tickShown, true);
}

function splitWords(el) {
  let i = 0;
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) {
        const parts = lang !== "ja" ? child.textContent.split(/(\s+)/)
          : typeof Intl !== "undefined" && Intl.Segmenter                  // break Japanese only between words
            ? [...new Intl.Segmenter("ja", { granularity: "word" }).segment(child.textContent)].map((x) => x.segment)
            : [...child.textContent];
        const frag = document.createDocumentFragment();
        for (const p of parts) {
          if (!p) continue;
          if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(p)); continue; }
          const s = document.createElement("span");
          s.className = "w"; s.style.setProperty("--i", i++); s.textContent = p;
          frag.appendChild(s);
        }
        child.replaceWith(frag);
      } else if (child.nodeType === 1 && child.tagName !== "BR") walk(child);
    }
  };
  walk(el);
}

// ------------------------------------------------------------------------------------------------ data
let examples = { items: {} };
let meta = {};
const ex = (key) => examples.items[key];

// ------------------------------------------------------------------------------------------------ field and scenes
const canvas = $("#field");
let field = null;
try { field = new Field(canvas, { reducedMotion: reduced }); }
catch { document.documentElement.classList.add("no-webgl"); drawStatic(canvas, "data/field.json").catch(() => {}); }

const yawFor = (aspect) => (aspect > 1.15 ? 0.5 : aspect < 0.8 ? -0.38 : 0.12);
let heroState = null, consoleState = null, sceneName = "hero";
const SCENES = {
  hero: { form: FORM.MAP, window: $(".hero-window"), pitch: 0.6, yaw: yawFor, fit: () => heroState?.fit || "japan", gain: 1 },
  console: { form: FORM.MAP, window: $(".map-window"), pitch: 0.5, yaw: 0, fit: () => consoleState?.fit || "japan", gain: 1, minDist: 0.9 },
  stream: { form: FORM.STREAM, window: null, pitch: 0.32, yaw: 0, dist: 30, fit: { cx: 0, cy: 0 }, gain: 1.05 },
  sea: { form: FORM.SEA, window: null, pitch: 1.18, yaw: 0, dist: 15.5, fit: { cx: 0, cy: -9 }, gain: 0.85 },
  quiet: { form: FORM.MAP, window: null, pitch: 0, yaw: 0, fit: "japan", gain: 0.5, margin: 1.02, pings: true },
  // the footer: the towns gather into the name
  word: { form: FORM.WORD, window: $(".wordmark"), pitch: 0.16, yaw: 0, fit: () => field?.wordBox || "japan", gain: 1.1, margin: 1.05 },
};

function activateScene(name, section) {
  if (sceneName === name && section?.id === activeSection) return;
  sceneName = name; activeSection = section?.id;
  for (const a of $$(".nav a")) a.classList.toggle("on", a.dataset.nav === section?.id);
  if (field) {
    field.setScene(SCENES[name]);
    if (name === "hero") applyMapState(heroState);
    else if (name === "console") applyMapState(consoleState);
    else applyMapState(null);
  }
  if (name === "hero") tickerStart(); else tickerStop();
  if (name !== "hero" && name !== "console") hideHud();
}
let activeSection = "top";

function applyMapState(st) {
  if (!field || !field.ready) return;
  field.highlight(st?.hi || []);
  if (st?.focus) field.setFocus(st.focus.lat, st.focus.lon); else field.setFocus(null);
  setCallouts(st?.callouts || []);
  if (st?.alarm) field.flash();
}

function boxAround(lat, lon, half) {
  const [x, y] = geoToWorld(lat, lon);
  return { cx: x, cy: y, hx: half, hy: half };
}
function boxOf(points, pad = 0.4, minHalf = 0.3) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of points) {
    if (p?.lat == null) continue;
    const [x, y] = geoToWorld(p.lat, p.lon);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (!isFinite(x0)) return null;
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hx: Math.max(minHalf, (x1 - x0) / 2 + pad), hy: Math.max(minHalf, (y1 - y0) / 2 + pad) };
}
const muni = (code) => field?.byCode?.get(code) || null;
function muniLabel(code) {
  const m = muni(code);
  if (!m) return code || "";
  return lang === "en" && m.romaji ? `${m.romaji}, ${m.prefRomaji}` : `${m.pref}${m.name}`;
}
const codeIn = (s) => (String(s).match(/\((\d{6})\)/) || [])[1];

// ------------------------------------------------------------------------------------------------ callouts
const calloutRoot = $("#callouts");
let callouts = [], calloutRects = [];
function setCallouts(items) {
  calloutRoot.textContent = "";
  callouts = items.map((it) => {
    const el = document.createElement("div");
    el.className = `callout ${it.cls || ""} off`;
    el.innerHTML = it.count ? `<div class="callout-count">${it.html}</div>` : `<span class="stem"></span><span class="dot"></span><span class="tag">${it.html}</span>`;
    calloutRoot.appendChild(el);
    return { ...it, el };
  });
}
function windowVisible() {
  const el = SCENES[sceneName]?.window;
  if (!el) return true;
  const r = el.getBoundingClientRect();
  const seen = Math.min(innerHeight, r.bottom) - Math.max(0, r.top);
  return seen > Math.min(r.height, innerHeight) * 0.45;
}
function updateCallouts() {
  const show = field && field.ready && field.form.to === FORM.MAP && field.form.prog >= 1 && (sceneName === "hero" || sceneName === "console")
    && windowVisible() && !(sceneName === "hero" && innerWidth < 721);
  const placed = [];
  for (const c of callouts) {
    const p = show ? field.project(c.lat, c.lon) : null;
    const off = !p || p.x < 8 || p.x > innerWidth - 8 || p.y < 70 || p.y > innerHeight - 8;
    c.el.classList.toggle("off", !!off);
    if (off) continue;
    c.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
    if (!c.w) {
      const tag = c.el.querySelector(".tag, .callout-count");
      c.w = tag.offsetWidth; c.h = tag.offsetHeight;
      c.base = c.count ? -c.h / 2 : c.el.classList.contains("small") ? 22 : 34;
    }
    const flip = !c.count && p.x - 14 + c.w > innerWidth - 12;   // near the right edge: hang the label leftwards
    c.el.classList.toggle("left", flip);
    let lift = 0;                                             // lift a label until it clears the ones already placed
    for (let k = 0; k < 6; k++) {
      const x0 = c.count ? p.x - c.w / 2 : flip ? p.x + 14 - c.w : p.x - 14, y1 = p.y - c.base - lift;
      const r = { x0, x1: x0 + c.w, y0: y1 - c.h, y1 };
      if (!placed.some((q) => r.x0 < q.x1 + 4 && r.x1 > q.x0 - 4 && r.y0 < q.y1 + 4 && r.y1 > q.y0 - 4)) { placed.push(r); break; }
      lift += c.h + 6;
    }
    if (!c.count) c.el.style.setProperty("--lift", `${lift}px`);
  }
  calloutRects = placed;                                      // the map's read-out keeps clear of these
}

// ------------------------------------------------------------------------------------------------ map states for results
function stateForRecord(d, zoom) {
  if (!d) return null;
  const c = d.components || {};
  if (d.status === "ACCEPTED") {
    let lat = d.location?.latitude, lon = d.location?.longitude;
    const m = muni(d.lg_code);
    if (lat == null && m) { lat = m.lat; lon = m.lon; }
    if (lat == null) return { hi: d.lg_code ? [{ code: d.lg_code, color: "jade" }] : [] };
    const name = `${c.city || ""}${c.ward || ""}${c.town ? " " + c.town : ""}${c.chome != null ? c.chome + "丁目" : ""}`;
    const half = zoom === "region" ? 0.85 : d.location ? 0.3 : 0.5;
    return {
      hi: [{ code: d.lg_code, color: "jade" }], focus: { lat, lon }, fit: boxAround(lat, lon, half),
      callouts: [{ lat, lon, html: `<span lang="ja">${esc(name.trim() || muniLabel(d.lg_code))}</span><small>${esc(d.lg_code)}${d.postal_code ? " · 〒" + esc(d.postal_code) : ""}</small>` }],
    };
  }
  if (d.status === "AMBIGUOUS") {
    const codes = (d.candidates || []).map(codeIn).filter(Boolean);
    const ms = codes.map(muni).filter((m) => m && m.lat != null);
    const lat = ms.reduce((a, m) => a + m.lat, 0) / (ms.length || 1), lon = ms.reduce((a, m) => a + m.lon, 0) / (ms.length || 1);
    return {
      hi: codes.map((code) => ({ code, color: "amber" })), fit: boxOf(ms, 0.6),
      callouts: ms.length ? [{ lat, lon, count: true, html: esc(t("tick.ambiguous", { n: codes.length })) }] : [],
    };
  }
  return { hi: [], alarm: true };
}

// ------------------------------------------------------------------------------------------------ hero ticker
const TICKS = ["fullwidth", "kyoto", "nishiki", "kana", "sapporo", "merged", "fuchu", "shiba"];
let tickI = -1, tickTimer = 0, tickOn = false, tickShown = null, tickPaused = false;
const TICK_MS = reduced ? 9000 : 6200;

function scramble(el, text, dur) {
  if (reduced || !dur) { el.textContent = text; return Promise.resolve(); }
  const pool = "アイウエオカキクケコサシスセソタチツテト丁目番号町区市都道府県〒0123456789ーノ";
  const chars = [...text];
  const start = performance.now();
  return new Promise((done) => {
    const step = (now) => {
      const p = Math.min(1, (now - start) / dur);
      const n = Math.floor(p * chars.length);
      let tail = "";
      for (let i = 0; i < Math.min(5, chars.length - n); i++) tail += pool[(Math.random() * pool.length) | 0];
      el.innerHTML = esc(chars.slice(0, n).join("")) + (tail ? `<span class="scr">${esc(tail)}</span>` : "");
      if (p < 1) requestAnimationFrame(step); else { el.textContent = text; done(); }
    };
    requestAnimationFrame(step);
  });
}

function statusPill(el, status) {
  el.className = `pill ${status === "ACCEPTED" ? "ok" : status === "AMBIGUOUS" ? "warn" : "bad"}`;
  el.textContent = t(`status.${status}`);
}

async function showTick(id, instant = false) {
  const e = ex(`normalize:${id}`);
  if (!e) return;
  tickShown = id;
  const d = e.data;
  const bar = $("#tickBar"), note = $("#tickNote");
  if (!instant) {
    bar.style.transition = "none"; bar.style.transform = "scaleX(0)"; void bar.offsetWidth;
    bar.style.transition = `transform ${TICK_MS}ms linear`; bar.style.transform = "scaleX(1)";
    note.style.transition = "opacity .3s"; note.style.opacity = "0";
  }
  const amb = d.status === "AMBIGUOUS";
  const out = amb ? t("tick.ambiguous", { n: d.candidates.length }) : d.canonical;
  await scramble($("#tickIn"), d.input, instant ? 0 : 380);
  statusPill($("#tickStatus"), d.status);
  await scramble($("#tickOut"), out, instant ? 0 : 700);
  note.innerHTML = t(`tick.${id}`); note.style.opacity = "1";
  if (!instant || !heroState) {
    heroState = stateForRecord(d, "region");
    if (sceneName === "hero") applyMapState(heroState);
  }
}
function tickerStart() {
  if (tickOn || !examples.items["normalize:shiba"]) return;
  tickOn = true;
  const loop = async () => {
    if (!tickOn) return;
    if (!tickPaused) { tickI = (tickI + 1) % TICKS.length; await showTick(TICKS[tickI]); }
    tickTimer = setTimeout(loop, TICK_MS);
  };
  const begin = Date.now();
  const waitIntro = () => {                                  // let Japan form before the first example flies in
    if (!tickOn) return;
    if (!field || field.introDone || reduced || Date.now() - begin > 9000) loop();
    else tickTimer = setTimeout(waitIntro, 250);
  };
  tickTimer = setTimeout(waitIntro, 600);
}
function tickerStop() { tickOn = false; clearTimeout(tickTimer); }

// ------------------------------------------------------------------------------------------------ engine
const engine = new Engine({});
const engineBtn = $("#engineBtn"), enginePop = $("#enginePop");

function updateEngineUI() {
  const s = engine.state, ph = engine.phase;
  let text = t("engine.idle"), state = "idle", prog = 0;
  if (s === "loading") {
    state = "busy";
    if (ph === "download" || ph === "python-ready") { text = t("engine.download", { p: Math.round(engine.progress * 100) }); prog = engine.progress * 0.8; }
    else if (ph === "python") { text = t("engine.python"); prog = 0.85; }
    else if (ph === "towns") { text = t("engine.towns"); prog = 0.93; }
  } else if (s === "ready") { text = t("engine.ready"); state = "ready"; prog = 1; }
  else if (s === "error") { text = t("engine.error"); state = "error"; prog = 1; }
  engineBtn.dataset.state = state;
  $("#engineText").textContent = text;
  $("#engineProg").style.strokeDashoffset = String(47.12 * (1 - prog));
  if (!enginePop.hidden) renderEnginePop();
  if (lastRender?.waiting) renderWait();
}

function renderEnginePop() {
  const s = engine.state, i = engine.info;
  let body = `<h3>${esc(t("engine.pop.title"))}</h3>`;
  if (s === "idle") body += `<p>${esc(t("engine.pop.idle"))}</p><div class="row"><button class="small-btn jade" data-act="load">${esc(t("engine.pop.load"))}</button></div>`;
  else if (s === "loading") body += `<p>${esc(t("engine.pop.loading"))}</p>`;
  else if (s === "error") body += `<p>${esc(t("engine.pop.error", { e: engine.error || "" }))}</p><div class="row"><button class="small-btn" data-act="retry">${esc(t("engine.pop.retry"))}</button></div>`;
  else body += `<p>${esc(t("engine.pop.ready"))}</p>`;
  const rows = [
    [t("engine.pop.package"), `jaden ${meta.jaden_version || ""} (${meta.jaden_commit || ""})`],
    [t("engine.pop.python"), i ? `${i.python} · Pyodide ${i.pyodide}` : `Pyodide ${meta.pyodide || ""}`],
    [t("engine.pop.data"), examples.data?.towns || ""],
    [t("engine.pop.records"), `${num(meta.towns || 191100)} towns · ${num(examples.data?.postal_records || 124527)} postal`],
  ];
  if (i) rows.push([t("engine.pop.time"), `${(i.load_ms / 1000).toFixed(1)} s`]);
  body += `<dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
  enginePop.innerHTML = body;
}

engineBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  enginePop.hidden = !enginePop.hidden;
  engineBtn.setAttribute("aria-expanded", String(!enginePop.hidden));
  if (!enginePop.hidden) renderEnginePop();
});
enginePop.addEventListener("click", (e) => {
  e.stopPropagation();
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "load") engine.start();
  if (act === "retry") engine.retry();
});
document.addEventListener("click", () => { if (!enginePop.hidden) { enginePop.hidden = true; engineBtn.setAttribute("aria-expanded", "false"); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !enginePop.hidden) { enginePop.hidden = true; engineBtn.focus(); } });

engine.addEventListener("change", () => {
  updateEngineUI();
  if (engine.state === "ready") {
    if (lastRender?.opts?.pre && lastRun) runTool(lastRun.tool, lastRun.params, null, true);   // show the live timing
    if (hudPick) lookUpHud(hudPick);
  }
});

function maybeStartEngine() {
  const c = navigator.connection;
  if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ""))) return;   // wait for the visitor to ask
  engine.start();
}

// ------------------------------------------------------------------------------------------------ console
const TOOLS = {
  normalize: { path: "/v1/normalize", read: (f) => ({ q: f.elements.q.value.trim(), ...(f.elements.fix.checked ? { fix: "1" } : {}) }), fill: (f, p) => { f.elements.q.value = p.q; f.elements.fix.checked = !!p.fix; }, ok: (p) => p.q },
  resolve: { path: "/v1/resolve", read: (f) => ({ q: f.elements.q.value.trim(), limit: 60 }), fill: (f, p) => { f.elements.q.value = p.q; }, ok: (p) => p.q },
  compare: { path: "/v1/compare", read: (f) => ({ a: f.elements.a.value.trim(), b: f.elements.b.value.trim() }), fill: (f, p) => { f.elements.a.value = p.a; f.elements.b.value = p.b; }, ok: (p) => p.a && p.b },
  extract: { path: "/v1/extract", read: (f) => ({ text: f.elements.text.value }), fill: (f, p) => { f.elements.text.value = p.text; }, ok: (p) => p.text.trim() },
  postal: { path: "/v1/postal", read: (f) => ({ code: f.elements.code.value.trim() }), fill: (f, p) => { f.elements.code.value = p.code; }, ok: (p) => p.code },
  history: { path: "/x/history", read: (f) => ({ q: f.elements.q.value.trim() }), fill: (f, p) => { f.elements.q.value = p.q; }, ok: (p) => p.q },
  audit: { path: "/x/audit", read: (f) => ({ address: f.elements.address.value.trim(), code: f.elements.code.value.trim() }), fill: (f, p) => { f.elements.address.value = p.address; f.elements.code.value = p.code; }, ok: (p) => p.address && p.code },
};
const CHIPS = {
  normalize: ["shiba", "nishiki", "kyoto", "fullwidth", "fuchu", "merged", "kana", "typo", "sapporo", "kanji", "rural", "notaddr"],
  resolve: ["nishiki", "sapporo", "sakae", "shiba"],
  compare: ["same", "variant", "diff"],
  extract: ["email", "label"],
  postal: ["shiba", "sapporo", "naha"],
  history: ["hatogaya", "hamamatsu", "kasahara"],
  audit: ["retired", "ok", "conflict"],
};
let currentTool = "normalize", runSeq = 0, lastRender = null, lastRun = null;
const resultEl = $("#result");
const form = (tool) => $(`#tool-${tool}`);

function chipText(tool, p) {
  if (tool === "compare") return `${p.a} ⇄ ${p.b}`;
  if (tool === "extract") return p.text.slice(0, 26) + "…";
  if (tool === "audit") return `${p.code} · ${p.address}`;
  return p.q || p.code;
}
function renderChips() {
  for (const box of $$("[data-chips]")) {
    const tool = box.dataset.chips;
    box.innerHTML = (CHIPS[tool] || []).map((id) => {
      const e = ex(`${tool}:${id}`);
      if (!e) return "";
      return `<button type="button" class="chip" data-ex="${tool}:${id}"><b lang="ja">${esc(chipText(tool, e.params))}</b><small>${esc(t(`ex.${tool}.${id}`))}</small></button>`;
    }).join("");
  }
}

function selectTool(tool, focus = false) {
  currentTool = tool;
  for (const b of $$("#toolTabs .tab")) {
    const on = b.dataset.tool === tool;
    b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1;
  }
  for (const f of $$(".tool")) f.hidden = f.dataset.tool !== tool;
  if (focus) form(tool).querySelector("input, textarea")?.focus();
}

$("#toolTabs").addEventListener("click", (e) => {
  const b = e.target.closest(".tab");
  if (!b) return;
  selectTool(b.dataset.tool);
  const first = CHIPS[b.dataset.tool]?.[0];
  if (first && lastRun?.tool !== b.dataset.tool) runExample(`${b.dataset.tool}:${first}`);
  engine.start();
});
$("#toolTabs").addEventListener("keydown", (e) => {
  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
  const tabs = $$("#toolTabs .tab"), i = tabs.findIndex((b) => b.dataset.tool === currentTool);
  const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
  next.focus(); next.click();
});

document.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip[data-ex]");
  if (!chip) return;
  runExample(chip.dataset.ex, true);
});

function revealResult() {
  const r = resultEl.getBoundingClientRect();
  if (r.top > innerHeight * 0.72) scrollBy({ top: Math.min(r.top - innerHeight * 0.35, r.height + 200), behavior: reduced ? "auto" : "smooth" });
}

function runExample(key, user = false) {
  const e = ex(key);
  if (!e) return;
  const [tool] = key.split(":");
  if (tool !== currentTool) selectTool(tool);
  TOOLS[tool].fill(form(tool), e.params);
  for (const c of $$(".chip")) c.classList.toggle("on", c.dataset.ex === key);
  runTool(tool, e.params, key, false, user);
}

for (const f of $$(".tool")) {
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    hideSuggest();
    const tool = f.dataset.tool, params = TOOLS[tool].read(f);
    if (!TOOLS[tool].ok(params)) return;
    for (const c of $$(".chip")) c.classList.remove("on");
    const match = Object.keys(examples.items).find((k) => k.startsWith(tool + ":") && JSON.stringify(examples.items[k].params) === JSON.stringify(params));
    runTool(tool, params, match || null, false, true);
  });
  f.addEventListener("focusin", () => engine.start(), { once: true });
}

async function runTool(tool, params, exKey, live = false, user = false) {
  const seq = ++runSeq;
  lastRun = { tool, params };
  const pre = exKey ? ex(exKey) : null;
  if (engine.state !== "ready" && !live) {
    if (pre) render(tool, { ok: pre.ok, data: pre.data }, { pre: true });
    else renderWait();
    if (user) revealResult();
  }
  try {
    const out = await engine.call(TOOLS[tool].path, params);
    if (seq !== runSeq) return;
    render(tool, out, { ms: out.ms });
    if (user && engine.state === "ready") revealResult();
  } catch (err) {
    if (err.dropped || seq !== runSeq) return;
    if (!pre) { resultEl.innerHTML = `<p class="err">${esc(t("r.error", { e: err.message }))}</p>`; lastRender = null; }
  }
}

function renderWait() {
  lastRender = { waiting: true };
  resultEl.innerHTML = `<div class="wait"><span class="spin"></span><span>${esc(t("r.wait", { p: Math.round(engine.progress * 100) }))}</span></div>`;
}

function head(pillCls, pillText, extra, opts) {
  const lat = opts.pre ? `<span class="lat pre">${esc(t("r.pre"))}</span>` : opts.ms != null ? `<span class="lat">${t("r.ms", { ms: opts.ms < 10 ? opts.ms.toFixed(1) : Math.round(opts.ms) })}</span>` : "";
  return `<div class="res-head"><span class="pill ${pillCls}">${esc(pillText)}</span>${extra ? `<span class="reason">${esc(extra)}</span>` : ""}${lat}</div>`;
}

function jsonBlock(data) {
  const s = esc(JSON.stringify(data, null, 2))
    .replace(/(&quot;[^&]*?&quot;)(\s*:)/g, '<span class="j-k">$1</span>$2')
    .replace(/:\s(&quot;.*?&quot;)/g, ': <span class="j-s">$1</span>')
    .replace(/:\s(-?\d+(?:\.\d+)?)/g, ': <span class="j-n">$1</span>')
    .replace(/:\s(true|false|null)/g, ': <span class="j-b">$1</span>');
  return `<details class="json"><summary>${esc(t("r.json"))}</summary><pre>${s}</pre></details>`;
}

function render(tool, out, opts = {}, quiet = false) {
  lastRender = { tool, out, opts };
  if (!out.ok) {
    resultEl.innerHTML = `${head("bad", out.data?.error?.code || "error", "", opts)}<p class="msg">${esc(out.data?.error?.message || "")}</p>`;
    consoleState = { hi: [], alarm: true };
  } else {
    const r = RENDER[tool](out.data, opts);
    resultEl.innerHTML = r.html;
    consoleState = r.state;
  }
  if (!quiet && sceneName === "console") applyMapState(consoleState);
  else if (quiet && sceneName === "console") setCallouts(consoleState?.callouts || []);
}

const PART_ORDER = ["prefecture", "county", "city", "ward", "kyoto_direction", "town", "hokkaido_grid", "chome", "ban", "go", "banchi", "edaban", "building", "floor", "unit"];
function partsOf(d) {
  const c = d.components || {}, lvl = d.verification_level;
  const okCity = d.status === "ACCEPTED" && ["municipality", "town", "chome"].includes(lvl);
  const okTown = ["town", "chome"].includes(lvl) && c.town_verified;
  const okChome = lvl === "chome" && c.chome_verified;
  const val = {
    prefecture: c.prefecture, county: c.county, city: c.city, ward: c.ward,
    kyoto_direction: c.kyoto_direction?.raw_clause, town: c.town, hokkaido_grid: c.hokkaido_grid?.raw_clause,
    chome: c.chome != null && !c.hokkaido_grid ? `${c.chome}丁目` : null, ban: c.ban != null ? `${c.ban}番` : null, go: c.go != null ? `${c.go}号` : null,
    banchi: c.banchi != null ? `${c.banchi}番地` : null, edaban: c.edaban != null ? `の${c.edaban}` : null,
    building: c.building, floor: c.floor != null ? `${c.floor}` : null, unit: c.unit != null ? `${c.unit}` : null,
  };
  const ok = { prefecture: okCity && !c.prefecture_inferred, city: okCity && !c.municipality_inferred, ward: okCity, town: okTown, chome: okChome, hokkaido_grid: okChome, kyoto_direction: okTown };
  const inferred = { prefecture: c.prefecture_inferred, city: c.municipality_inferred };
  return PART_ORDER.filter((k) => val[k]).map((k, i) => {
    const cls = inferred[k] ? "inferred" : ok[k] ? "ok" : "";
    return `<li class="part ${cls}" style="--i:${i}" data-note="${esc(t("part.inferred"))}"><b lang="ja">${esc(val[k])}</b><small>${esc(t(`part.${k}`))}</small></li>`;
  }).join("");
}

const RENDER = {
  normalize(d, opts) {
    const st = d.status, cls = st === "ACCEPTED" ? "ok" : st === "AMBIGUOUS" ? "warn" : "bad";
    let h = head(cls, t(`status.${st}`) + (st === "ACCEPTED" && d.verification_level ? ` · ${t(`level.${d.verification_level}`)}` : ""), d.reason, opts);
    if (st === "UNSUPPORTED" || st === "REJECTED" || st === "INVALID") {
      h += `<p class="canon dim" lang="ja">${esc(d.input)}</p><p class="msg">${esc(lang === "ja" ? d.message_ja : d.message)}</p><p class="msg">${esc(t("r.notplace"))}</p>`;
    } else {
      h += `<p class="canon" lang="ja">${esc(d.canonical)}</p>`;
      if (d.english) h += `<p class="en">${esc(d.english)}</p>`;
      if (d.kana) h += `<p class="kana" lang="ja">${esc(d.kana)}</p>`;
      if (st === "ACCEPTED") h += `<ul class="parts">${partsOf(d)}</ul>`;
      const facts = [];
      if (d.lg_code) facts.push([t("r.lg"), d.lg_code]);
      if (d.postal_code && !/0000$/.test(d.postal_code)) facts.push([t("r.postal"), `〒${d.postal_code}`]);
      if (st === "ACCEPTED") facts.push([t("r.verified"), t(`level.${d.verification_level}`)], [t("r.precision"), t(`prec.${d.precision}`) || d.precision]);
      if (d.location) facts.push([t("r.location"), `${d.location.latitude.toFixed(5)}, ${d.location.longitude.toFixed(5)}`]);
      if (facts.length) h += `<dl class="facts-grid">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
      h += `<p class="msg">${esc(lang === "ja" ? d.message_ja : d.message)}</p>`;
    }
    const why = [...(d.warnings || [])];
    if (why.length) h += `<p class="sec-label">${esc(t("r.why"))}</p><ul class="why">${why.map((w) => `<li class="${/did you mean|not registered|no longer exists|ambiguous|also a town/.test(w) ? "amber" : ""}" lang="en">${esc(w)}</li>`).join("")}</ul>`;
    if (st === "AMBIGUOUS" && d.candidates?.length) {
      h += `<p class="sec-label">${esc(t("r.cands", { n: d.candidates.length }))}</p><div class="cands">${d.candidates.map((c, i) => {
        const code = codeIn(c);
        return `<span class="cand" style="--i:${i}" lang="ja">${esc(c.replace(/\s*\(\d{6}\)/, ""))}<small>${esc(code || "")}</small></span>`;
      }).join("")}</div>`;
    }
    const acts = [];
    const dym = why.map((w) => (w.match(/did you mean (\S+?)\?/) || [])[1]).find(Boolean);
    if (dym && !lastRun?.params?.fix) acts.push(`<button class="small-btn jade" type="button" data-fix>${esc(t("r.fixit"))} · ${esc(t("r.didyoumean", { x: dym }))}</button>`);
    if (st === "AMBIGUOUS") acts.push(`<button class="small-btn" type="button" data-prob="${esc(d.input)}">${esc(t("r.seeprob"))} →</button>`);
    if (acts.length) h += `<div class="res-actions">${acts.join("")}</div>`;
    h += jsonBlock(d);
    return { html: h, state: stateForRecord(d) };
  },

  resolve(d, opts) {
    const cands = d.candidates || [];
    const top = cands[0];
    const thr = d.threshold ?? 0.88;
    let h = head(d.answered ? "ok" : "warn", t(d.answered ? "r.ans" : "r.notanswered"), d.input_type, opts);
    if (d.answered) h += `<p class="verdict" lang="ja">${esc(d.name)}<small>${esc(t("r.sure", { p: pct(d.probability, 1), t: pct(thr) }))}</small></p>`;
    else if (top) h += `<p class="verdict">${esc(t("r.notanswered"))}<small>${esc(t("r.best", { name: top.name, p: pct(top.probability, 1), t: pct(thr) }))}</small></p>`;
    const shown = cands.slice(0, 8);
    if (shown.length) {
      h += `<ul class="bars"><li style="height:0"><span class="thresh" style="left:calc((100% - 68px) * ${thr.toFixed(4)})"></span></li>`;
      h += shown.map((c, i) => `<li class="${i === 0 ? (d.answered ? "yes top" : "top") : ""}" style="--i:${i}"><span class="bar-track"><span class="bar-fill" style="width:${Math.max(0.4, c.probability * 100).toFixed(2)}%"></span></span><span class="bar-name" lang="ja">${esc(c.name)}</span><span class="bar-p">${pct(c.probability, 1)}</span></li>`).join("");
      h += `</ul>`;
      h += `<p class="msg">${esc(t("r.bar", { t: pct(thr) }))} · ${esc(t("r.none", { p: pct(d.none_probability || 0, 1) }))}</p>`;
    }
    h += jsonBlock(d);
    const pmax = top?.probability || 1;
    const hi = cands.slice(0, 40).map((c, i) => ({ code: c.lg_code, color: d.answered && i === 0 ? "jade" : "amber", w: Math.sqrt(c.probability / pmax) }));
    const ms = cands.slice(0, 12).map((c) => muni(c.lg_code)).filter((m) => m && m.lat != null);
    const labels = cands.slice(0, 4).map((c) => ({ c, m: muni(c.lg_code) })).filter((x) => x.m && x.m.lat != null)
      .map(({ c, m }, i) => ({ lat: m.lat, lon: m.lon, cls: `${d.answered && i === 0 ? "" : "amber"} ${i ? "small" : ""}`, html: `<span lang="ja">${esc(c.name)}</span><small>${pct(c.probability, 1)}</small>` }));
    const focus = d.answered && ms[0] ? { lat: ms[0].lat, lon: ms[0].lon } : null;
    return { html: h, state: { hi, focus, fit: d.answered && ms[0] ? boxAround(ms[0].lat, ms[0].lon, 0.35) : boxOf(ms, 0.5), callouts: labels } };
  },

  compare(d, opts) {
    const v = d.verdict, cls = v === "same" ? "ok" : v === "different" ? "bad" : "warn";
    let h = head(cls, t(`r.${v}`) || v, d.level ? `level: ${d.level}` : "", opts);
    h += `<p class="big-verdict ${cls}">${esc(t(`r.${v}`) || v)}</p>`;
    if (d.level) h += `<p class="msg">${esc(t(v === "same" ? "r.agree" : "r.conflict", { level: t(`prec.${v === "same" ? d.level : d.conflict || d.level}`) }))}</p>`;
    h += `<div class="pair"><span class="ab">A</span><div lang="ja">${esc(d.canonical_a || d.a)}<small>${esc(d.key_a || "")}</small></div><span class="ab">B</span><div lang="ja">${esc(d.canonical_b || d.b)}<small>${esc(d.key_b || "")}</small></div></div>`;
    if (d.notes?.length) h += `<ul class="why">${d.notes.map((n) => `<li lang="en">${esc(n)}</li>`).join("")}</ul>`;
    h += jsonBlock(d);
    const ca = (d.key_a || "").split("|")[0], cb = (d.key_b || "").split("|")[0];
    const ms = [...new Set([ca, cb])].map(muni).filter((m) => m && m.lat != null);
    return { html: h, state: { hi: [...new Set([ca, cb])].filter(Boolean).map((code) => ({ code, color: v === "different" && code !== ca ? "cinnabar" : "jade" })), fit: boxOf(ms, 0.3, 0.3), focus: ms[0] ? { lat: ms[0].lat, lon: ms[0].lon } : null,
      callouts: ms.map((m, i) => ({ lat: m.lat, lon: m.lon, html: `<span lang="ja">${esc(m.pref + m.name)}</span><small>${ms.length > 1 ? (i ? "B" : "A") : "A = B"}</small>` })) } };
  },

  extract(d, opts) {
    const found = d.addresses || [];
    const text = lastRun?.params?.text || "";
    let h = head(found.length ? "ok" : "warn", found.length === 1 ? t("r.found1") : found.length ? t("r.found", { n: found.length }) : t("r.found0"), "", opts);
    let marked = "", pos = 0;
    const chars = [...text];
    for (const a of [...found].sort((x, y) => x.start - y.start)) {
      marked += esc(chars.slice(pos, a.start).join("")) + `<mark>${esc(chars.slice(a.start, a.end).join(""))}</mark>`;
      pos = a.end;
    }
    marked += esc(chars.slice(pos).join(""));
    if (text) h += `<div class="marked" lang="ja">${marked}</div>`;
    if (found.length) h += `<ol class="found">${found.map((a) => `<li lang="ja">${esc(a.canonical)}<small>${esc(a.status)} · ${esc(a.lg_code || "")}${a.postal_code ? " · 〒" + esc(a.postal_code) : ""}</small></li>`).join("")}</ol>`;
    h += jsonBlock(d);
    const pts = found.filter((a) => a.latitude != null).map((a) => ({ lat: a.latitude, lon: a.longitude }));
    return { html: h, state: { hi: found.map((a) => ({ code: a.lg_code, color: "jade" })), fit: boxOf(pts, 0.4, 0.4), focus: pts[0] || null,
      callouts: found.filter((a) => a.latitude != null).map((a, i) => ({ lat: a.latitude, lon: a.longitude, html: `<span lang="ja">${esc(a.canonical)}</span><small>${i + 1}</small>` })) } };
  },

  postal(d, opts) {
    const list = d.addresses || [];
    let h = head("ok", `〒${d.postal_code}`, list.length === 1 ? t("r.postal1") : t("r.postaln", { n: list.length }), opts);
    h += `<ol class="found">${list.map((a) => `<li><span lang="ja">${esc(a.address)}</span><small>${esc(a.romaji || "")} · ${esc(a.lg_code)}</small></li>`).join("")}</ol>`;
    h += jsonBlock(d);
    const m = muni(list[0]?.lg_code);
    return { html: h, state: m && m.lat != null ? { hi: [...new Set(list.map((a) => a.lg_code))].map((code) => ({ code, color: "jade" })), fit: boxAround(m.lat, m.lon, 0.3), focus: { lat: m.lat, lon: m.lon },
      callouts: [{ lat: m.lat, lon: m.lon, html: `<span lang="ja">${esc(list[0].address)}</span><small>〒${esc(d.postal_code)}</small>` }] } : { hi: [] } };
  },

  history(d, opts) {
    let h = "", state = { hi: [] };
    if (d.kind === "code") {
      const ch = d.change;
      if (ch) {
        h += head("warn", t("r.hist.code", { code: ch.code }), ch.date || "", opts);
        h += `<ol class="timeline"><li class="gone"><div class="when">${esc(t("r.hist.changed", { date: ch.date || "?" }))}</div><div class="what" lang="ja">${esc(ch.name)} <span class="mono" style="font-size:13px;color:var(--fg-3)">${esc(ch.code)}</span></div>${ch.reason ? `<div class="why2" lang="ja">${esc(ch.reason)}</div>` : ""}</li>`;
        h += `<li class="now"><div class="when">${esc(t("r.hist.now"))}</div>${d.current.map((c) => `<div class="what" lang="ja">${esc(c.name || c.code)} <span class="mono" style="font-size:13px;color:var(--fg-3)">${esc(c.code)}</span></div>`).join("")}</li></ol>`;
      } else if (d.current?.length) {
        h += head("ok", t("r.hist.code", { code: d.query }), "", opts) + `<p class="msg">${esc(t("r.hist.current", { code: d.current[0].code }))}</p><p class="canon" lang="ja">${esc(d.current[0].name || "")}</p>`;
      } else h += head("bad", t("r.hist.code", { code: d.query }), "", opts) + `<p class="msg">${esc(t("r.hist.unknown"))}</p>`;
      const ms = (d.current || []).map((c) => muni(c.code)).filter((m) => m && m.lat != null);
      state = { hi: (d.current || []).map((c) => ({ code: c.code, color: "jade" })), fit: boxOf(ms, 0.25, 0.25),
        callouts: ms.map((m) => ({ lat: m.lat, lon: m.lon, html: `<span lang="ja">${esc(m.pref + m.name)}</span><small>${esc(m.code)}</small>` })) };
    } else {
      const f = d.former, today = d.today || {};
      h += head(f ? "warn" : "ok", f ? `${f.name}` : t("status.ACCEPTED"), f ? (f.abolished || "") : "", opts);
      if (f) {
        h += `<p class="msg">${esc(t("r.hist.addr2000"))}</p><ol class="timeline"><li class="gone"><div class="when">2000-10-01</div><div class="what" lang="ja">${esc(f.county || "")}${esc(f.name)} <span class="mono" style="font-size:13px;color:var(--fg-3)">${esc(f.code)}</span></div><div class="why2">${esc(t("r.hist.abolished", { date: f.abolished }))}</div></li>`;
        h += `<li class="now"><div class="when">${esc(t("r.hist.now2"))}</div><div class="what" lang="ja">${esc(today.canonical || "")}</div>${d.successors.map((s) => `<div class="why2" lang="ja">${esc(s.name || "")} ${esc(s.code)}</div>`).join("")}</li></ol>`;
      } else h += `<p class="canon" lang="ja">${esc(today.canonical || d.query)}</p><p class="msg">${esc(t("r.hist.unchanged"))}</p>`;
      const loc = today.location;
      state = loc ? { hi: today.lg_code ? [{ code: today.lg_code, color: "jade" }] : [], focus: { lat: loc.latitude, lon: loc.longitude }, fit: boxAround(loc.latitude, loc.longitude, 0.25),
        callouts: [{ lat: loc.latitude, lon: loc.longitude, html: `<span lang="ja">${esc(f ? f.name + " → " : "")}${esc(muni(today.lg_code)?.name || "")}</span><small>${esc(today.lg_code || "")}</small>` }] } : { hi: [] };
    }
    h += jsonBlock(d);
    return { html: h, state };
  },

  audit(d, opts) {
    const v = d.verdict, cls = v.startsWith("consistent") ? "ok" : v === "code_retired" || v === "undetermined" ? "warn" : "bad";
    let h = head(cls, t(`aud.${v}`), v, opts);
    h += `<p class="big-verdict ${cls}">${esc(t(`aud.${v}`))}</p>`;
    const names = d.names || {};
    h += `<div class="pair"><span class="ab">#</span><div><span class="mono">${esc(d.claimed_code)}</span><small lang="ja">${esc(t("aud.claimed"))}: ${esc(names[d.claimed_code] || "—")}</small></div>`;
    if (d.resolved_code) h += `<span class="ab">⌂</span><div><span class="mono">${esc(d.resolved_code)}</span><small lang="ja">${esc(t("aud.address"))}: ${esc(names[d.resolved_code] || "")}</small></div>`;
    h += `</div>`;
    const notes = [d.detail, ...(d.notes || [])].filter(Boolean);
    if (notes.length) h += `<ul class="why">${notes.map((n) => `<li lang="en">${esc(n)}</li>`).join("")}</ul>`;
    h += jsonBlock(d);
    const hi = [];
    if (d.resolved_code) hi.push({ code: d.resolved_code, color: "jade" });
    if (v === "conflict" && d.claimed_code) hi.push({ code: d.claimed_code, color: "cinnabar" });
    const ms = hi.map((x) => ({ x, m: muni(x.code) })).filter((y) => y.m && y.m.lat != null);
    return { html: h, state: { hi, fit: boxOf(ms.map((y) => y.m), 0.2, 0.2), alarm: v === "conflict",
      callouts: ms.map(({ x, m }) => ({ lat: m.lat, lon: m.lon, cls: x.color === "cinnabar" ? "cinnabar" : "", html: `<span lang="ja">${esc(m.pref + m.name)}</span><small>${esc(x.color === "cinnabar" ? t("aud.claimed") : t("aud.address"))}</small>` })) } };
  },
};

resultEl.addEventListener("click", (e) => {
  if (e.target.closest("[data-fix]")) {
    const f = form("normalize");
    f.elements.fix.checked = true;
    const params = TOOLS.normalize.read(f);
    runTool("normalize", params, params.q === ex("normalize:typofix").params.q ? "normalize:typofix" : null);
  }
  const prob = e.target.closest("[data-prob]");
  if (prob) {
    selectTool("resolve");
    form("resolve").elements.q.value = prob.dataset.prob;
    const params = TOOLS.resolve.read(form("resolve"));
    runTool("resolve", params, Object.keys(examples.items).find((k) => k.startsWith("resolve:") && ex(k).params.q === params.q) || null);
  }
});

// ------------------------------------------------------------------------------------------------ autocomplete
const qInput = $("#q-normalize"), sugList = $("#suggestList");
let sugTimer = 0, sugItems = [], sugSel = -1;
function hideSuggest() { sugList.hidden = true; qInput.setAttribute("aria-expanded", "false"); sugSel = -1; }
qInput.addEventListener("input", () => {
  clearTimeout(sugTimer);
  const q = qInput.value.trim();
  if (q.length < 2 || engine.state !== "ready") return hideSuggest();
  sugTimer = setTimeout(async () => {
    try {
      const out = await engine.call("/v1/suggest", { q, limit: 8 }, "suggest");
      if (qInput.value.trim() !== q || !out.ok) return;
      sugItems = out.data.suggestions || [];
      if (!sugItems.length || document.activeElement !== qInput) return hideSuggest();
      sugList.innerHTML = sugItems.map((s, i) => `<li role="option" id="sug-${i}" aria-selected="false" data-i="${i}" lang="ja">${esc(s.text)}<small>${esc(s.postal_code ? "〒" + s.postal_code : s.kind)}</small></li>`).join("");
      sugList.hidden = false; qInput.setAttribute("aria-expanded", "true"); sugSel = -1;
    } catch { /* superseded */ }
  }, 140);
});
qInput.addEventListener("keydown", (e) => {
  if (sugList.hidden) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    sugSel = (sugSel + (e.key === "ArrowDown" ? 1 : sugItems.length - 1)) % sugItems.length;
    $$("li", sugList).forEach((li, i) => li.setAttribute("aria-selected", String(i === sugSel)));
    qInput.setAttribute("aria-activedescendant", `sug-${sugSel}`);
  } else if (e.key === "Enter" && sugSel >= 0) {
    e.preventDefault(); qInput.value = sugItems[sugSel].text; hideSuggest();
  } else if (e.key === "Escape") hideSuggest();
});
sugList.addEventListener("mousedown", (e) => {
  const li = e.target.closest("li");
  if (!li) return;
  e.preventDefault();
  qInput.value = sugItems[+li.dataset.i].text; hideSuggest(); qInput.focus();
});
qInput.addEventListener("blur", () => setTimeout(hideSuggest, 120));

// ------------------------------------------------------------------------------------------------ map hover read-out
const hudPin = $("#hudPin"), hudLabel = $("#hudLabel");
const hudOver = $("#hudOver"), hudName = $("#hudName"), hudSub = $("#hudSub"), hudAct = $("#hudAct");
const STALE_PX = 26;          // a picked light the map carries this far from a resting pointer is let go
let hudPick = null, hudSeq = 0, hudBox = null, pickQueued = false, lastTap = null, pendingCheck = null;
let pointer = null, hovering = false, hudQuietUntil = 0, tickResume = 0;
const overMap = (target) => target === document.body || target === document.documentElement || target === canvas || target.matches?.("main, section[data-scene], footer, .hero-window, .map-window, .console-grid, .how-grid");

// The hero holds still while its map is being read; its examples resume a moment after the pointer leaves.
function holdTicker(on) {
  clearTimeout(tickResume);
  if (on) {
    if (!tickPaused) { const bar = $("#tickBar"); bar.style.transform = getComputedStyle(bar).transform; bar.style.transition = "none"; }
    tickPaused = true;
  } else tickResume = setTimeout(() => { tickPaused = false; }, 1600);
}
function setHovering(on) {
  if (on === hovering) return;
  hovering = on;
  holdTicker(on);
}

function hideHud() {
  if (!hudPick) return;
  hudPick = null; pendingCheck = null;
  hudPin.classList.remove("on");
  field?.select(-1);
  if (touch) holdTicker(false);
}
function showHud(p) {
  hudPick = p; pendingCheck = null;
  const m = p.muni;
  // the municipality is known at once; the engine then names the town, so the line grows instead of switching
  hudOver.textContent = lang === "en" && m?.romaji ? `${m.romaji}${m.prefRomaji ? ", " + m.prefRomaji : ""}` : "";
  hudOver.hidden = !hudOver.textContent;
  hudName.textContent = m ? `${m.pref}${m.name}` : "";
  hudSub.textContent = `${p.lat.toFixed(4)}°N ${p.lon.toFixed(4)}°E · ${m?.code || ""}`;
  hudAct.textContent = engine.state === "ready" ? t(touch ? "hud.tap" : "hud.click") : t("hud.loading");
  hudBox = null;
  hudPin.classList.add("on");
  field.select(p.i);
  if (touch) holdTicker(true);
  updateHud();
  if (engine.state === "ready") lookUpHud(p);
}
async function lookUpHud(p) {
  const seq = ++hudSeq;
  try {
    const out = await engine.call("/v1/reverse", { lat: p.lat, lon: p.lon, limit: 1 }, "hud");
    if (seq !== hudSeq || hudPick !== p || !out.ok) return;
    const r = out.data.results?.[0];
    if (!r) return;
    p.address = r.address;
    hudName.textContent = r.address;
    hudSub.textContent = `${r.postal_code ? "〒" + r.postal_code + " · " : ""}${r.lg_code} · ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`;
    hudAct.textContent = t(touch ? "hud.tap" : "hud.click");
    hudBox = null;
    if (pendingCheck === p) checkHudAddress(p);
  } catch { /* superseded */ }
}

// The read-out sits beside the light, on the side where it fits and clears the result labels.
function placeHudLabel(s) {
  if (!hudBox) hudBox = { w: hudLabel.offsetWidth, h: hudLabel.offsetHeight };
  let best = null;
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const x0 = sx > 0 ? s.x + 22 : s.x - 22 - hudBox.w, y0 = sy > 0 ? s.y + 18 : s.y - 18 - hudBox.h;
    const r = { x0, y0, x1: x0 + hudBox.w, y1: y0 + hudBox.h };
    const outside = r.x0 < 8 || r.x1 > innerWidth - 8 || r.y0 < 76 || r.y1 > innerHeight - 8;
    const clash = calloutRects.some((q) => r.x0 < q.x1 + 6 && r.x1 > q.x0 - 6 && r.y0 < q.y1 + 6 && r.y1 > q.y0 - 6);
    const cost = (outside ? 2 : 0) + (clash ? 1 : 0);
    if (!best || cost < best.cost) best = { sx, sy, cost };
    if (!cost) break;
  }
  hudLabel.classList.toggle("flip-x", best.sx < 0);
  hudLabel.classList.toggle("flip-y", best.sy < 0);
}
function updateHud() {
  if (!hudPick || !field) return;
  if (hudPick.i >= field.drawCount) { hideHud(); queuePick(); return; }   // slow frames drew fewer lights
  if (hovering && pointer && !touch) {
    // the map moved under a resting pointer (scrolling, a camera flight): let the light go and read what is there now
    const st = field.steadyScreen(hudPick.i, pointer.x, pointer.y);
    if (!st || Math.hypot(st.x - pointer.x, st.y - pointer.y) > STALE_PX) { hideHud(); queuePick(); return; }
  }
  const s = field.litScreen(hudPick.i);                      // the ring sits on the light as it is drawn
  if (!s) return hideHud();
  hudPin.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0)`;
  placeHudLabel(s);
}
function checkHudAddress(p) {
  if (!p.address) return;
  selectTool("normalize");
  form("normalize").elements.q.value = p.address;
  for (const c of $$(".chip")) c.classList.remove("on");
  runTool("normalize", { q: p.address }, null);
  hideHud();
  hudQuietUntil = performance.now() + 1500;                   // no new read-out while the map flies to the answer
  if (sceneName !== "console") $("#try").scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
}
// a click before the town's name has arrived checks it as soon as it does
function checkWhenNamed(p) {
  if (p.address) return checkHudAddress(p);
  pendingCheck = p;
  if (engine.state !== "ready") engine.start();
  else lookUpHud(p);
}

function queuePick() {
  if (pickQueued) return;
  pickQueued = true;
  requestAnimationFrame(() => {
    pickQueued = false;
    if (!hovering || !pointer || performance.now() < hudQuietUntil) return;
    const p = field.pick(pointer.x, pointer.y);
    if (!p) {
      if (hudPick) {                                          // keep a light until the pointer is clearly off it
        const st = field.steadyScreen(hudPick.i, pointer.x, pointer.y);
        if (st && Math.hypot(st.x - pointer.x, st.y - pointer.y) <= STALE_PX) return;
      }
      return hideHud();
    }
    if (hudPick && hudPick.i === p.i) return;
    showHud(p);
  });
}
function trackPointer(target) {
  const on = !!target && overMap(target);
  field.setPointer(pointer.x, pointer.y, on);
  const reading = on && (sceneName === "hero" || sceneName === "console");
  setHovering(reading);
  if (!reading) { hideHud(); return; }
  queuePick();
}
addEventListener("pointermove", (e) => {
  if (!field || !field.ready || e.pointerType === "touch") return;
  pointer = { x: e.clientX, y: e.clientY };
  trackPointer(e.target);
}, { passive: true });
// scrolling moves the page under a resting pointer without any pointer event
addEventListener("scroll", () => {
  if (!field || !field.ready || !pointer || touch) return;
  trackPointer(document.elementFromPoint(pointer.x, pointer.y));
}, { passive: true });
document.documentElement.addEventListener("mouseleave", () => {
  field?.setPointer(0, 0, false); pointer = null; setHovering(false); hideHud();
});
addEventListener("click", (e) => {
  if (!field || !field.ready || !(sceneName === "hero" || sceneName === "console") || !overMap(e.target)) return;
  if (touch) {
    const p = field.pick(e.clientX, e.clientY, { steady: false });  // a tap aims at the lights as they stand
    if (!p) return hideHud();
    if (lastTap && lastTap.i === p.i && hudPick && hudPick.i === p.i) { lastTap = null; return checkWhenNamed(hudPick); }
    lastTap = p; showHud(p);
    field.setPointer(e.clientX, e.clientY, true);
    setTimeout(() => field.setPointer(0, 0, false), 900);
    return;
  }
  if (hudPick) checkWhenNamed(hudPick);                       // a mouse checks the light its ring is on
});

// ------------------------------------------------------------------------------------------------ cursor
// A point of jade light with a trailing ring: the ring opens over things to press, steps aside for the
// map's own ring, and leaves text fields their caret. Fine pointers only.
const cursorEl = $("#cursor");
if (cursorEl && matchMedia("(hover: hover) and (pointer: fine)").matches) {
  document.documentElement.classList.add("has-cursor");
  const dot = $(".cursor-dot", cursorEl), ring = $(".cursor-ring", cursorEl);
  let tx = -100, ty = -100, rx = -100, ry = -100, shown = false, raf = 0, last = 0;
  const follow = (now) => {
    // eased by time, not by frame, so the ring keeps up however slowly the page draws
    const dt = Math.min(0.1, last ? (now - last) / 1000 : 0.016); last = now;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 16);
    rx += (tx - rx) * k; ry += (ty - ry) * k;
    dot.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
    ring.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0)`;
    raf = Math.abs(tx - rx) + Math.abs(ty - ry) > 0.4 ? requestAnimationFrame(follow) : (last = 0);
  };
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    tx = e.clientX; ty = e.clientY;
    if (!shown) { rx = tx; ry = ty; shown = true; cursorEl.classList.add("on"); }
    const el = e.target;
    const text = !!el.closest?.("input:not([type=checkbox]), textarea, [contenteditable]");
    const link = !text && !!el.closest?.("a, button, summary, label, .chip, [role=tab], [data-copy]");
    cursorEl.classList.toggle("text", text);
    cursorEl.classList.toggle("link", link);
    cursorEl.classList.toggle("map", !text && !link && hovering);
    if (!raf) raf = requestAnimationFrame(follow);
  }, { passive: true });
  addEventListener("pointerdown", () => cursorEl.classList.add("down"));
  addEventListener("pointerup", () => cursorEl.classList.remove("down"));
  document.documentElement.addEventListener("mouseleave", () => { cursorEl.classList.remove("on"); shown = false; });
}

// ------------------------------------------------------------------------------------------------ feature index
// While the index is on screen it lights one entry at a time, so the list breathes even when nothing is touched.
const feats = $$(".feat");
let featI = -1, featTimer = 0;
function featTick() {
  feats[featI]?.classList.remove("lit");
  featI = (featI + 1) % feats.length;
  feats[featI].classList.add("lit");
  featTimer = setTimeout(featTick, 2400);
}
if (feats.length && !reduced) {
  new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) { if (!featTimer) featTimer = setTimeout(featTick, 600); }
      else { clearTimeout(featTimer); featTimer = 0; feats[featI]?.classList.remove("lit"); }
    }
  }, { threshold: 0.08 }).observe($("#featGrid"));
}

// ------------------------------------------------------------------------------------------------ how it works
let stageStep = 1;
function renderStage() {
  const body = $("#stageBody");
  if (!body || !ex("normalize:fullwidth")) return;
  const fw = ex("normalize:fullwidth").data, nishiki = ex("resolve:nishiki").data, amb = ex("normalize:nishiki").data;
  const c = fw.components;
  const raw = `<span class="del">〒105-0011 </span>東京都港区芝公園<span class="chg">４－２－８</span>`;
  const segs = [["prefecture", c.prefecture, "#8fd9ff"], ["city", c.city, "#74f0c2"], ["town", c.town, "#b8f5a0"], ["chome", `${c.chome}丁目`, "#ffd08a"], ["ban", `${c.ban}番`, "#ffb0c8"], ["go", `${c.go}号`, "#c9b8ff"]];
  const thr = nishiki.threshold;
  const views = [
    `<div class="raw" lang="ja"><span class="lbl">${esc(t("how.raw"))}</span>${raw}</div><div class="arrow-down">↓</div><div class="clean" lang="ja"><span class="lbl">${esc(t("how.cleaned"))}</span>東京都港区芝公園4-2-8</div><p class="note">〒105-0011 → postal_code</p>`,
    `<div class="seg" lang="ja">${segs.map(([k, v, col], i) => `<span style="--c:${col};--n:${i}">${esc(v)}<small>${esc(t(`part.${k}`))}</small></span>`).join("")}</div><p class="msg" style="margin-top:28px" lang="ja">京都市中京区<b>寺町通御池上る</b>上本能寺前町 · 札幌市中央区<b>北1条西2丁目</b></p>`,
    `<ul class="checks" lang="ja">${[["港区", `131032 · ${t("how.src.mic", { d: "2" })}`], ["芝公園", t("how.src.town")], ["4丁目", t("how.src.chome")], ["〒105-0011", t("how.src.postal")]].map(([w, src], i) => `<li style="--n:${i}"><span class="tick">✓</span><span class="what">${esc(w)}</span><span class="src">${esc(src)}</span></li>`).join("")}</ul>`,
    `<div class="decide">${[["港区芝公園4-2-8", t("how.d.ok"), "ok", t("status.ACCEPTED")], ["錦町1-2", t("how.d.amb"), "warn", `${t("status.AMBIGUOUS")} · ${amb.candidates.length}`], ["東京タワー", t("how.d.bad"), "bad", t("status.UNSUPPORTED")]].map(([q, why, cls, st], i) => `<div class="case" style="--n:${i}"><div><b lang="ja">${esc(q)}</b><small>${esc(why)}</small></div><span class="pill ${cls}">${esc(st)}</span></div>`).join("")}</div>`,
    `<p class="canon" lang="ja" style="margin:0">錦町1-2</p><ul class="bars"><li style="height:0"><span class="thresh" style="left:calc((100% - 68px) * ${thr.toFixed(4)})"><span>${esc(t("how.w.bar", { t: pct(thr) }))}</span></span></li>${nishiki.candidates.slice(0, 5).map((cd, i) => `<li class="${i ? "" : "top"}" style="--i:${i}"><span class="bar-track"><span class="bar-fill" style="width:${(cd.probability * 100).toFixed(2)}%"></span></span><span class="bar-name" lang="ja">${esc(cd.name)}</span><span class="bar-p">${pct(cd.probability, 1)}</span></li>`).join("")}</ul><p class="msg">${esc(t("r.notanswered"))} — ${esc(t("r.best", { name: nishiki.candidates[0].name, p: pct(nishiki.candidates[0].probability, 1), t: pct(thr) }))}</p>`,
  ];
  body.innerHTML = views.map((v, i) => `<div class="stage-view ${i + 1 === stageStep ? "on" : ""}" data-view="${i + 1}">${v}</div>`).join("");
  setStage(stageStep);
}
function setStage(n) {
  stageStep = n;
  $("#stageNum").textContent = String(n).padStart(2, "0");
  $("#stageName").textContent = t(`how.s${n}.t`);
  for (const v of $$(".stage-view")) {
    const on = +v.dataset.view === n;
    if (on && !v.classList.contains("on")) {                 // replay the bar animation
      for (const b of $$(".bar-fill", v)) { b.style.animation = "none"; void b.offsetWidth; b.style.animation = ""; }
    }
    v.classList.toggle("on", on);
  }
  for (const s of $$(".how-step")) s.classList.toggle("on", +s.dataset.step === n);
}

// ------------------------------------------------------------------------------------------------ evidence chart
function renderChart() {
  const el = $("#chart");
  if (!el) return;
  const W = 560, H = 380, L = 56, R = 18, T = 20, B = 52;
  const x = (v) => L + ((v - 40) / 60) * (W - L - R);
  const lg = (v) => Math.log10(v);
  const y = (v) => T + (1 - (lg(v) - lg(0.1)) / (lg(30) - lg(0.1))) * (H - T - B);
  const jade = [[60.7, 1.02], [76.1, 7.93], [97.3, 22.13]];
  const path = jade.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join("");
  const len = jade.reduce((s, p, i) => (i ? s + Math.hypot(x(p[0]) - x(jade[i - 1][0]), y(p[1]) - y(jade[i - 1][1])) : 0), 0);
  const glen = Math.hypot(x(97.3) - x(76.1), y(21.13) - y(4.1));
  const ticksY = [0.1, 0.3, 1, 3, 10, 30], ticksX = [40, 50, 60, 70, 80, 90, 100];
  const svg = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <rect class="zone" x="${L}" y="${y(1)}" width="${W - L - R}" height="${H - B - y(1)}"/>
    <text class="zone-t" x="${L + 8}" y="${H - B - 8}">${esc(t("ev.zone"))}</text>
    <g class="grid">${ticksY.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`).join("")}${ticksX.map((v) => `<line y1="${T}" y2="${H - B}" x1="${x(v)}" x2="${x(v)}"/>`).join("")}</g>
    <g class="axis">${ticksY.map((v) => `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`).join("")}${ticksX.map((v) => `<text x="${x(v)}" y="${H - B + 18}" text-anchor="middle">${v}%</text>`).join("")}</g>
    <text class="axis-title" x="${(L + W - R) / 2}" y="${H - 8}" text-anchor="middle">${esc(t("ev.x"))}</text>
    <text class="axis-title" transform="translate(14 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">${esc(t("ev.y"))}</text>
    <path class="gline draw" style="--len:${glen.toFixed(0)}" d="M${x(76.1)},${y(4.1)}L${x(97.3)},${y(21.13)}"/>
    <path class="jline draw" style="--len:${len.toFixed(0)}" d="${path}"/>
    <circle class="pt-g solid pop" style="--i:4" cx="${x(97.3)}" cy="${y(21.13)}" r="5"/>
    <circle class="pt-g pop" style="--i:3" cx="${x(76.1)}" cy="${y(4.1)}" r="5"/>
    <circle class="pt-j pop" style="--i:0" cx="${x(52.6)}" cy="${y(0.34)}" r="6"/>
    <circle class="pt-j pop" style="--i:1" cx="${x(60.7)}" cy="${y(1.02)}" r="6"/>
    <circle class="pt-j pop" style="--i:2" cx="${x(76.1)}" cy="${y(7.93)}" r="4" fill-opacity=".6"/>
    <text class="lbl pop" style="--i:0" x="${x(52.6) + 12}" y="${y(0.34) + 4}">${esc(t("ev.p.rules"))} · 0.34%</text>
    <text class="lbl pop" style="--i:1" x="${x(60.7) + 12}" y="${y(1.02) + 4}">${esc(t("ev.p.cal"))} · 1.0%</text>
    <text class="lbl dim pop" style="--i:2" x="${x(76.1) - 10}" y="${y(7.93) - 6}" text-anchor="end">${esc(t("ev.p.cal2"))} · 7.9%</text>
    <text class="lbl dim pop" style="--i:3" x="${x(76.1) + 10}" y="${y(4.1) + 18}">${esc(t("ev.p.jgc2"))} · 4.1%</text>
    <text class="lbl dim pop" style="--i:4" x="${x(97.3) - 10}" y="${y(21.13) - 12}" text-anchor="end">${esc(t("ev.p.jgc"))} · 21%</text>
  </svg>`;
  const wasIn = el.classList.contains("in");
  el.innerHTML = svg;
  if (wasIn) el.classList.add("in");
}

function countUp(el) {
  const target = parseFloat(el.dataset.count), dec = +(el.dataset.dec || 0);
  if (reduced) return;
  const start = performance.now(), dur = 1600;
  const step = (now) => {
    const p = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - p, 4);
    el.textContent = (target * e).toFixed(dec);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ------------------------------------------------------------------------------------------------ small interactions
for (const f of $$(".feat")) {
  f.addEventListener("pointermove", (e) => {
    const r = f.getBoundingClientRect();
    f.style.setProperty("--mx", `${e.clientX - r.left}px`); f.style.setProperty("--my", `${e.clientY - r.top}px`);
  });
}
$("#codeTabs").addEventListener("click", (e) => {
  const b = e.target.closest(".tab");
  if (!b) return;
  for (const x of $$("#codeTabs .tab")) { const on = x === b; x.setAttribute("aria-selected", String(on)); x.tabIndex = on ? 0 : -1; }
  for (const k of ["py", "cli", "api", "mcp"]) $(`#code-${k}`).hidden = k !== b.dataset.code;
});
async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch { /* nothing else to try */ }
    ta.remove();
  }
  btn.textContent = t("use.copied"); btn.classList.add("done");
  setTimeout(() => { btn.textContent = t("use.copy"); btn.classList.remove("done"); }, 1600);
}
for (const b of $$("[data-copy]")) b.addEventListener("click", () => copyText($(b.dataset.copy).textContent, b));
$("#codeCopy").addEventListener("click", (e) => {
  const pre = $$(".code-card pre").find((p) => !p.hidden);
  copyText(pre.textContent.replace(/^\$ /gm, ""), e.currentTarget);
});
$("#langBtn").addEventListener("click", () => {
  lang = lang === "ja" ? "en" : "ja";
  store.set("jaden.lang", lang);
  applyLang();
  $("#hero-title").classList.add("in");
});
const bar = $("#bar");
addEventListener("scroll", () => bar.classList.toggle("scrolled", scrollY > 24), { passive: true });

// ------------------------------------------------------------------------------------------------ observers
const sceneObs = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) activateScene(e.target.dataset.scene, e.target);
}, { rootMargin: "-50% 0px -50% 0px" });
for (const s of $$("[data-scene]")) sceneObs.observe(s);

const revealObs = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.classList.add("in");
    for (const c of $$("[data-count]", e.target)) countUp(c);
    revealObs.unobserve(e.target);
  }
}, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
for (const el of $$(".rv, .chart")) revealObs.observe(el);

const stepObs = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) setStage(+e.target.dataset.step);
}, { rootMargin: "-48% 0px -48% 0px" });
for (const s of $$(".how-step")) stepObs.observe(s);

// ------------------------------------------------------------------------------------------------ boot
async function boot() {
  const [m, e] = await Promise.all([
    fetch("data/meta.json").then((r) => r.json()).catch(() => ({})),
    fetch("data/examples.json").then((r) => r.json()).catch(() => ({ items: {} })),
  ]);
  meta = m; examples = e; engine.meta = m;
  if (engine.wantStart) engine.start();
  $("#heroVersion").textContent = `v${m.jaden_version || "0.3"} · MIT`;
  $("#buildInfo").textContent = `JADEN ${m.jaden_version || ""} · ${m.jaden_commit || ""} · Pyodide ${m.pyodide || ""}`;
  applyLang();
  requestAnimationFrame(() => { $("#hero-title").classList.add("in"); $("#mark").classList.add("play"); });
  for (const el of $$(".hero .rv")) el.classList.add("in");
  runExample("normalize:shiba");
  if (sceneName === "console") applyMapState(consoleState);
  if (field) {
    field.onFrame = () => {
      updateCallouts(); updateHud();
      // A pointer resting on the map reads the light under it as soon as there is one: when the lights settle
      // after gathering, when a camera flight ends, when more lights are drawn. Pointer events alone miss these.
      if (hovering && pointer && !hudPick && !touch) queuePick();
    };
    field.addEventListener("ready", () => {
      field.beginIntro();
      if (sceneName === "hero") applyMapState(heroState); else if (sceneName === "console") applyMapState(consoleState);
    }, { once: true });
    field.setScene(SCENES[sceneName]);
    field.start();
    field.load("data/field.json").catch(() => { document.documentElement.classList.add("no-webgl"); });
  }
  if (sceneName === "hero") tickerStart();
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1200));
  setTimeout(() => idle(maybeStartEngine), 1500);
}
boot();
if (new URLSearchParams(location.search).has("debug")) window.__jaden = { field, engine };
