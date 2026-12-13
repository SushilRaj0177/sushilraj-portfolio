// sushilraj.dev/jaden — the page around the engine.
import { STRINGS, format } from "./i18n.js?v=c29";
import { Field, FORM, geoToWorld, drawStatic } from "./field.js?v=c31";
import { Engine } from "./engine.js?v=c8";
import { pressFx } from "./press.js?v=c1";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
pressFx({ reduced });
const touch = matchMedia("(hover: none)").matches;
// a phone's width, kept up to date by its resize; read from a variable because on a phone innerWidth makes the
// browser lay out the page first, and this is asked many times a frame
let NARROW = innerWidth < 721;
addEventListener("resize", () => { NARROW = innerWidth < 721; });
const narrow = () => NARROW;
const afterPaint = (f) => requestAnimationFrame(() => setTimeout(f, 0));
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

// ------------------------------------------------------------------------------------------------ language
let lang = (() => {
  const pre = document.documentElement.dataset.lang;          // index.html worked it out before the page was drawn
  if (pre === "ja" || pre === "en") return pre;
  const q = new URLSearchParams(location.search).get("lang");
  if (q === "ja" || q === "en") return q;
  const saved = store.get("jaden.lang");
  if (saved === "ja" || saved === "en") return saved;
  return (navigator.languages || [navigator.language || "en"]).some((l) => /^ja\b/i.test(l)) ? "ja" : "en";
})();
const has = (key) => key in STRINGS.en;
const t = (key, vars) => format(STRINGS[lang][key] ?? STRINGS.en[key] ?? key, vars);
const tl = (key, fallback, vars) => (has(key) ? t(key, vars) : fallback);   // a label, or the raw value when there is none
const pct = (p, d = 0) => `${(p * 100).toFixed(d)}%`;
const clip = (s, n = 140) => { const c = [...String(s ?? "")]; return c.length > n ? c.slice(0, n).join("") + "…" : c.join(""); };
const postalDigits = (s) => String(s ?? "").normalize("NFKC").replace(/^〒/, "").replace(/[\s\-‐−ー－]/g, "");
const num = (n) => Number(n).toLocaleString("en-US");

function applyLang() {
  document.documentElement.lang = lang;
  window.jadenFonts?.(lang);                                  // the Japanese headings' face, when it is wanted
  document.title = t("meta.title");
  // only what differs is written: a page already in its language is not laid out again for nothing
  for (const el of $$("[data-i18n]")) { const v = t(el.dataset.i18n); if (el.textContent !== v) el.textContent = v; }
  refreshDock();
  for (const el of $$("[data-i18n-html]")) {
    if (el.id === "hero-title" && el.dataset.split === lang) continue;   // in this language already, in its words
    const v = t(el.dataset.i18nHtml);
    if (el.innerHTML !== v) el.innerHTML = v;
  }
  for (const el of $$("[data-i18n-attr]")) {
    for (const pair of el.dataset.i18nAttr.split(";")) {
      const [attr, key] = pair.split(":"), v = t(key);
      if (el.getAttribute(attr) !== v) el.setAttribute(attr, v);
    }
  }
  $("#langBtn").setAttribute("lang", lang === "ja" ? "en" : "ja");
  $("#pmLang")?.setAttribute("lang", lang === "ja" ? "en" : "ja");
  $("#menuBtn")?.setAttribute("aria-label", t($("#menuBtn").getAttribute("aria-expanded") === "true" ? "menu.close" : "menu.open"));
  $("#keyHover").textContent = t(touch ? "key.hover.touch" : "key.hover");
  setKeyCollapsed(keyCollapsed);
  if ($("#hero-title").dataset.split !== lang) splitWords($("#hero-title"));
  const fm = $("#featMore");
  if (fm) fm.textContent = ["f4.t", "f5.t", "f7.t", "f8.t", "f9.t", "f10.t", "f11.t", "f14.t"].map((k) => t(k)).join(" · ");
  for (const em of $$("#hero-title em")) em.dataset.dust = em.textContent;   // its dust is drawn from a copy of the word
  renderChips();
  afterPaint(tabEdges);                                        // both measure the page: once it is laid out, not before
  renderStage();
  afterPaint(stickDeck);
  renderChart();
  updateEngineUI();
  if (lastRender?.waiting) renderWait();
  else if (lastRender?.engineError) renderEngineError();
  else if (lastRender?.tool) render(lastRender.tool, lastRender.out, lastRender.opts, true);
  if (tickShown) showTick(tickShown, true);
  if (hudPick) showHud(hudPick);
  labelKey = "";
  updateKeyNow();
}

// Japanese is split into phrases, not words: kana endings and punctuation stay with the word before them, so a line
// never breaks inside 分からない or before a 、
const GLUE = /^[\u3040-\u309F\u3000-\u303F\u30FC\uFF01-\uFF0F\uFF1A-\uFF20]/;
const JA_CHARS = /[\u3040-\u30FF\u3400-\u9FFF\uFF00-\uFFEF]/;
const phrases = (segs) => segs.reduce((out, x) => { if (out.length && GLUE.test(x)) out[out.length - 1] += x; else out.push(x); return out; }, []);
function splitWords(el) {
  let i = 0;
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) {
        const parts = lang !== "ja" ? child.textContent.split(/(\s+)/)
          : typeof Intl !== "undefined" && Intl.Segmenter                  // break Japanese only between words
            ? phrases([...new Intl.Segmenter("ja", { granularity: "word" }).segment(child.textContent)].map((x) => x.segment))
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
  el.dataset.split = lang; el.classList.add("split");      // it is hidden until now (style.css), so it comes in whole
  // a phrase that runs on past an emphasised word (分からない|とき、) is kept with it on one line
  if (lang === "ja") for (const w of [...el.querySelectorAll(".w")]) {
    const prev = w.previousSibling;
    if (prev && prev.nodeType === 1 && !prev.classList.contains("w") && prev.tagName !== "BR" && GLUE.test(w.textContent)) {
      const nb = document.createElement("span");
      nb.className = "nb";
      prev.replaceWith(nb); nb.append(prev, w);
    }
  }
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
if (field && !field.motion) document.documentElement.classList.add("map-still");   // style.css: what is not held then

// the scenes' slow turning: still where the map is (field.js: a software renderer)
const sceneNow = () => (field?.soft ? 0 : performance.now());
const yawFor = (aspect) => (aspect > 1.15 ? 0.5 : aspect < 0.8 ? -0.38 : 0.12);
// The footer on a phone: the skyline seen close, the camera travelling slowly along Japan, Kyushu to Hokkaido and back,
// always looking in from the Pacific side.
const SPINE = [[33.6, 130.4], [34.4, 132.5], [34.7, 135.5], [35.2, 136.9], [35.7, 139.7], [37.4, 140.4], [38.3, 140.9], [40.0, 141.1],
  [41.8, 140.8], [43.1, 141.4]].map(([la, lo]) => geoToWorld(la, lo));
const spineLen = SPINE.reduce((acc, q, i) => (i ? [...acc, acc[i - 1] + Math.hypot(q[0] - SPINE[i - 1][0], q[1] - SPINE[i - 1][1])] : [0]), []);
function spineAt(d) {
  d = Math.max(0, Math.min(spineLen[spineLen.length - 1], d));
  let i = 1;
  while (i < SPINE.length - 1 && spineLen[i] < d) i++;
  const a = SPINE[i - 1], b = SPINE[i], u = (d - spineLen[i - 1]) / (spineLen[i] - spineLen[i - 1]);
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
}
function skyPan() {
  const L = spineLen[spineLen.length - 1], u = 0.5 - 0.5 * Math.cos((sceneNow() / 110000) * 2 * Math.PI);
  const d = 2 + u * (L - 4), p = spineAt(d), a = spineAt(d - 1.2), b = spineAt(d + 1.2);
  const fx = -(b[1] - a[1]), fy = b[0] - a[0];                // across the spine, looking inland
  return { cx: p[0], cy: p[1], yaw: Math.atan2(-fx, fy) };
}
let heroState = null, consoleState = null, featState = null, sceneName = "hero", activeSection = "top";
// On a phone the map is seen only through windows cut in the dark page (style.css: "The phone"). Each scene is framed
// in its own window, and whole even where the window runs off the screen, so the picture scrolls with the page like a
// photograph printed in it.
const WIN = { hero: $(".hero-window"), wide: $(".map-window"), card: $(".map-card"), cover: $(".cover-win"), lens: $(".kyo-win"), stage: $(".fabric-stage") };
const SCENES = {
  hero: { form: FORM.MAP, window: WIN.hero, get fullWindow() { return narrow(); }, pitch: 0.6, yaw: (a) => yawFor(a) + 0.05 * Math.sin(sceneNow() / 11000), fit: () => heroState?.fit || "japan", gain: 1, inset: () => keyInset(), borders: true },
  console: { form: FORM.MAP, get window() { return narrow() ? WIN.card : WIN.wide; }, get fullWindow() { return narrow(); }, pitch: 0.5, yaw: () => 0.06 * Math.sin(sceneNow() / 9000), fit: () => consoleState?.fit || "japan", gain: 1, minDist: 0.9, inset: () => keyInset(), borders: true },
  // How it works: a river of dust carrying real messy addresses, cleaned as they cross
  // (on a phone the river is seen from further off, so it runs right across its cover as a river and not as a slab of dust)
  stream: { form: FORM.STREAM, get window() { return narrow() ? WIN.cover : null; }, get fullWindow() { return narrow(); }, pitch: 0.32, yaw: 0, get dist() { return narrow() ? 64 : 30; }, fit: { cx: 0, cy: 0 }, get gain() { return narrow() ? 1.5 : 1.45; } },
  // the evidence: Kyoto's grid of streets, where addresses are written by street and direction
  // (where the words fill the width, a phone or a tablet, the city and its avenues run quiet instead of as bright seams
  // through them)
  // (on a wide screen too the avenues keep their light low enough that the chart and its words read over them)
  // (on a phone it fills the screen, held while the page scrolls on; once it has come, it is Kyoto as it is, the view
  // coming down into its streets as the page goes: kyoto.js, kyoCam)
  sea: { get form() { return kyotoOn() ? FORM.KYOTO : FORM.SEA; }, get window() { return narrow() ? WIN.lens : null; }, get fullWindow() { return narrow(); },
    get pitch() { return kyotoOn() ? kyoCam().pitch : narrow() ? 0.85 : 1.0; }, get yaw() { return kyotoOn() ? kyoCam().yaw : 0; },
    get dist() { return kyotoOn() ? kyoCam().dist : narrow() ? 38 : 15; }, get drop() { return narrow() ? -0.08 : 0; },
    get fit() { return kyotoOn() ? kyoFit() : { cx: 0, cy: -5 }; }, get gain() { return kyotoOn() ? KYO.gain : narrow() ? 1.4 : innerWidth <= 1020 ? 0.62 : 1.3; },
    get streets() { return narrow() ? 0.8 : innerWidth <= 1020 ? 0.3 : 0.55; }, amb: "rain", fog: [1.8, 3.6] },
  quiet: { form: FORM.MAP, window: null, pitch: 0, yaw: 0, fit: "japan", gain: 0.5, margin: 1.02 },
  // the quiet parts each have their own life
  // The features: Japan, low and turning, its towns lighting up now and then as if addresses were being checked; with
  // the pointer on an entry, the map flies to that entry's own example, worked out by JADEN, and shows what it found.
  feat: {
    form: FORM.MAP, window: null, fit: () => featState?.fit || "japan", gain: 0.85, margin: 1.02, minDist: 0.9, borders: true,
    get pitch() { return featState?.fit ? 0.62 : 0.92; },
    yaw: () => (featState?.fit ? 0.2 : 0.35 + sceneNow() * 0.000035),
    get amb() { return featState ? featState.amb : "pings"; },
  },
  // the footer: Japan standing up, every town as tall as its neighbourhood is crowded, its cities named
  fabric: {
    form: FORM.FABRIC, window: WIN.stage, fit: () => (narrow() ? skyPan() : "japan"), margin: 1.12, fog: [1.1, 2.4],
    // on a phone the skyline keeps to its stage and scrolls away with it, instead of filling the screen behind the
    // credits once the stage has gone by
    get fullWindow() { return narrow(); },
    get gain() { return narrow() ? 1.5 : 1.15; }, get drop() { return narrow() ? 0.3 : 0.2; },
    get pitch() { return narrow() ? 1.24 : 1.12; }, get dist() { return narrow() ? 12.5 : undefined; },
    yaw: () => (narrow() ? skyPan().yaw : 0.8),
  },
  // the code and the paper: Japan turning slowly behind them, low, so long paragraphs read over it (on a phone the words
  // fill the width, so lower still)
  use: { form: FORM.MAP, window: null, pitch: 0.75, yaw: () => sceneNow() * 0.00004, fit: "japan", get gain() { return narrow() ? 0.8 : 0.6; }, margin: 1.06 },
  paper: { form: FORM.MAP, window: null, pitch: 0.6, yaw: () => 0.35 + sceneNow() * 0.00002, fit: "japan", get gain() { return narrow() ? 0.75 : 0.5; }, margin: 1.1, get drop() { return narrow() ? 0 : 0.34; }, amb: "spores" },   // Japan low, under the paper
};
const mapScene = () => sceneName === "hero" || sceneName === "console";
const currentState = () => (sceneName === "hero" ? heroState : sceneName === "console" ? consoleState : sceneName === "feat" ? featState : null);
const mapSettled = () => field && field.ready && field.form.to === FORM.MAP && field.form.prog >= 1;

function activateScene(name, section) {
  if (sceneName === name && section?.id === activeSection) return;
  sceneName = name; activeSection = section?.id;
  for (const a of $$(".nav a")) a.classList.toggle("on", a.dataset.nav === section?.id);
  refreshDock();
  if (field) {
    field.setScene(SCENES[name]);
    applyMapState(currentState());
  }
  if (name === "hero") tickerStart(); else tickerStop();
  hideHud();                                                  // a read-out belongs to the scene it was asked in
  field?.emphasize(null);
  updateKeyNow();
}

function applyMapState(st) {
  updateKeyNow();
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
function visibleWindow() {
  const el = SCENES[sceneName]?.window;
  if (!el) return { x0: 0, y0: 0, x1: innerWidth, y1: innerHeight };
  const r = el.getBoundingClientRect();
  return { x0: Math.max(0, r.left), y0: Math.max(0, r.top), x1: Math.min(innerWidth, r.right), y1: Math.min(innerHeight, r.bottom), h: r.height };
}
function windowVisible() {
  const r = visibleWindow();
  if (r.h == null) return true;
  return r.y1 - r.y0 > Math.min(r.h, innerHeight) * 0.45;
}
function updateCallouts() {
  const show = mapSettled() && mapScene() && windowVisible();
  const vw = narrow() ? visibleWindow() : null;                // on a phone a light outside its window is not named
  const placed = [];
  for (const c of callouts) {
    const p = show ? field.project(c.lat, c.lon) : null;
    const off = !p || p.x < 8 || p.x > innerWidth - 8 || p.y < 70 || p.y > innerHeight - 8 ||
      (vw && (p.x < vw.x0 + 6 || p.x > vw.x1 - 6 || p.y < vw.y0 + 6 || p.y > vw.y1 - 6));
    c.el.classList.toggle("off", !!off);
    if (off) continue;
    c.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
    if (!c.w) {
      const tag = c.el.querySelector(".tag, .callout-count");
      c.w = tag.offsetWidth; c.h = tag.offsetHeight;
      c.base = c.count ? -c.h / 2 : c.el.classList.contains("small") ? 8 : 10;
    }
    const flip = !c.count && p.x + c.w > innerWidth - 12;   // near the right edge: hang the label leftwards
    c.el.classList.toggle("left", flip);
    let x0 = c.count ? p.x - c.w / 2 : flip ? p.x + 1 - c.w : p.x - 1;
    const shift = x0 < 8 ? 8 - x0 : x0 + c.w > innerWidth - 8 ? innerWidth - 8 - x0 - c.w : 0;   // keep the label on screen
    x0 += shift;
    c.el.style.setProperty("--shift", `${shift.toFixed(1)}px`);
    let lift = 0, rect = null, k = 0;                         // lift a label until it clears the ones already placed
    for (; k < 6; k++) {
      const y1 = p.y - c.base - lift;
      rect = { x0, x1: x0 + c.w, y0: y1 - c.h, y1 };
      if (!placed.some((q) => overlaps(rect, q, 4))) break;
      lift += c.h + 6;
    }
    c.el.style.zIndex = String(10 - Math.min(k, 6));
    placed.push(rect, { x0: p.x - 8, x1: p.x + 8, y0: p.y - 8, y1: p.y + 8 });
    if (!c.count) c.el.style.setProperty("--lift", `${lift}px`);
  }
  calloutRects = placed;
  calloutRoot.classList.toggle("dim", !!hudPick);
}
const overlaps = (a, b, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.y0 < b.y1 + m && a.y1 > b.y0 - m;

// ------------------------------------------------------------------------------------------------ map states for results
function placeName(d) {
  const c = d.components || {};
  const town = c.hokkaido_grid?.raw_clause || (c.town && c.town_verified ? `${c.town}${c.chome != null ? c.chome + "丁目" : ""}` : "");
  return `${c.city || ""}${c.ward || ""}${town ? " " + town : ""}`.trim() || muniLabel(d.lg_code);
}
function stateForRecord(d, where) {
  if (!d) return null;
  const hero = where === "hero";
  if (d.status === "ACCEPTED") {
    let lat = d.location?.latitude, lon = d.location?.longitude;
    const m = muni(d.lg_code);
    if (lat == null && m) { lat = m.lat; lon = m.lon; }
    const caption = t(hero ? "now.hero.ok" : "now.ok", { place: muniLabel(d.lg_code) });
    const ctx = m ? [{ pref: m.pref }] : [];                // the address's first level: its prefecture, faintly round it
    if (lat == null) return { hi: d.lg_code ? [{ code: d.lg_code, color: "jade" }, ...ctx] : [], caption };
    const half = hero ? (reduced ? null : 0.85) : d.location ? 0.55 : 0.6;
    const postal = d.postal_code && !/0000$/.test(d.postal_code) ? `〒${d.postal_code}` : "";
    const small = hero ? postal : [t("co.answer"), postal].filter(Boolean).join(" · ");
    return {
      hi: [{ code: d.lg_code, color: "jade" }, ...ctx], focus: { lat, lon }, fit: half ? boxAround(lat, lon, half) : null, caption,
      callouts: [{ lat, lon, html: `<span lang="ja">${esc(placeName(d))}</span><small>${esc(small)}</small>` }],
    };
  }
  if (d.status === "AMBIGUOUS") {
    const codes = (d.candidates || []).map(codeIn).filter(Boolean);
    const ms = codes.map(muni).filter((m) => m && m.lat != null);
    const lat = ms.reduce((a, m) => a + m.lat, 0) / (ms.length || 1), lon = ms.reduce((a, m) => a + m.lon, 0) / (ms.length || 1);
    const town = d.components?.town || d.input;
    return {
      hi: codes.map((code) => ({ code, color: "amber" })), fit: reduced && hero ? null : boxOf(ms, 0.6),
      caption: hero ? t("now.hero.amb", { n: codes.length, town }) : t("now.amb", { n: codes.length }),
      callouts: ms.length ? [{ lat, lon, count: true, html: esc(t("tick.ambiguous", { n: codes.length })) }] : [],
    };
  }
  return { hi: [], alarm: !hero, caption: t("now.none") };
}

// ------------------------------------------------------------------------------------------------ hero ticker
const TICKS = ["fullwidth", "kyoto", "nishiki", "kana", "sapporo", "merged", "fuchu", "shiba"];
let tickI = -1, tickTimer = 0, tickOn = false, tickShown = null, tickPaused = false, tickSeq = 0, unpauseTimer = 0;
const TICK_MS = reduced ? 9000 : 6200;

function scramble(el, text, dur, alive) {
  if (reduced || !dur) { el.textContent = text; return Promise.resolve(); }
  const pool = "アイウエオカキクケコサシスセソタチツテト丁目番号町区市都道府県〒0123456789ーノ";
  const chars = [...text];
  const start = performance.now();
  return new Promise((done) => {
    const step = (now) => {
      if (!alive()) return done();                      // a newer example (or a language switch) took over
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
  el.textContent = tl(`status.${status}`, status);
}

async function showTick(id, instant = false) {
  const e = ex(`normalize:${id}`);
  if (!e) return;
  const my = ++tickSeq, alive = () => my === tickSeq;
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
  $("#tickOut").lang = amb ? lang : "ja";                      // an address is Japanese; the word for "can't tell" is the page's
  await scramble($("#tickIn"), d.input, instant ? 0 : 380, alive);
  if (!alive()) return;
  statusPill($("#tickStatus"), d.status);
  await scramble($("#tickOut"), out, instant ? 0 : 700, alive);
  if (!alive()) return;
  note.innerHTML = t(`tick.${id}`); note.style.opacity = "1";
  heroState = stateForRecord(d, "hero");
  if (sceneName === "hero") applyMapState(heroState);
}
function tickerStart() {
  if (tickOn || !examples.items["normalize:shiba"]) return;
  tickOn = true;
  const loop = async () => {
    if (!tickOn) return;
    if (tickPaused) { tickTimer = setTimeout(loop, 400); return; }   // the visitor is exploring the map
    tickI = (tickI + 1) % TICKS.length;
    await showTick(TICKS[tickI]);
    if (tickOn) tickTimer = setTimeout(loop, TICK_MS);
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
  engineBtn.setAttribute("aria-label", text);
  $("#engineText").textContent = text;
  const line = $("#engineLine");
  if (line) { line.dataset.state = state; $("#engineLineText").textContent = text; }
  $("#engineProg").style.strokeDashoffset = String(47.12 * (1 - prog));
  if (!enginePop.hidden) renderEnginePop();
  if (lastRender?.waiting) renderWait();
  if (lastRender?.opts?.pre && lastRender.tool) {           // keep the "precomputed" note honest about the engine
    const note = resultEl.querySelector(".lat.pre");
    if (note) note.textContent = preNote();
  }
  if (hudPick && s !== "loading") showHud(hudPick);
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
    if ((lastRender?.opts?.pre || lastRender?.engineError || rerunOnReady) && lastRun) runTool(lastRun.tool, lastRun.params, null, true);  // show the live result
    rerunOnReady = false;
    if (hudPick) lookUpHud(hudPick);
    else if (!hudWarm) { hudWarm = true; engine.call("/v1/reverse", { lat: 35.68, lon: 139.76, limit: 1 }, "hud").catch(() => {}); }
  }
});
let hudWarm = false, rerunOnReady = false;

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
// The first few of a tool's examples show at once; the rest wait behind "n more" (Check has twelve, which otherwise stand
// as a wall between the field and its answer).
const CHIPS_SHOWN = 6;
const chipsOpen = new Set();
const CHIPS = {
  normalize: ["shiba", "nishiki", "kyoto", "fullwidth", "typo", "notaddr", "fuchu", "merged", "kana", "sapporo", "kanji", "rural"],
  resolve: ["nishiki", "sapporo", "sakae", "shiba"],
  compare: ["same", "variant", "diff"],
  extract: ["email", "label"],
  postal: ["shiba", "sapporo", "naha"],
  history: ["hatogaya", "hamamatsu", "kasahara"],
  audit: ["retired", "ok", "conflict"],
};
let currentTool = "normalize", runSeq = 0, lastRender = null, lastRun = null, activeChip = null;
const resultEl = $("#result");
const form = (tool) => $(`#tool-${tool}`);
const exampleFor = (tool, params) => Object.keys(examples.items).find((k) => k.startsWith(tool + ":") && JSON.stringify(examples.items[k].params) === JSON.stringify(params)) || null;

function chipText(tool, p) {
  if (tool === "compare") return `${p.a} ⇄ ${p.b}`;
  if (tool === "extract") return p.text.slice(0, 26) + "…";
  if (tool === "audit") return `${p.code} · ${p.address}`;
  return p.q || p.code;
}
function renderChips() {
  for (const box of $$("[data-chips]")) {
    const tool = box.dataset.chips, ids = (CHIPS[tool] || []).filter((id) => ex(`${tool}:${id}`));
    const open = chipsOpen.has(tool), extra = ids.length - CHIPS_SHOWN;
    box.classList.toggle("open", open);
    box.innerHTML = ids.map((id, i) => {
      const e = ex(`${tool}:${id}`), key = `${tool}:${id}`;
      return `<button type="button" class="chip${key === activeChip ? " on" : ""}${i >= CHIPS_SHOWN ? " extra" : ""}" data-ex="${key}"><b lang="ja">${esc(chipText(tool, e.params))}</b><small>${esc(t(`ex.${tool}.${id}`))}</small></button>`;
    }).join("") + (extra > 0 ? `<button type="button" class="chip chip-more" aria-expanded="${open}">${esc(open ? t("examples.less") : t("examples.more", { n: extra }))}</button>` : "");
  }
}
document.addEventListener("click", (e) => {
  const more = e.target.closest?.(".chip-more");
  if (!more) return;
  const tool = more.closest("[data-chips]").dataset.chips;
  if (chipsOpen.has(tool)) chipsOpen.delete(tool); else chipsOpen.add(tool);
  renderChips();
  const box = $(`[data-chips="${tool}"]`);
  if (chipsOpen.has(tool)) box.querySelector(".chip.extra")?.focus({ preventScroll: true });
  else box.querySelector(".chip-more")?.focus({ preventScroll: true });
});
function markChip(key) {
  activeChip = key;
  const [tool, id] = String(key).split(":");
  if (key && (CHIPS[tool] || []).indexOf(id) >= CHIPS_SHOWN && !chipsOpen.has(tool)) { chipsOpen.add(tool); renderChips(); }   // the one in use stays in view
  for (const c of $$(".chip")) c.classList.toggle("on", c.dataset.ex === key);
}

function selectTool(tool, focus = false) {
  currentTool = tool;
  for (const b of $$("#toolTabs .tab")) {
    const on = b.dataset.tool === tool;
    b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1;
  }
  for (const f of $$(".tool")) f.hidden = f.dataset.tool !== tool;
  $("#toolPanel")?.setAttribute("aria-labelledby", `tab-${tool}`);   // one panel, named by the tab that is chosen
  if (focus) form(tool).querySelector("input, textarea")?.focus();
  // on a phone the row scrolls: the chosen tool comes to its middle, so the ones either side show
  const row = $("#toolTabs"), b = $(`#tab-${tool}`);
  if (row && b && row.scrollWidth > row.clientWidth + 4) row.scrollTo({ left: b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: reduced ? "auto" : "smooth" });
}
// where the tools' row scrolls, its edges fade on the side that has more
function tabEdges() {
  const row = $("#toolTabs");
  if (!row) return;
  const max = row.scrollWidth - row.clientWidth;
  row.classList.toggle("more-l", max > 4 && row.scrollLeft > 4);
  row.classList.toggle("more-r", max > 4 && row.scrollLeft < max - 4);
}
$("#toolTabs")?.addEventListener("scroll", tabEdges, { passive: true });
addEventListener("resize", tabEdges);

$("#toolTabs").addEventListener("click", (e) => {
  const b = e.target.closest(".tab");
  if (!b || b.dataset.tool === currentTool) return;
  const tool = b.dataset.tool;
  selectTool(tool);
  const params = TOOLS[tool].read(form(tool));
  if (TOOLS[tool].ok(params)) {                             // keep what the visitor typed in this tool
    const key = exampleFor(tool, params);
    markChip(key);
    runTool(tool, params, key);
  } else if (CHIPS[tool]?.[0]) runExample(`${tool}:${CHIPS[tool][0]}`);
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
  if (narrow()) {
    const c = WIN.card.getBoundingClientRect(), want = $("#bar").getBoundingClientRect().bottom + 12;
    if (c.top > innerHeight * 0.45 || c.top < want - 24) scrollBy({ top: c.top - want, behavior: reduced ? "auto" : "smooth" });
    return;
  }
  const r = resultEl.getBoundingClientRect();
  if (r.top > innerHeight * 0.72) scrollBy({ top: Math.min(r.top - innerHeight * 0.35, r.height + 200), behavior: reduced ? "auto" : "smooth" });
}

function runExample(key, user = false) {
  const e = ex(key);
  if (!e) return;
  const [tool] = key.split(":");
  if (tool !== currentTool) selectTool(tool);
  TOOLS[tool].fill(form(tool), e.params);
  markChip(key);
  runTool(tool, e.params, key, false, user);
}

for (const f of $$(".tool")) {
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    sugGen++; hideSuggest();
    const tool = f.dataset.tool, params = TOOLS[tool].read(f);
    if (!TOOLS[tool].ok(params)) { f.querySelector("input, textarea")?.focus(); return; }
    const key = exampleFor(tool, params);
    markChip(key);
    if (touch) f.querySelector("input:focus, textarea:focus")?.blur();
    runTool(tool, params, key, false, true);
  });
  f.addEventListener("focusin", () => engine.start(), { once: true });
}

async function runTool(tool, params, exKey, live = false, user = false) {
  const seq = ++runSeq;
  lastRun = { tool, params };
  const pre = exKey ? ex(exKey) : null;
  if (engine.state !== "ready" && !live) {
    if (pre) render(tool, { ok: pre.ok, data: pre.data }, { pre: true });
    else if (engine.state === "error") { renderEngineError(); if (user) revealResult(); return; }
    else renderWait();
    if (user) revealResult();
  }
  // an example the page shows by itself, before anyone has asked for the engine, stands as it was worked out: asking
  // here would start the engine's 14 MB with the page, ahead of the map (it is shown live once the engine is in)
  if (pre && !user && !live && engine.state === "idle") return;
  try {
    const out = await engine.call(TOOLS[tool].path, params);
    if (seq !== runSeq) return;
    render(tool, out, { ms: out.ms });
    if (user) revealResult();
  } catch (err) {
    if (err.dropped || seq !== runSeq) return;
    if (pre) render(tool, { ok: pre.ok, data: pre.data }, { pre: true }, true);   // the example still stands
    else renderEngineError();
  }
}

// with no answer to show, the map lets go of the previous one rather than keep showing it
function emptyConsole(caption) {
  consoleState = { hi: [], caption };
  if (sceneName === "console") applyMapState(consoleState); else updateKeyNow();
}
function renderWait() {
  const was = lastRender?.waiting;
  lastRender = { waiting: true };
  resultEl.innerHTML = `<div class="wait"><span class="spin"></span><span>${esc(t("r.wait", { p: Math.round(engine.progress * 100) }))}</span></div>`;
  if (!was || consoleState?.caption !== t("now.wait")) emptyConsole(t("now.wait"));
}
function renderEngineError() {
  lastRender = { engineError: true };
  resultEl.innerHTML = `<p class="err">${esc(t("err.engine"))}</p><div class="res-actions"><button class="small-btn jade" type="button" data-retry>${esc(t("err.retry"))}</button></div>`;
  emptyConsole(t("now.engine"));
}

function preNote() {
  return engine.state === "error" ? t("r.pre.error") : engine.state === "idle" ? t("r.pre.idle") : t("r.pre");
}
function head(pillCls, pillText, extra, opts) {
  const lat = opts.pre ? `<span class="lat pre">${esc(preNote())}</span>`
    : opts.ms != null ? `<span class="lat">${t("r.ms", { ms: opts.ms < 10 ? opts.ms.toFixed(1) : Math.round(opts.ms) })}</span>` : "";
  return `<div class="res-head"><span class="pill ${pillCls}">${esc(pillText)}</span>${extra ? `<span class="reason">${esc(extra)}</span>` : ""}${lat}</div>`;
}

function jsonBlock(data) {
  const s = esc(JSON.stringify(data, null, 2))
    .replace(/(&quot;[^&]*?&quot;)(\s*:)/g, '<span class="j-k">$1</span>$2')
    .replace(/:\s(&quot;.*?&quot;)/g, (m, v) => `: <span class="j-s"${JA_CHARS.test(v) ? ' lang="ja"' : ""}>${v}</span>`)
    .replace(/:\s(-?\d+(?:\.\d+)?)/g, ': <span class="j-n">$1</span>')
    .replace(/:\s(true|false|null)/g, ': <span class="j-b">$1</span>');
  return `<details class="json"><summary>${esc(t("r.json"))}</summary><pre>${s}</pre></details>`;
}

function render(tool, out, opts = {}, quiet = false) {
  lastRender = { tool, out, opts };
  field?.emphasize(null);
  if (!out.ok) {
    const err = out.data?.error || {};
    let msg = tl(`err.${err.code}`, err.message || "");
    if (tool === "postal" && err.code === "not_found" && !/^\d{7}$/.test(postalDigits(lastRun?.params?.code))) msg = t("err.postal_format");
    resultEl.innerHTML = `${head("bad", t("status.UNSUPPORTED"), "", opts)}<p class="msg">${esc(msg)}</p>`;
    consoleState = { hi: [], alarm: !quiet, caption: t("now.none") };
  } else {
    const r = RENDER[tool](out.data, opts);
    resultEl.innerHTML = r.html;
    consoleState = r.state;
    if (consoleState?.hi?.length || consoleState?.callouts?.length) {
      resultEl.querySelector(".res-head")?.insertAdjacentHTML("beforeend", `<button class="seemap" type="button" data-seemap>${esc(t("r.seemap"))} <span data-arrow aria-hidden="true">↑</span></button>`);
    }
    if (quiet && consoleState) consoleState.alarm = false;
  }
  if (sceneName === "console") {
    if (quiet) { setCallouts(consoleState?.callouts || []); updateKeyNow(); }
    else applyMapState(consoleState);
  } else updateKeyNow();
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
    return `<li class="part ${cls}" data-k="${k}" style="--i:${i}" data-note="${esc(t("part.inferred"))}"><b lang="ja">${esc(val[k])}</b><small>${esc(t(`part.${k}`))}</small></li>`;
  }).join("");
}
// JADEN explains itself in English; the common explanations, in Japanese for the Japanese page
const NOTES_JA = [
  [/^'(.+)' is a municipality and also a town name in (\d+) other place\(s\)$/, "「$1」は市区町村名で、ほかの $2 か所では町名でもあります"],
  [/^(.+) no longer exists; its area is now part of (.+)$/, "$1は現在ありません。その区域は今の$2に含まれます"],
  [/^(\S+) no longer exists; the address names its successor (\S+)$/, "$1 は廃止されたコードです。住所は後継の $2 を指しています"],
  [/^corrected town '(.+)' to the registered '(.+)' \(one character differs\)$/, "町名「$1」を登録名「$2」に直しました（1 文字違い）"],
  [/^did you mean (.+?)\? '(.+)' is one character away$/, "もしかして「$1」？「$2」と 1 文字違いです"],
  [/^no block or lot number: this locates an area, not a building$/, "番地・号がないため、建物ではなく地域を指しています"],
  [/^read from kana: (.+) -> (.+)$/, "かなから読み取りました：$1 → $2"],
  [/^resolved (\d+) candidate municipalities to (.+) by town '(.+)'$/, "町名「$3」で、候補の $1 市区町村から $2 に絞り込みました"],
  [/^the address names (\S+)$/, "住所は $1 を指しています"],
  [/^the municipality is ambiguous: the text is returned as written, not interpreted$/, "市区町村を特定できないため、書かれたとおりに返しています"],
  [/^town '(.+)' is not registered in (.+)$/, "町名「$1」は$2に登録されていません"],
  [/^(.+) is divided into 丁目; read (.+) as (.+)$/, "$1は丁目に分かれているため、$2 を $3 と読みました"],
  [/^(.+) is not divided into 丁目; kept (.+) as a lot number$/, "$1は丁目に分かれていないため、$2 を番地としました"],
  [/^(\S+) is neither a current nor a retired municipality code$/, "$1 は現行・廃止いずれの市区町村コードでもありません"],
  [/^the address could not be read$/, "住所を読み取れませんでした"],
  [/^no code to compare with$/, "比べるコードがありません"],
  [/^the address uses the former name (.+)$/, "住所は旧名称「$1」を使っています"],
  [/^the district exists in the claimed municipality and in (\d+) other\(s\)$/, "その町字は、コードの市区町村とほか $1 か所にあります"],
  [/^the district does not exist in the claimed municipality; it exists in (\d+) other\(s\)$/, "その町字はコードの市区町村になく、ほか $1 か所にあります"],
  [/^different rooms in the same building$/, "同じ建物の別の部屋です"],
  [/^at least one input is not a resolvable address$/, "少なくとも一方が住所として読み取れません"],
  [/^building names differ$/, "建物名が異なります"],
  [/^same building name$/, "建物名が同じです"],
  [/^no town is written: the numbers cannot be placed in (.+)$/, "町名がないため、番号を$1の中で特定できません"],
  [/^no ward or town is written: the numbers cannot be placed in (.+)$/, "区・町名がないため、番号を$1の中で特定できません"],
  [/^read '(.+)' as the registered town (.+)$/, "「$1」を登録町名「$2」と読みました"],
];
function noteItem(w, cls = "") {
  let text = w, l = "en";
  if (lang === "ja") for (const [re, ja] of NOTES_JA) if (re.test(w)) { text = w.replace(re, ja); l = "ja"; break; }
  return `<li class="${cls}" lang="${l}">${esc(text)}</li>`;
}
const CANT_PLACE = new Set(["UNSUPPORTED", "MALFORMED", "REJECTED", "INVALID"]);
const levelName = (x) => tl(`prec.${x}`, x);

const RENDER = {
  normalize(d, opts) {
    const st = d.status, cls = st === "ACCEPTED" ? "ok" : st === "AMBIGUOUS" ? "warn" : "bad";
    let h = head(cls, tl(`status.${st}`, st) + (st === "ACCEPTED" && d.verification_level ? ` · ${t(`level.${d.verification_level}`)}` : ""), "", opts);
    if (CANT_PLACE.has(st)) {
      h += `<p class="canon dim" lang="ja">${esc(clip(d.input))}</p>`;
      const said = has(`reason.${d.reason}`) ? t(`reason.${d.reason}`) : lang === "ja" ? d.message_ja : d.message;
      h += st === "MALFORMED" && d.reason !== "TOO_LONG" ? `<p class="msg">${esc(t("r.malformed"))}</p>`
        : `<p class="msg">${esc(said)}</p><p class="msg">${esc(t("r.notplace"))}</p>`;
    } else {
      h += `<p class="canon" lang="ja">${esc(d.canonical)}</p>`;
      if (d.english) h += `<p class="en">${esc(d.english)}</p>`;
      if (d.kana) h += `<p class="kana" lang="ja">${esc(d.kana)}</p>`;
      if (st === "ACCEPTED") {
        const parts = partsOf(d);
        if (parts) h += `<ul class="parts">${parts}</ul><p class="parts-hint">${esc(t("r.parts.hint"))}</p>`;
      }
      const facts = [];
      if (d.lg_code) facts.push([t("r.lg"), d.lg_code]);
      if (d.postal_code && !/0000$/.test(d.postal_code)) facts.push([t("r.postal"), `〒${d.postal_code}`]);
      if (st === "ACCEPTED") facts.push([t("r.verified"), t(`level.${d.verification_level}`)], [t("r.precision"), levelName(d.precision)]);
      if (d.location) facts.push([t("r.location"), `${d.location.latitude.toFixed(5)}, ${d.location.longitude.toFixed(5)}`]);
      if (facts.length) h += `<dl class="facts-grid">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
      h += `<p class="msg">${esc(lang === "ja" ? d.message_ja : d.message)}</p>`;
    }
    const why = [...(d.warnings || [])];
    if (why.length) h += `<p class="sec-label">${esc(t("r.why"))}</p><ul class="why">${why.map((w) => noteItem(w, /did you mean|not registered|no longer exists|ambiguous|also a town/.test(w) ? "amber" : "")).join("")}</ul>`;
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
    if (CANT_PLACE.has(st) && /^\d{7}$/.test(postalDigits(d.input))) acts.push(`<button class="small-btn jade" type="button" data-postal="${esc(postalDigits(d.input))}">${esc(t("r.lookpostal"))} →</button>`);
    if (acts.length) h += `<div class="res-actions">${acts.join("")}</div>`;
    h += jsonBlock(d);
    return { html: h, state: stateForRecord(d, "console") };
  },

  resolve(d, opts) {
    const cands = d.candidates || [];
    const top = cands[0];
    const thr = d.threshold ?? 0.88;
    let h = head(d.answered ? "ok" : "warn", t(d.answered ? "r.ans" : "r.notanswered"), "", opts);
    if (d.answered) h += `<p class="verdict" lang="ja">${esc(d.name)}<small>${esc(t("r.sure", { p: pct(d.probability, 1), t: pct(thr) }))}</small></p>`;
    else if (top) h += `<p class="verdict">${esc(t("r.notanswered"))}<small>${esc(t("r.best", { name: top.name, p: pct(top.probability, 1), t: pct(thr) }))}</small></p>`;
    else h += `<p class="verdict">${esc(t("r.notanswered"))}<small>${esc(t("r.nocands"))}</small></p>`;
    const shown = cands.slice(0, 8);
    if (shown.length) {
      h += `<ul class="bars">`;
      h += shown.map((c, i) => `<li class="${i === 0 ? (d.answered ? "yes top" : "top") : ""}" style="--i:${i}"><span class="bar-track"><span class="bar-fill" style="width:${Math.max(0.4, c.probability * 100).toFixed(2)}%"></span></span><span class="bar-name" lang="ja">${esc(c.name)}</span><span class="bar-p">${pct(c.probability, 1)}</span></li>`).join("");
      h += `</ul>`;
      h += `<p class="msg" style="font-size:13px">${esc(t("r.bar", { t: pct(thr) }))} · ${esc(t("r.none", { p: pct(d.none_probability || 0, 1) }))}</p>`;
    }
    h += jsonBlock(d);
    if (!top) return { html: h, state: { hi: [], caption: t("now.none") } };
    const pmax = top.probability || 1;
    const hi = cands.slice(0, 40).map((c, i) => ({ code: c.lg_code, color: d.answered && i === 0 ? "jade" : "amber", w: Math.sqrt(c.probability / pmax) }));
    if (d.answered && muni(top.lg_code)) hi.push({ pref: muni(top.lg_code).pref });
    const ms = cands.slice(0, 12).map((c) => muni(c.lg_code)).filter((m) => m && m.lat != null);
    const labels = cands.slice(0, 4).map((c) => ({ c, m: muni(c.lg_code) })).filter((x) => x.m && x.m.lat != null)
      .map(({ c, m }, i) => ({ lat: m.lat, lon: m.lon, cls: `${d.answered && i === 0 ? "" : "amber"} ${i ? "small" : ""}`, html: `<span lang="ja">${esc(c.name)}</span><small>${esc(t("co.likely", { p: pct(c.probability, 1) }))}</small>` }));
    const focus = d.answered && ms[0] ? { lat: ms[0].lat, lon: ms[0].lon } : null;
    return { html: h, state: { hi, focus, fit: d.answered && ms[0] ? boxAround(ms[0].lat, ms[0].lon, 0.5) : boxOf(ms, 0.5), callouts: labels,
      caption: d.answered ? t("now.resolve.yes", { place: muniLabel(top.lg_code) }) : t("now.resolve") } };
  },

  compare(d, opts) {
    const v = d.verdict, cls = v === "same" ? "ok" : v === "different" ? "bad" : "warn";
    const label = tl(`r.${v}`, v);
    let h = head(cls, label, "", opts);
    h += `<p class="big-verdict ${cls}">${esc(label)}</p>`;
    let msg = "";
    if (v === "same" && d.level && d.level !== "none") msg = t("r.agree", { level: levelName(d.level) });
    else if (v === "possibly_same" && d.level && d.level !== "none") msg = t("r.agree.partial", { level: levelName(d.level) });
    else if ((v === "different" || v === "same_building") && d.conflict) msg = t("r.conflict", { level: levelName(d.conflict) });
    if (msg) h += `<p class="msg">${esc(msg)}</p>`;
    h += `<div class="pair"><span class="ab">A</span><div lang="ja">${esc(clip(d.canonical_a || d.a))}</div><span class="ab">B</span><div lang="ja">${esc(clip(d.canonical_b || d.b))}</div></div>`;
    if (d.notes?.length) h += `<ul class="why">${d.notes.map((n) => noteItem(n)).join("")}</ul>`;
    h += jsonBlock(d);
    const ca = (d.key_a || "").split("|")[0], cb = (d.key_b || "").split("|")[0];
    const codes = [...new Set([ca, cb])].filter(Boolean);
    const ms = codes.map(muni).filter((m) => m && m.lat != null);
    if (!ms.length) return { html: h, state: { hi: [], caption: t("now.none") } };
    const tag = (m) => (ms.length > 1 ? t(m.code === ca ? "co.a" : "co.b") : ca === cb ? t("co.ab") : t("co.a"));
    return { html: h, state: { hi: codes.map((code) => ({ code, color: v === "different" && code !== ca ? "cinnabar" : "jade" })), fit: boxOf(ms, 0.3, 0.3), focus: { lat: ms[0].lat, lon: ms[0].lon },
      callouts: ms.map((m) => ({ lat: m.lat, lon: m.lon, html: `<span lang="ja">${esc(m.pref + m.name)}</span><small>${esc(tag(m))}</small>` })), caption: t("now.compare") } };
  },

  extract(d, opts) {
    const found = d.addresses || [];
    const text = lastRun?.tool === "extract" ? lastRun.params.text : "";
    let h = head(found.length ? "ok" : "warn", found.length === 1 ? t("r.found1") : found.length ? t("r.found", { n: found.length }) : t("r.found0"), "", opts);
    let marked = "", pos = 0;
    const chars = [...text];
    for (const a of [...found].sort((x, y) => x.start - y.start)) {
      marked += esc(chars.slice(pos, a.start).join("")) + `<mark>${esc(chars.slice(a.start, a.end).join(""))}</mark>`;
      pos = a.end;
    }
    marked += esc(chars.slice(pos).join(""));
    if (text) h += `<div class="marked" lang="ja">${marked}</div>`;
    if (found.length) h += `<ol class="found">${found.map((a) => `<li lang="ja">${esc(a.canonical)}<small>${esc(tl(`status.${a.status}`, a.status))}${a.postal_code ? " · 〒" + esc(a.postal_code) : ""}</small></li>`).join("")}</ol>`;
    h += jsonBlock(d);
    const located = found.filter((a) => a.latitude != null);
    if (!located.length) return { html: h, state: { hi: found.map((a) => ({ code: a.lg_code, color: "jade" })).filter((x) => x.code), caption: found.length ? t("now.extract") : t("now.none") } };
    const pts = located.map((a) => ({ lat: a.latitude, lon: a.longitude }));
    return { html: h, state: { hi: found.map((a) => ({ code: a.lg_code, color: "jade" })).filter((x) => x.code), fit: boxOf(pts, 0.4, 0.4), focus: pts[0],
      callouts: located.map((a) => ({ lat: a.latitude, lon: a.longitude, html: `<span lang="ja">${esc(a.canonical)}</span><small>${esc(t("co.text", { n: found.indexOf(a) + 1 }))}</small>` })), caption: t("now.extract") } };
  },

  postal(d, opts) {
    const list = d.addresses || [];
    let h = head("ok", `〒${d.postal_code}`, list.length === 1 ? t("r.postal1") : t("r.postaln", { n: list.length }), opts);
    h += `<ol class="found">${list.map((a) => `<li><span lang="ja">${esc(a.address)}</span><small>${esc(a.romaji || "")}</small></li>`).join("")}</ol>`;
    h += jsonBlock(d);
    const m = muni(list[0]?.lg_code);
    return { html: h, state: m && m.lat != null ? { hi: [...new Set(list.map((a) => a.lg_code))].map((code) => ({ code, color: "jade" })), fit: boxAround(m.lat, m.lon, 0.45), focus: { lat: m.lat, lon: m.lon },
      callouts: [{ lat: m.lat, lon: m.lon, html: `<span lang="ja">${esc(list[0].address)}</span><small>${esc(t("co.postal", { code: d.postal_code }))}</small>` }], caption: t("now.postal", { code: d.postal_code }) } : { hi: [], caption: t("now.none") } };
  },

  history(d, opts) {
    let h = "", state = { hi: [], caption: t("now.none") };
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
      if (ms.length) state = { hi: (d.current || []).map((c) => ({ code: c.code, color: "jade" })), fit: boxOf(ms, 0.25, 0.25), caption: t("now.history"),
        callouts: ms.map((m) => ({ lat: m.lat, lon: m.lon, html: `<span lang="ja">${esc(m.pref + m.name)}</span><small>${esc(t("co.today"))}</small>` })) };
    } else {
      const f = d.former, today = d.today || {};
      const readable = today.status === "ACCEPTED" || today.status === "AMBIGUOUS";
      const gone = !f && (today.warnings || []).map((w) => w.match(/^(.+?) no longer exists; its area is now part of (.+?)\.?$/)).find(Boolean);
      if (!f && !readable) {
        h += head("bad", t("status.MALFORMED"), "", opts) + `<p class="canon dim" lang="ja">${esc(clip(d.query))}</p><p class="msg">${esc(t("r.hist.unreadable"))}</p>`;
      } else {
        h += f ? head("warn", f.name, f.abolished || "", opts) : gone ? head("warn", t("r.hist.gonehead"), "", opts) : head("ok", t("status.ACCEPTED"), "", opts);
        if (gone) {
          h += `<p class="canon" lang="ja">${esc(today.canonical || d.query)}</p><p class="msg">${esc(t("r.hist.gone", { old: gone[1], now: gone[2] }))}</p><p class="msg">${esc(t("r.hist.addmore"))}</p>`;
        } else if (f) {
          h += `<p class="msg">${esc(t("r.hist.addr2000"))}</p><ol class="timeline"><li class="gone"><div class="when">2000-10-01</div><div class="what" lang="ja">${esc(f.county || "")}${esc(f.name)} <span class="mono" style="font-size:13px;color:var(--fg-3)">${esc(f.code)}</span></div><div class="why2">${esc(t("r.hist.abolished", { date: f.abolished }))}</div></li>`;
          h += `<li class="now"><div class="when">${esc(t("r.hist.now2"))}</div><div class="what" lang="ja">${esc(today.canonical || "")}</div>${d.successors.map((s) => `<div class="why2" lang="ja">${esc(s.name || "")} ${esc(s.code)}</div>`).join("")}</li></ol>`;
        } else h += `<p class="canon" lang="ja">${esc(today.canonical || d.query)}</p><p class="msg">${esc(t("r.hist.unchanged"))}</p>`;
        const tm = muni(today.lg_code);
        const loc = today.location || (tm && tm.lat != null ? { latitude: tm.lat, longitude: tm.lon } : null);
        const was = f ? f.name : gone ? gone[1] : "";
        if (loc) state = { hi: today.lg_code ? [{ code: today.lg_code, color: "jade" }] : [], focus: { lat: loc.latitude, lon: loc.longitude }, fit: boxAround(loc.latitude, loc.longitude, 0.45), caption: t("now.history"),
          callouts: [{ lat: loc.latitude, lon: loc.longitude, html: `<span lang="ja">${esc(was ? was + " → " : "")}${esc(tm?.name || "")}</span><small>${esc(t("co.today"))}</small>` }] };
      }
    }
    h += jsonBlock(d);
    return { html: h, state };
  },

  audit(d, opts) {
    const v = d.verdict, cls = v.startsWith("consistent") ? "ok" : v === "code_retired" || v === "undetermined" ? "warn" : "bad";
    const label = tl(`aud.${v}`, v);
    let h = head(cls, label, "", opts);
    h += `<p class="big-verdict ${cls}">${esc(label)}</p>`;
    const names = d.names || {};
    h += `<div class="pair"><span class="ab">#</span><div><span class="mono">${esc(d.claimed_code)}</span><small lang="ja">${esc(t("aud.claimed"))}: ${esc(names[d.claimed_code] || (d.former_name ? t("aud.retiredname", { name: d.former_name }) : "—"))}</small></div>`;
    if (d.resolved_code) h += `<span class="ab">⌂</span><div><span class="mono">${esc(d.resolved_code)}</span><small lang="ja">${esc(t("aud.address"))}: ${esc(names[d.resolved_code] || "")}</small></div>`;
    h += `</div>`;
    const notes = [d.detail, ...(d.notes || [])].filter(Boolean);
    if (notes.length) h += `<ul class="why">${notes.map((n) => noteItem(n)).join("")}</ul>`;
    h += jsonBlock(d);
    const hi = [];
    if (d.resolved_code) hi.push({ code: d.resolved_code, color: "jade" });
    if (v === "conflict" && d.claimed_code) hi.push({ code: d.claimed_code, color: "cinnabar" });
    const ms = hi.map((x) => ({ x, m: muni(x.code) })).filter((y) => y.m && y.m.lat != null);
    if (!ms.length) return { html: h, state: { hi: [], caption: t("now.none") } };
    return { html: h, state: { hi, fit: boxOf(ms.map((y) => y.m), 0.2, 0.3), alarm: v === "conflict", caption: v === "conflict" ? t("now.audit") : t("now.audit.ok"),
      callouts: ms.map(({ x, m }) => ({ lat: m.lat, lon: m.lon, cls: x.color === "cinnabar" ? "cinnabar" : "", html: `<span lang="ja">${esc(m.pref + m.name)}</span><small>${esc(x.color === "cinnabar" ? t("co.code") : t("co.addr"))}</small>` })) } };
  },
};

resultEl.addEventListener("click", (e) => {
  if (e.target.closest("[data-fix]")) {
    const f = form("normalize");
    f.elements.fix.checked = true;
    const params = TOOLS.normalize.read(f);
    runTool("normalize", params, exampleFor("normalize", params));
  }
  const pc = e.target.closest("[data-postal]");
  if (pc) {
    selectTool("postal");
    form("postal").elements.code.value = pc.dataset.postal;
    const params = TOOLS.postal.read(form("postal"));
    const key = exampleFor("postal", params);
    markChip(key);
    runTool("postal", params, key);
  }
  const prob = e.target.closest("[data-prob]");
  if (prob) {
    selectTool("resolve");
    form("resolve").elements.q.value = prob.dataset.prob;
    const params = TOOLS.resolve.read(form("resolve"));
    const key = exampleFor("resolve", params);
    markChip(key);
    runTool("resolve", params, key);
  }
  if (e.target.closest("[data-retry]")) { rerunOnReady = true; renderWait(); engine.retry(); }
  if (e.target.closest("[data-seemap]")) {
    const top = (narrow() ? WIN.card : WIN.wide).getBoundingClientRect().top + scrollY - $("#bar").getBoundingClientRect().bottom - (narrow() ? 12 : 6);
    scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
  }
});

// ------------------------------------------------------------------------------------------------ autocomplete
const qInput = $("#q-normalize"), sugList = $("#suggestList");
let sugTimer = 0, sugItems = [], sugSel = -1, sugGen = 0;
function hideSuggest() { sugList.hidden = true; qInput.setAttribute("aria-expanded", "false"); qInput.removeAttribute("aria-activedescendant"); sugSel = -1; }
qInput.addEventListener("input", () => {
  clearTimeout(sugTimer);
  const gen = ++sugGen;
  const q = qInput.value.trim();
  if (q.length < 2 || engine.state !== "ready") return hideSuggest();
  sugTimer = setTimeout(async () => {
    try {
      const out = await engine.call("/v1/suggest", { q, limit: 8 }, "suggest");
      if (gen !== sugGen || qInput.value.trim() !== q || !out.ok) return;    // typed on, submitted or left meanwhile
      sugItems = out.data.suggestions || [];
      if (!sugItems.length || document.activeElement !== qInput) return hideSuggest();
      sugList.innerHTML = sugItems.map((s, i) => `<li role="option" id="sug-${i}" aria-selected="false" data-i="${i}" lang="ja">${esc(s.text)}<small>${esc(s.postal_code ? "〒" + s.postal_code : "")}</small></li>`).join("");
      sugList.hidden = false; qInput.setAttribute("aria-expanded", "true"); sugSel = -1;
    } catch { /* superseded */ }
  }, 140);
});
qInput.addEventListener("keydown", (e) => {
  if (sugList.hidden) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    sugSel = (sugSel + (e.key === "ArrowDown" ? 1 : sugItems.length - 1 + (sugSel < 0 ? 1 : 0))) % sugItems.length;
    $$("li", sugList).forEach((li, i) => li.setAttribute("aria-selected", String(i === sugSel)));
    qInput.setAttribute("aria-activedescendant", `sug-${sugSel}`);
  } else if (e.key === "Enter" && sugSel >= 0) {
    e.preventDefault(); qInput.value = sugItems[sugSel].text; sugGen++; hideSuggest();
  } else if (e.key === "Escape") { sugGen++; hideSuggest(); }
});
sugList.addEventListener("mousedown", (e) => {
  const li = e.target.closest("li");
  if (!li) return;
  e.preventDefault();
  qInput.value = sugItems[+li.dataset.i].text; sugGen++; hideSuggest(); qInput.focus();
});
qInput.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== qInput) { sugGen++; hideSuggest(); } }, 120));
// On a phone the keyboard takes the lower half of the screen: the field rises to just under the bar, so its
// suggestions open into the room left above the keyboard instead of behind it.
qInput.addEventListener("focus", () => {
  if (!narrow()) return;
  setTimeout(() => {
    const top = qInput.closest(".field-row").getBoundingClientRect().top, want = $("#bar").getBoundingClientRect().bottom + 12;
    if (top > want + 6) scrollBy({ top: top - want, behavior: reduced ? "auto" : "smooth" });
  }, 260);
});

// ------------------------------------------------------------------------------------------------ map hover read-out
const hudPin = $("#hudPin"), hudLabel = $("#hudLabel"), hudStem = $("#hudStem");
let hudPick = null, hudSeq = 0, lookT = 0, lastTap = null, pointer = null, hovering = false, hudXY = null;
const overMap = (target) => target === document.body || target === document.documentElement || target === canvas || target.matches?.("main, section[data-scene], footer, .hero-window, .map-window, .map-card, .console-grid, .how-grid");

function hideHud() {
  if (!hudPick) return;
  hudPick = null; hudXY = null; clearTimeout(lookT);
  hudPin.classList.remove("on"); hudStem.classList.remove("on");
  field?.select(-1);
  field?.hoverMuni(-1);
  clearTimeout(unpauseTimer);
  unpauseTimer = setTimeout(() => { tickPaused = false; }, 1500);
}
function showHud(p) {
  hudPick = p;
  const m = p.muni;
  if (sceneName === "hero") { tickPaused = true; clearTimeout(unpauseTimer); }
  const mname = m ? (lang === "en" && m.romaji ? `${m.romaji}, ${m.prefRomaji}` : `${m.pref}${m.name}`) : "";
  if (p.address) {
    $("#hudName").textContent = p.address;
    $("#hudSub").innerHTML = [lang === "en" ? esc(mname) : "", p.postal ? `<span class="nw">${esc(t("hud.postal", { code: p.postal }))}</span>` : ""].filter(Boolean).join(" · ");
  } else {
    const town = field?.townName(p.i), townEn = field?.townName(p.i, true);
    $("#hudName").textContent = m ? `${m.pref}${m.name}${town || ""}` : "";
    $("#hudSub").textContent = lang === "en" && m?.romaji ? [townEn, `${m.romaji}, ${m.prefRomaji}`].filter(Boolean).join(", ") : "";
    if (!town && field) field.loadNames(field.prefOf(p.i)).then(() => { if (hudPick === p && !p.address) showHud(p); });
  }
  const of = m ? t("hud.of", { n: num(m.count), m: lang === "en" && m.romaji ? m.romaji : m.name }) : "";
  $("#hudGeo").textContent = m ? (narrow() ? of : `${p.lat.toFixed(4)}°N ${p.lon.toFixed(4)}°E · ${of}`) : "";
  $("#hudName").lang = "ja";
  $("#hudAct").textContent = engine.state === "ready" ? t(touch ? "hud.tap" : "hud.click") : engine.state === "error" ? t("hud.down") : t("hud.loading");
  hudPin.classList.add("on"); hudStem.classList.add("on");
  field?.select(p.i);
  field?.hoverMuni(m ? m.i : -1);
  updateHud();
  // the town is named once the pointer settles on it, not for every light it passes over
  clearTimeout(lookT);
  if (engine.state === "ready" && !p.address) lookT = setTimeout(() => lookUpHud(p), 140);
}
async function lookUpHud(p) {
  const seq = ++hudSeq;
  try {
    const out = await engine.call("/v1/reverse", { lat: p.lat, lon: p.lon, limit: 1 }, "hud");
    if (seq !== hudSeq || !out.ok) return;
    const r = out.data.results?.[0];
    if (!r) return;
    p.address = r.address; p.postal = r.postal_code;
    if (hudPick === p) showHud(p);
  } catch { /* superseded */ }
}
function updateHud(dt = 0.016) {
  if (!hudPick || !field) return;
  const rest = field.restScreen(hudPick.i), lit = field.litScreen(hudPick.i);
  if (!rest || !lit) return hideHud();
  // where the map sits above the tools (a phone, a narrow window) it scrolls away with the page, and its read-out
  // goes with it instead of staying behind over the words below
  const win = SCENES[sceneName]?.window;
  if (win && (touch || innerWidth <= 1020)) {
    const r = win.getBoundingClientRect();
    if (!windowVisible() || rest.y < Math.max(r.top, 56) || rest.y > Math.min(r.bottom, innerHeight)) return hideHud();
  }
  // the ring rides the light as the lens lifts it, gliding to the next light instead of jumping there; a stem of light
  // ties it to where the town lies on the map
  if (!hudXY) hudXY = { x: lit.x, y: lit.y };
  else { const k = 1 - Math.exp(-dt * 14); hudXY.x += (lit.x - hudXY.x) * k; hudXY.y += (lit.y - hudXY.y) * k; }
  hudPin.style.transform = `translate3d(${hudXY.x.toFixed(1)}px, ${hudXY.y.toFixed(1)}px, 0)`;
  const dx = hudXY.x - rest.x, dy = hudXY.y - rest.y, len = Math.hypot(dx, dy);
  hudStem.style.width = `${Math.max(0, len - 11).toFixed(1)}px`;
  hudStem.style.transform = `translate3d(${rest.x.toFixed(1)}px, ${rest.y.toFixed(1)}px, 0) rotate(${Math.atan2(dy, dx).toFixed(4)}rad)`;
  placeHudLabel(hudXY);
}
// The read-out sits beside its light, on the side where it fits and clears the answer's labels, the bar and the map key.
function placeHudLabel(s) {
  const w = hudLabel.offsetWidth, h = hudLabel.offsetHeight;
  const taken = [...calloutRoot.querySelectorAll(".tag, .callout-count")].map((el) => el.getBoundingClientRect()).filter((r) => r.width);
  const dockTop = dockShown() ? dockEl.getBoundingClientRect().top : innerHeight;
  // on a phone it keeps inside the window of map it reads; elsewhere inside the screen, above the key or the dock
  const vw = narrow() ? visibleWindow() : null;
  const left = vw ? vw.x0 + 10 : 8, right = vw ? vw.x1 - 10 : innerWidth - 8, ceil = vw ? Math.max(72, vw.y0 + 10) : 72;
  const floor = vw ? vw.y1 - 10 : keyEl.classList.contains("on") ? keyEl.getBoundingClientRect().top - 8 : dockTop - 8;
  let best = null;
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const x0 = sx > 0 ? s.x + 26 : s.x - 26 - w, y0 = sy > 0 ? s.y + 16 : s.y - 16 - h;   // clear of the lens's glow
    const out = x0 < left || x0 + w > right || y0 < ceil || y0 + h > floor;
    const clash = taken.some((r) => x0 < r.right + 6 && x0 + w > r.left - 6 && y0 < r.bottom + 6 && y0 + h > r.top - 6);
    const cost = (out ? 2 : 0) + (clash ? 1 : 0);
    if (!best || cost < best.cost) best = { sx, sy, cost };
    if (!cost) break;
  }
  hudLabel.classList.toggle("flip-x", best.sx < 0);
  hudLabel.classList.toggle("flip-y", best.sy < 0);
  // where neither side has room (a phone), it slides along until it is inside the screen, still below or above its
  // light, and up until it clears the map key (never up under the bar)
  const x0 = best.sx > 0 ? s.x + 26 : s.x - 26 - w, dx = Math.max(0, left + 4 - x0) + Math.min(0, right - 4 - (x0 + w));
  const y0 = best.sy > 0 ? s.y + 16 : s.y - 16 - h;
  let dy = y0 + h > floor ? floor - (y0 + h) : 0;
  if (y0 + dy < ceil) dy = ceil - y0;
  hudLabel.style.translate = dx || dy ? `${dx.toFixed(1)}px ${dy.toFixed(1)}px` : "";
}
// What lies under the pointer is read again every frame: the map breathes, the camera flies, the lights settle.
// A light is kept while it still lies close under the pointer, so the read-out does not flicker between neighbours.
function rePick() {
  if (!hovering || !pointer || touch || !field?.ready) return;
  if (!mapScene() || !mapSettled()) return hideHud();
  const p = field.pick(pointer.x, pointer.y);
  if (p && hudPick && p.i === hudPick.i) return;
  if (hudPick) {
    const r = field.restScreen(hudPick.i);
    if (r && Math.hypot(r.x - pointer.x, r.y - pointer.y) < 16) return;
  }
  if (p) showHud(p); else hideHud();
}
async function checkHudPoint(p) {
  if (p.address) return checkHudAddress(p);
  if (engine.state !== "ready") { engine.start(); return; }   // the read-out already says the engine is loading
  clearTimeout(lookT);
  $("#hudAct").textContent = t("hud.finding");
  try {
    const out = await engine.call("/v1/reverse", { lat: p.lat, lon: p.lon, limit: 1 });
    const r = out.ok && out.data.results?.[0];
    if (!r) return;
    p.address = r.address; p.postal = r.postal_code;
    checkHudAddress(p);
  } catch { /* the engine went away */ }
}
function checkHudAddress(p) {
  if (!p.address) return;
  selectTool("normalize");
  form("normalize").elements.q.value = p.address;
  form("normalize").elements.fix.checked = false;
  markChip(null);
  runTool("normalize", { q: p.address }, null, false, true);
  hideHud();
  if (sceneName !== "console") $("#try").scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
}

function trackPointer(target) {
  const on = !!target && overMap(target);
  field.setPointer(pointer.x, pointer.y, on);
  hovering = mapScene() && on;
  if (!hovering) hideHud();
}
addEventListener("pointermove", (e) => {
  if (!field || !field.ready || e.pointerType === "touch") return;
  pointer = { x: e.clientX, y: e.clientY };
  trackPointer(e.target);
}, { passive: true });
// scrolling moves the page under a resting pointer without any pointer event
addEventListener("scroll", () => {
  if (!pointer || touch || !field?.ready) return;
  trackPointer(document.elementFromPoint(pointer.x, pointer.y));
}, { passive: true });
document.documentElement.addEventListener("mouseleave", () => { field?.setPointer(0, 0, false); pointer = null; hovering = false; hideHud(); });
addEventListener("click", (e) => {
  if (!field || !field.ready || !mapScene() || !mapSettled() || !overMap(e.target)) return;
  // the lights drift and lift, so a click acts on the light the read-out shows when it lands near it
  const near = (q) => {
    if (!q) return false;
    const d = (s) => (s ? Math.hypot(s.x - e.clientX, s.y - e.clientY) : Infinity);
    return Math.min(d(field.restScreen(q.i)), d(field.litScreen(q.i))) < (touch ? 32 : 40);
  };
  if (hudPick && near(hudPick) && (!touch || lastTap === hudPick)) { checkHudPoint(hudPick); lastTap = null; return; }
  const p = field.pick(e.clientX, e.clientY);
  if (!p) return;
  showHud(p);
  if (!touch) { checkHudPoint(p); return; }
  lastTap = p;
  field.setPointer(e.clientX, e.clientY, true);
  setTimeout(() => field.setPointer(0, 0, false), 900);
});

// ------------------------------------------------------------------------------------------------ map key, locator and place names
const keyEl = $("#mapKey"), keyNow = $("#keyNow"), keyAll = $("#keyAll"), keyToggle = $("#keyToggle");
const saved = store.get("jaden.key");
let keyCollapsed = saved ? saved === "closed" : true;          // folded until asked for
let keySize = { w: 600, h: 120 };
if (window.ResizeObserver) new ResizeObserver(() => { keySize = { w: keyEl.offsetWidth, h: keyEl.offsetHeight }; }).observe(keyEl);

function setKeyCollapsed(v) {
  keyCollapsed = v;
  keyEl.classList.toggle("collapsed", v);
  keyToggle.textContent = t(v ? "key.show" : "key.hide");
  keyToggle.setAttribute("aria-expanded", String(!v));
}
keyToggle.addEventListener("click", () => { setKeyCollapsed(!keyCollapsed); store.set("jaden.key", keyCollapsed ? "closed" : "open"); });
keyAll.addEventListener("click", () => {
  if (consoleState) consoleState = { ...consoleState, fit: null };
  updateKeyNow();
});
function updateKeyNow() {
  const st = currentState();
  keyNow.textContent = st?.caption || (sceneName === "console" ? t("now.idle") : t("now.japan"));
  keyAll.hidden = !(sceneName === "console" && consoleState?.fit);
}
const KEY_GAP = 14;
const keyWanted = () => mapScene() && !narrow();             // a phone's card of map has no room for it
const keyInset = () => (keyWanted() ? keySize.h + KEY_GAP + 8 : 0);
let keyW = 0;
function updateKey() {
  const r = visibleWindow();
  const show = mapSettled() && keyWanted() && windowVisible() && r.x1 - r.x0 > 220;
  keyEl.classList.toggle("on", show);
  if (!show) return;
  const want = Math.round(Math.min(620, r.x1 - r.x0 - 2 * (narrow() ? 12 : KEY_GAP)));
  if (want !== keyW) { keyW = want; keyEl.style.width = `${want}px`; }
  const x = r.x0 + (r.x1 - r.x0 - keyW) / 2;
  // on a phone it stands clear of the dock (whose top is the screen's floor while it shows)
  const floor = dockShown() ? dockEl.getBoundingClientRect().top - 6 : innerHeight;
  const y = Math.max(r.y0 + 70, Math.min(r.y1, floor) - keySize.h - KEY_GAP);
  keyEl.style.transform = `translate3d(${x.toFixed(0)}px, ${y.toFixed(0)}px, 0)`;
}

// a task for a moment when the page is idle, or after timeout ms at most
const whenIdle = (f, timeout) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout }) : setTimeout(f, Math.min(timeout, 200)));
// a small map of all Japan, with the part the big map is showing outlined
const loc = { canvas: $("#locator"), img: null, at: 0 };
const LOC_BOX = { x0: (122.9 - 137.2) * Math.cos(36.6 * Math.PI / 180), x1: (146.2 - 137.2) * Math.cos(36.6 * Math.PI / 180), y0: 24.0 - 36.6, y1: 45.7 - 36.6 };
function buildLocator() {
  const size = 96, dpr = Math.min(2, devicePixelRatio || 1);
  const c = loc.canvas;
  c.width = size * dpr; c.height = size * dpr;
  const s = Math.min(c.width / (LOC_BOX.x1 - LOC_BOX.x0), c.height / (LOC_BOX.y1 - LOC_BOX.y0)) * 0.92;
  loc.s = s; loc.dpr = dpr;
  loc.ox = (c.width - s * (LOC_BOX.x1 - LOC_BOX.x0)) / 2; loc.oy = (c.height - s * (LOC_BOX.y1 - LOC_BOX.y0)) / 2;
  const off = document.createElement("canvas");
  off.width = c.width; off.height = c.height;
  const g = off.getContext("2d");
  g.fillStyle = "rgba(116, 240, 194, .5)";
  for (let i = 0; i < field.count; i += 3) {
    const [x, y] = locPx(field.geo[2 * i], field.geo[2 * i + 1]);
    g.fillRect(x, y, dpr * 0.75, dpr * 0.75);
  }
  loc.img = off;
}
const locPx = (x, y) => [loc.ox + (x - LOC_BOX.x0) * loc.s, loc.oy + (LOC_BOX.y1 - y) * loc.s];
function drawLocator(now) {
  if (!keyEl.classList.contains("on") || narrow() || now - loc.at < 120) return;
  // drawn the first time it is wanted, when the page has a moment (on a phone, where it is not shown, never)
  if (!loc.img) { if (!loc.asked && field?.ready) { loc.asked = true; whenIdle(buildLocator, 1500); } return; }
  loc.at = now;
  const g = loc.canvas.getContext("2d"), dpr = loc.dpr;
  g.clearRect(0, 0, loc.canvas.width, loc.canvas.height);
  g.drawImage(loc.img, 0, 0);
  const st = currentState();
  const colors = { jade: "#74f0c2", amber: "#ffb547", cinnabar: "#ff6450" };
  for (const h of (st?.hi || []).slice(0, 140)) {
    const m = muni(h.code);
    if (!m || m.lat == null) continue;
    const [x, y] = locPx(...geoToWorld(m.lat, m.lon));
    g.fillStyle = colors[h.color] || colors.jade;
    g.beginPath(); g.arc(x, y, 1.7 * dpr, 0, Math.PI * 2); g.fill();
  }
  // outline the part of Japan the big map shows; nothing when it shows (nearly) all of it
  const r = visibleWindow();
  const W = loc.canvas.width, H = loc.canvas.height;
  const pts = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]].map(([sx, sy]) => field.unproject(sx, sy));
  g.lineWidth = 1.2 * dpr; g.strokeStyle = "rgba(231, 244, 238, .95)"; g.fillStyle = "rgba(231, 244, 238, .12)";
  if (!pts.every(Boolean)) return;
  const px = pts.map((w) => locPx(w[0], w[1]));
  let area = 0;
  for (let i = 0; i < 4; i++) { const [x1, y1] = px[i], [x2, y2] = px[(i + 1) % 4]; area += x1 * y2 - x2 * y1; }
  if (Math.abs(area) / 2 > W * H * 0.3) return;
  const xs = px.map((q) => q[0]), ys = px.map((q) => q[1]);
  const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
  if (bw < 10 * dpr && bh < 10 * dpr) {                       // too small to see as a box: ring it
    const cx = xs.reduce((a, b) => a + b) / 4, cy = ys.reduce((a, b) => a + b) / 4;
    g.beginPath(); g.arc(cx, cy, 6 * dpr, 0, Math.PI * 2); g.stroke();
    return;
  }
  g.beginPath();
  px.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath(); g.fill(); g.stroke();
}

// The map names what it shows, like a map: across all of Japan its prefectures; over a region its cities, wards,
// towns and villages. Only as many as fit, never over each other or the read-outs.
const labelRoot = $("#mapLabels");
let prefLabels = [], labels = [], labelKey = "", labelAt = 0;
const labelPool = new Map();
function buildPrefLabels() {
  const by = new Map();
  for (const m of field.munis) {
    if (m.lat == null || !m.count) continue;
    const k = m.code.slice(0, 2);
    if (!by.has(k)) by.set(k, { code: k, ja: m.pref, en: m.prefRomaji, ms: [], count: 0 });
    const P = by.get(k);
    P.ms.push(m); P.count += m.count;
  }
  // each prefecture is named where most of its towns are (a weighted median, so far islands do not pull it out to sea)
  const wmed = (ms, key) => {
    const s = [...ms].sort((a, b) => a[key] - b[key]), half = ms.reduce((acc, m) => acc + m.count, 0) / 2;
    let acc = 0;
    for (const m of s) { acc += m.count; if (acc >= half) return m[key]; }
    return s[s.length - 1][key];
  };
  prefLabels = [...by.values()].map((P) => ({ code: P.code, ja: P.ja, en: P.en, count: P.count, lat: wmed(P.ms, "lat"), lon: wmed(P.ms, "lon") }))
    .sort((a, b) => b.count - a.count);
}
function refreshLabels(now) {
  if (now - labelAt < 300 || !field?.ready) return;
  labelAt = now;
  const on = mapSettled() && mapScene() && windowVisible() && !(sceneName === "hero" && narrow());
  let pick = [];
  if (on) {
    const r = visibleWindow(), cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    const scale = field.viewScale(cx, cy);
    const inView = (lat, lon, pad = 30) => { const p = field.project(lat, lon); return p && p.x > r.x0 + pad && p.x < r.x1 - pad && p.y > r.y0 + pad && p.y < r.y1 - pad; };
    const st = currentState(), lit = new Set((st?.hi || []).map((h) => h.code));
    if (scale == null) pick = [];
    else if (scale > 0.008) {
      // all of Japan: its prefectures
      if (!prefLabels.length) buildPrefLabels();
      pick = prefLabels.filter((P) => inView(P.lat, P.lon)).map((P) => ({ id: `p${P.code}`, kind: "pref", lat: P.lat, lon: P.lon, ja: P.ja, en: P.en }));
    } else {
      // a region: the cities, wards, towns and villages in view, the largest first
      const ms = field.munis.filter((m) => m.lat != null && m.count && !lit.has(m.code) && inView(m.lat, m.lon, 40)).sort((a, b) => b.count - a.count);
      pick = ms.slice(0, 14).map((m) => ({ id: `m${m.i}`, kind: "muni", lat: m.lat, lon: m.lon, ja: m.name, en: m.romaji }));
    }
  }
  const key = pick.map((x) => x.id).join(",") + lang + (field.namesLoaded || 0);
  if (key === labelKey) return;
  labelKey = key;
  const keep = new Set();                                   // names that stay keep their element, so they don't blink
  labels = pick.map((x) => {
    const id = `${x.id}:${lang}`;
    keep.add(id);
    let L = labelPool.get(id);
    if (!L) {
      const el = document.createElement("div");
      el.className = `mlabel ${x.kind}`;
      el.innerHTML = `<span lang="ja">${esc(x.ja)}</span>${lang === "en" && x.en ? `<small>${esc(x.en)}</small>` : ""}`;
      labelRoot.appendChild(el);
      L = { ...x, el, w: 0, h: 0 };
      labelPool.set(id, L);
    }
    return L;
  });
  for (const [id, L] of labelPool) if (!keep.has(id)) { L.el.remove(); labelPool.delete(id); }
}
function placeLabels() {
  labelRoot.classList.toggle("hush", !!hudPick);              // the names step back while the pointer reads a place
  if (!labels.length) return;
  const taken = [...calloutRects];
  if (hudPick) {
    const hr = hudLabel.getBoundingClientRect();
    taken.push({ x0: hr.left, x1: hr.right, y0: hr.top, y1: hr.bottom });
  }
  const kr = keyEl.classList.contains("on") ? keyEl.getBoundingClientRect() : null;
  if (kr) taken.push({ x0: kr.left, x1: kr.right, y0: kr.top, y1: kr.bottom });
  const r = visibleWindow();
  for (const L of labels) {
    const p = field.project(L.lat, L.lon);
    if (!L.w) { L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; }
    const rect = p && { x0: p.x - L.w / 2, x1: p.x + L.w / 2, y0: p.y - L.h / 2, y1: p.y + L.h / 2 };
    const ok = rect && rect.x0 > r.x0 && rect.x1 < r.x1 && rect.y0 > Math.max(r.y0, 64) && rect.y1 < r.y1 && !taken.some((q) => overlaps(rect, q, 6));
    L.el.classList.toggle("on", !!ok);
    if (!ok) continue;
    taken.push(rect);
    L.el.style.transform = `translate3d(${rect.x0.toFixed(1)}px, ${rect.y0.toFixed(1)}px, 0)`;
  }
}

// a click on the dark sends a ring of light out through the field, wherever the page is
addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse" && field?.ready && overMap(e.target)) field.touchAt(e.clientX, e.clientY);
}, { passive: true });

// ------------------------------------------------------------------------------------------------ phone dock
// On a phone the sections live in a dock at the bottom: where you are, how far down the page, and a tap to jump.
const dockEl = document.getElementById("dock"), dockNow = document.getElementById("dockNow"), dockMenu = document.getElementById("dockMenu");
// the dock is in view (a phone or a tablet, scrolled into the page, nothing being typed)
const dockMQ = matchMedia("(max-width: 1180px)");
const phoneMQ = matchMedia("(max-width: 720px)");                 // on a phone the menu stands in for the dock
const dockShown = () => !!dockEl && dockMQ.matches && !phoneMQ.matches && dockEl.classList.contains("show") && !dockEl.classList.contains("typing");
function refreshDock() {
  if (!dockEl) return;
  const items = [...document.querySelectorAll(".nav a")];
  const i = items.findIndex((a) => a.dataset.nav === activeSection);
  document.getElementById("dockNum").textContent = i >= 0 ? String(i + 1).padStart(2, "0") : "00";
  document.getElementById("dockName").textContent = i >= 0 ? items[i].textContent : "JADEN";
  dockMenu.innerHTML = items.map((a, k) => `<a href="${a.getAttribute("href")}"${a.dataset.nav === activeSection ? ' class="on"' : ""}><b>${String(k + 1).padStart(2, "0")}</b>${esc(a.textContent)}</a>`).join("")
    + `<a href="#top" class="top">↑ ${esc(t("foot.top"))}</a>`;
}
if (dockEl) {
  const setOpen = (on) => { dockMenu.hidden = !on; dockNow.setAttribute("aria-expanded", String(on)); dockEl.classList.toggle("open", on); };
  dockNow.addEventListener("click", () => setOpen(dockMenu.hidden));
  dockMenu.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
  document.addEventListener("click", (e) => { if (!dockEl.contains(e.target)) setOpen(false); });
  const fill = document.getElementById("dockFill");
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    fill.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max).toFixed(4) : 0})`;
    dockEl.classList.toggle("show", scrollY > innerHeight * 0.6);
  };
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  // while something is being typed the dock steps aside: it would sit over the suggestions and the keyboard's edge
  const typingIn = (e) => e.target.matches?.("input:not([type=checkbox]), textarea, select");
  document.addEventListener("focusin", (e) => { if (typingIn(e)) { dockEl.classList.add("typing"); setOpen(false); } });
  document.addEventListener("focusout", (e) => { if (typingIn(e)) dockEl.classList.remove("typing"); });
}
// On a phone or a tablet the map stands before the tools: a jump to Try (the dock, "Try it live") lands on the tools,
// with the map a short scroll above, not on the map with the field still under the dock.
document.addEventListener("click", (e) => {
  const a = e.target.closest?.('a[href="#try"]');
  if (!a || a.classList.contains("sr") || innerWidth > 1020 || e.defaultPrevented) return;
  e.preventDefault();
  const top = $(".console-main").getBoundingClientRect().top + scrollY - $("#bar").getBoundingClientRect().bottom - 14;
  scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
});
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
    `<div class="raw" lang="ja"><small class="cap">${esc(t("how.raw"))}</small>${raw}</div><div class="arrow-down">↓</div><div class="clean" lang="ja"><small class="cap">${esc(t("how.cleaned"))}</small>東京都港区芝公園4-2-8</div><p class="msg" style="font-size:13px">〒105-0011 → ${esc(t("r.postal"))}</p>`,
    `<div class="seg" lang="ja">${segs.map(([k, v, col]) => `<span style="--c:${col}">${esc(v)}<small>${esc(t(`part.${k}`))}</small></span>`).join("")}</div><p class="msg" style="margin-top:22px" lang="ja">京都市中京区<b>寺町通御池上る</b>上本能寺前町 · 札幌市中央区<b>北1条西2丁目</b></p>`,
    `<ul class="checks" lang="ja"><li><span class="tick">✓</span><span class="what">港区</span><span class="src">131032 · ${esc(t("how.src.mic", { d: "2" }))}</span></li><li><span class="tick">✓</span><span class="what">芝公園</span><span class="src">${esc(t("how.src.town"))}</span></li><li><span class="tick">✓</span><span class="what">4丁目</span><span class="src">${esc(t("how.src.chome"))}</span></li><li><span class="tick">✓</span><span class="what">〒105-0011</span><span class="src">${esc(t("how.src.postal"))}</span></li></ul>`,
    `<div class="decide"><div class="case"><div><b lang="ja">港区芝公園4-2-8</b><small>${esc(t("how.d.ok"))}</small></div><span class="pill ok">${esc(t("status.ACCEPTED"))}</span></div><div class="case"><div><b lang="ja">錦町1-2</b><small>${esc(t("how.d.amb"))}</small></div><span class="pill warn">${esc(t("status.AMBIGUOUS"))} · ${amb.candidates.length}</span></div><div class="case"><div><b lang="ja">東京タワー</b><small>${esc(t("how.d.bad"))}</small></div><span class="pill bad">${esc(t("status.UNSUPPORTED"))}</span></div></div>`,
    `<p class="canon" lang="ja" style="margin:0">錦町1-2</p><small class="cap" style="margin-top:6px">${esc(t("how.w.bar", { t: pct(thr) }))}</small><ul class="bars">${nishiki.candidates.slice(0, 5).map((cd, i) => `<li class="${i ? "" : "top"}" style="--i:${i}"><span class="bar-track"><span class="bar-fill" style="width:${(cd.probability * 100).toFixed(2)}%"></span></span><span class="bar-name" lang="ja">${esc(cd.name)}</span><span class="bar-p">${pct(cd.probability, 1)}</span></li>`).join("")}</ul><p class="msg">${esc(t("r.notanswered"))}${lang === "ja" ? "。" : ". "}${esc(t("r.best", { name: nishiki.candidates[0].name, p: pct(nishiki.candidates[0].probability, 1), t: pct(thr) }))}</p>`,
  ];
  body.innerHTML = views.map((v, i) => `<div class="stage-view ${i + 1 === stageStep ? "on" : ""}" data-view="${i + 1}">${v}</div>`).join("");
  // on phones and tablets each step carries its own picture in the flow of the text, instead of one card pinned over it
  $$(".how-step").forEach((s, i) => {
    let v = s.querySelector(".step-visual");
    if (!v) { v = document.createElement("div"); v.className = "step-visual"; v.setAttribute("aria-hidden", "true"); s.appendChild(v); }
    v.innerHTML = views[i] || "";
  });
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
  for (const s of $$(".how-step")) {
    const on = +s.dataset.step === n;
    if (on && !s.classList.contains("on")) for (const b of $$(".bar-fill", s)) { b.style.animation = "none"; void b.offsetWidth; b.style.animation = ""; }
    s.classList.toggle("on", on);
  }
}

// ------------------------------------------------------------------------------------------------ evidence chart
function renderChart() {
  const el = $("#chart");
  if (!el) return;
  // a phone draws it at its own size, its words at the size they are read, the longer names on two lines
  const nar = narrow();
  const W = nar ? 340 : 560, H = nar ? 340 : 380, L = nar ? 50 : 56, R = 18, T = nar ? 16 : 20, B = nar ? 48 : 52;
  const x = (v) => L + ((v - 40) / 60) * (W - L - R);
  const lg = (v) => Math.log10(v);
  const y = (v) => T + (1 - (lg(v) - lg(0.1)) / (lg(30) - lg(0.1))) * (H - T - B);
  const jade = [[60.7, 1.02], [76.1, 7.93], [97.3, 22.13]];
  const path = jade.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join("");
  const len = jade.reduce((s, p, i) => (i ? s + Math.hypot(x(p[0]) - x(jade[i - 1][0]), y(p[1]) - y(jade[i - 1][1])) : 0), 0);
  const glen = Math.hypot(x(97.3) - x(76.1), y(21.13) - y(4.1));
  const ticksY = [0.1, 0.3, 1, 3, 10, 30], ticksX = nar ? [40, 60, 80, 100] : [40, 50, 60, 70, 80, 90, 100];
  // a name in two lines: an English one at the space nearest its middle, the figure after it; a Japanese one with the
  // figure after the name and the bracket's words, unbracketed, beneath
  const two = (s) => {
    const j = /^(.+?)（(.+)）$/.exec(s);
    if (j) return { lines: [j[1], j[2]], at: 0 };
    const sp = [...s.matchAll(/ /g)].map((m) => m.index), mid = s.length / 2;
    if (!sp.length) return { lines: [s], at: 0 };
    const at = sp.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));
    return { lines: [s.slice(0, at), s.slice(at + 1)], at: 1 };
  };
  const lbl = (cls, i, lx, ly, anchor, text, val) => {
    const { lines, at } = nar && cls.includes("dim") ? two(text) : { lines: [text], at: 0 };
    const tsp = lines.map((ln, k) => `<tspan x="${lx.toFixed(1)}" dy="${k ? "1.25em" : 0}">${esc(ln)}${k === at ? ` · ${val}` : ""}</tspan>`).join("");
    return `<text class="${cls} pop" style="--i:${i}" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}"${anchor ? ` text-anchor="${anchor}"` : ""}>${tsp}</text>`;
  };
  const svg = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <rect class="zone" x="${L}" y="${y(1)}" width="${W - L - R}" height="${H - B - y(1)}"/>
    <text class="zone-t" x="${L + 8}" y="${H - B - 8}">${esc(t("ev.zone"))}</text>
    <g class="grid">${ticksY.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`).join("")}${ticksX.map((v) => `<line y1="${T}" y2="${H - B}" x1="${x(v)}" x2="${x(v)}"/>`).join("")}</g>
    <g class="axis">${ticksY.map((v) => `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`).join("")}${ticksX.map((v) => `<text x="${x(v)}" y="${H - B + 18}" text-anchor="middle">${v}%</text>`).join("")}</g>
    <text class="axis-title" x="${(L + W - R) / 2}" y="${H - 8}" text-anchor="middle">${esc(t("ev.x"))}</text>
    <text class="axis-title" transform="translate(${nar ? 12 : 14} ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">${esc(t("ev.y"))}</text>
    <path class="gline draw" style="--len:${glen.toFixed(0)}" d="M${x(76.1)},${y(4.1)}L${x(97.3)},${y(21.13)}"/>
    <path class="jline draw" style="--len:${len.toFixed(0)}" d="${path}"/>
    <circle class="pt-g solid pop" style="--i:4" cx="${x(97.3)}" cy="${y(21.13)}" r="5"/>
    <circle class="pt-g pop" style="--i:3" cx="${x(76.1)}" cy="${y(4.1)}" r="5"/>
    <circle class="pt-j pop" style="--i:0" cx="${x(52.6)}" cy="${y(0.34)}" r="6"/>
    <circle class="pt-j pop" style="--i:1" cx="${x(60.7)}" cy="${y(1.02)}" r="6"/>
    <circle class="pt-j pop" style="--i:2" cx="${x(76.1)}" cy="${y(7.93)}" r="4" fill-opacity=".6"/>
    ${lbl("lbl", 0, x(52.6) + 12, y(0.34) + 4, "", t("ev.p.rules"), "0.34%")}
    ${lbl("lbl", 1, x(60.7) + 12, y(1.02) + 4, "", t("ev.p.cal"), "1.0%")}
    ${lbl("lbl dim", 2, x(76.1) - 10, y(7.93) - (nar ? 20 : 6), "end", t("ev.p.cal2"), "7.9%")}
    ${lbl("lbl dim", 3, x(76.1) + 10, y(4.1) + 18, "", t("ev.p.jgc2"), "4.1%")}
    ${lbl("lbl dim", 4, x(97.3) - 10, y(21.13) - (nar ? 4 : 12), "end", t("ev.p.jgc"), "21%")}
  </svg>`;
  const wasIn = el.classList.contains("in");
  el.innerHTML = svg;
  el.classList.toggle("nar", nar);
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

// ------------------------------------------------------------------------------------------------ the scenes' jobs
// Each scene behind the words shows something real. The river carries real messy addresses, cleaned as they cross;
// the city places addresses the way Kyoto writes them, by street and direction; the skyline names its cities.
const sceneRoot = $("#sceneLabels");
function tagSet(cls, lng) {
  const box = document.createElement("div");
  box.className = `tags ${cls}`;
  if (lng) box.lang = lng;
  sceneRoot?.appendChild(box);
  const els = [];
  return {
    get(i) { let el = els[i]; if (!el) { el = document.createElement("div"); el.className = "stag"; box.appendChild(el); els[i] = el; } return el; },
    hide(from = 0) { for (let i = from; i < els.length; i++) els[i].classList.remove("on"); },
  };
}
const place = (el, p, dx = 0, dy = 0) => { el.style.transform = `translate3d(${(p.x + dx).toFixed(1)}px, ${(p.y + dy).toFixed(1)}px, 0)`; };
const settled = (form) => field?.ready && field.form.to === form && field.form.prog >= 1;

// The river: real addresses from JADEN's examples ride the middle of the stream, as typed, and come out clean.
const WAVE_EX = ["fullwidth", "kana", "kanji", "typofix", "merged", "fuchu", "sapporo", "kyoto"];
const waveTags = tagSet("wave", "ja");                       // addresses as written, all Japanese
const riders = [0, 1, 2].map((k) => ({ s0: k / 3, ex: k, prev: 1, clean: false, seq: 0 }));
function updateWave() {
  if (sceneName !== "stream" || !settled(FORM.STREAM) || !examples.items["normalize:fullwidth"]) return waveTags.hide();
  const t = field.clock * field.motion, W = innerWidth, H = innerHeight, phone = narrow(), vw = phone ? visibleWindow() : null;
  riders.forEach((R, k) => {
    const el = waveTags.get(k);
    if (phone && k > 1) return el.classList.remove("on");
    const s = ((phone ? k / 2 : R.s0) + field.clock * 0.028) % 1;  // a phone's two ride half a stream apart
    if (s < R.prev) { R.ex = (R.ex + 3) % WAVE_EX.length; R.clean = false; R.seq++; el.textContent = ""; }
    R.prev = s;
    const d = ex(`normalize:${WAVE_EX[R.ex]}`)?.data;
    const p = d && field.toScreen((s - 0.5) * 46, Math.sin(s * 7 + t * 0.22) * 2.4, Math.cos(s * 5 + t * 0.18) * 1.7);
    // on a wide screen it rides only beside the words; on a phone across the cover's window, coming in and going out
    // through the screen's edges (style.css fades them), never above or below the window
    let show = p && (phone ? p.x > vw.x0 - 60 && p.x < vw.x1 + 60 && p.y > vw.y0 + 56 && p.y < vw.y1 - 16
      : p.x > W * 0.5 && p.x < W - 24 && p.y > 80 && p.y < H - 40);
    if (!p) return el.classList.remove("on");
    place(el, p);
    if (show && phone) {
      const r = el.getBoundingClientRect();
      show = r.top > vw.y0 + 8 && r.bottom < vw.y1 - 8;
    }
    el.classList.toggle("on", !!show);
    if (!R.clean && p.x > W * (phone ? 0.5 : 0.74)) {
      R.clean = true;
      el.classList.add("clean");
      const my = R.seq;
      scramble(el, d.canonical || d.input, 700, () => my === R.seq);
    } else if (!R.clean && el.textContent !== d.input) { el.classList.remove("clean"); el.textContent = d.input; }
  });
}

// The city: Kyoto's streets by name, and each address placed the Kyoto way: on a street, past a crossing, which way.
// (a wide screen's city is drawn, not mapped; a phone looks at the real one, below)
const KYOTO_NS = ["大宮", "黒門", "猪熊", "葭屋町", "堀川", "醒ヶ井", "油小路", "小川", "西洞院", "釜座", "新町", "衣棚", "室町", "両替町", "烏丸",
  "車屋町", "東洞院", "間之町", "高倉", "堺町", "柳馬場", "富小路", "麩屋町", "御幸町", "寺町", "河原町", "木屋町", "川端"];     // west to east
const KYOTO_EW = ["丸太町", "竹屋町", "夷川", "二条", "押小路", "御池", "姉小路", "三条", "六角", "蛸薬師", "錦小路", "四条", "綾小路", "仏光寺",
  "高辻", "松原", "万寿寺", "五条"];                                                                                         // north to south
const nsAt = (kx) => KYOTO_NS[kx - 8], ewAt = (ky) => KYOTO_EW[21 - ky];
const gx = (i) => ((i + 0.5) / 44 - 0.5) * 36, gy = (j) => ((j + 0.5) / 30 - 0.5) * 24 - 3;
const cityZ = (x, y, t) => Math.sin(x * 0.32 + t * 0.55) * Math.cos(y * 0.27 + t * 0.38) * 0.75 + Math.sin(Math.hypot(x, y + 8) * 0.45 - t * 0.7) * 0.35;
const cityTags = tagSet("city"), streetTags = tagSet("street"), kyoTags = tagSet("city kyo");
let cityTag = null;
function placeAddress(d) {
  if (d.kx == null || (cityTag && performance.now() - cityTag.at < 3200)) return;
  if (narrow()) {                                             // where the window shows it, away from its edges
    const p = field.toScreen(d.x, d.y, 0), F = WIN.lens && kyoFree();
    if (!p || !F || p.x < F.x0 + 60 || p.x > F.x1 - 60 || p.y < F.y0 + 60 || p.y > F.y1 - 40) return;
  } else if (d.x < 1) return;                                 // beside the words, not under them
  const ns = nsAt(d.kx), ew = ewAt(d.ky), dir = ["上る", "下る", "東入る", "西入る"][Math.floor(Math.random() * 4)];
  const text = dir === "上る" || dir === "下る" ? `${ns}通${ew}${dir}` : `${ew}通${ns}${dir}`;
  const north = dir === "上る" || (dir !== "下る" && Math.random() < 0.5);
  const ward = d.ky === 21 && north ? "上京区" : d.ky > 10 || (d.ky === 10 && north) ? "中京区" : "下京区";
  cityTag = { x: d.x, y: d.y, at: performance.now(), html: `<span lang="ja">${esc(text)}</span><small lang="ja">→ ${esc(ward)}</small>` };
  const el = cityTags.get(0);
  el.innerHTML = cityTag.html;
}
const STREET_NAMES = [["ew", 21], ["ew", 16], ["ew", 10], ["ew", 4], ["ns", 12], ["ns", 22], ["ns", 33]];
// the words on screen in the evidence and around it, which the city's labels must not sit on
let evEls = null;
function evWords() {
  evEls ??= $$("#evidence .kicker, #ev-title, #evidence .sub, .stat, .chart-wrap .chart, .chart-wrap h3, .chart-wrap .cap, .chart-wrap .honest, #features .kicker, #ft-title");
  return evEls.map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.bottom > 0 && r.top < innerHeight)
    .map((r) => ({ x0: r.left, x1: r.right, y0: r.top, y1: r.bottom }));
}
// a label shows only wholly on the screen, beside the words and never on them
function clearOfWords(el, words) {
  const r = el.getBoundingClientRect();
  if (!r.width || r.left < innerWidth * 0.5 || r.right > innerWidth - 16 || r.top < 84 || r.bottom > innerHeight - 24) return false;
  const box = { x0: r.left, x1: r.right, y0: r.top, y1: r.bottom };
  return !words.some((q) => overlaps(box, q, 14));
}
function updateCity() {
  if (sceneName === "sea" && kyotoOn()) { streetTags.hide(); return updateKyoto(); }
  kyoTags.hide(); lmTags.hide();
  if (sceneName !== "sea" || !settled(FORM.SEA)) { cityTags.hide(); streetTags.hide(); return; }
  const t = field.clock * field.motion;
  if (narrow()) {                                             // the window: the address placed, wholly inside it
    streetTags.hide();
    const el = cityTags.get(0), live = cityTag && performance.now() - cityTag.at < 3000;
    const p = live && field.toScreen(cityTag.x, cityTag.y, cityZ(cityTag.x, cityTag.y, t));
    if (p) place(el, p);
    el.classList.toggle("on", !!(p && inFree(el.getBoundingClientRect(), kyoFree(), 4)));
    return;
  }
  const words = evWords();
  const el = cityTags.get(0);
  const live = cityTag && performance.now() - cityTag.at < 3000;
  const p = live && field.toScreen(cityTag.x, cityTag.y, cityZ(cityTag.x, cityTag.y, t));
  if (p) place(el, p);
  el.classList.toggle("on", !!(p && clearOfWords(el, words)));
  // the great streets, named quietly where they run off the edge of the city in view
  STREET_NAMES.forEach(([kind, i], k) => {
    const tag = streetTags.get(k);
    if (!tag.textContent) tag.textContent = `${kind === "ew" ? ewAt(i) : nsAt(i)}通`;
    const x = kind === "ew" ? 11 : gx(i), y = kind === "ew" ? gy(i) : 6.5;
    const q = field.toScreen(x, y, cityZ(x, y, t));
    if (q) place(tag, q);
    tag.classList.toggle("on", !!(q && clearOfWords(tag, words)));
  });
}

// ------------------------------------------------------------------------------------------------ Kyoto
// On a phone the evidence opens onto Kyoto at night across the whole screen (kyoto.js: the 国土地理院 map, a light for
// every lamp, window and car), held there while the page scrolls on: the view comes down from over the city, read like
// a map, into its streets, the buildings standing up as it comes. On it real addresses are read the Kyoto way. Each
// names a street, the crossing nearest the place, and which way to go from there: 上る north, 下る south, 東入る east,
// 西入る west. The street lights from the crossing outward, the crossing street more faintly, a light runs the way the
// address says, and the town lights, both sides of its stretch of street as a Kyoto town is, under a column of light;
// at the foot of the screen the address is read with it, part by part. The addresses are real places (the towns of the
// Gion festival's floats, the city hall, Rokkakudō…), each one checked by JADEN and placed by the town's registered
// point.
const KYO = { cx: -20, cy: 80, m: 225, gain: 1.05 };          // the city's middle (metres east and north) and a unit
const KYO_BOX = $(".kyo-scene");
let kyo = null, kyoLoading = false;
const kyotoOn = () => !!kyo && narrow();
const lerp = (a, b, u) => a + (b - a) * u;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// how far the page has carried the view down into the city, 0 over it to 1 among its streets (a still map: part way)
function kyoProgress() {
  if (!field?.motion) return 0.45;
  const r = KYO_BOX?.getBoundingClientRect(), span = r ? r.height - (WIN.lens?.offsetHeight || innerHeight) : 0;
  if (!r || span < 40) return 0.45;
  return Math.min(1, Math.max(0, -r.top / span));
}
// the view at that point: how steeply it looks, from how far, turned how much, how near the address it leans, and how
// much taller than true the city stands (asked several times a frame, worked out once)
let kyoCamV = null, kyoCamAt = -1;
function kyoCam() {
  const now = performance.now();
  if (kyoCamV && now - kyoCamAt < 4) return kyoCamV;
  const u = ease(kyoProgress());
  kyoCamAt = now;
  return (kyoCamV = { pitch: lerp(0.05, 1.2, u), dist: lerp(30, 5.4, Math.pow(u, 0.7)), yaw: lerp(0, -0.26, u), lean: lerp(0.25, 0.95, u), lift: lerp(1.3, 3.6, u) });
}
function kyoFit() {
  const c = kyoCam(), a = kyo?.addr[kyo.k];
  const fx = a ? (a.c[0] + a.q[0]) / 2 : KYO.cx, fy = a ? (a.c[1] + a.q[1]) / 2 : KYO.cy;
  return { cx: (lerp(KYO.cx, fx, c.lean) - KYO.cx) / KYO.m, cy: (lerp(KYO.cy, fy, c.lean) - KYO.cy) / KYO.m };
}
async function loadKyoto() {
  if (kyo || kyoLoading || !field?.ready || !narrow()) return;
  kyoLoading = true;
  try {
    const { buildKyoto } = await import("./kyoto.js?v=c2");
    const k = await buildKyoto(field.count, "data/", () => (globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise((r) => setTimeout(r, 0))));
    field.setKyoto({ pos: k.pos, cx: KYO.cx, cy: KYO.cy, m: KYO.m, lift: kyoCam().lift });
    kyo = { addr: k.addr, lm: k.lm, k: -1, at: -1e9, order: [], skip: 0 };
    if (sceneName === "sea") field.setForm(FORM.KYOTO);
  } catch { /* the drawn city stays */ }
  kyoLoading = false;
}
const KYO_T = 8;                                              // seconds an address is shown
// the address at the foot of the screen: its parts, and when each is read (seconds into the address)
const KP = ["s", "x", "d", "t", "w"], KP_AT = [0.1, 0.45, 1.0, 2.0, 2.35], KDIR = { "上る": "n", "下る": "s", "東入る": "e", "西入る": "w" };
const kyRead = { box: $(".kyo-addr"), parts: Object.fromEntries($$(".kyo-addr .kp").map((el) => [el.dataset.p, el])), stage: null };
function kyoReadSet(a) {
  const P = kyRead.parts, text = { s: a.n[0], x: a.x, d: a.d, t: a.t, w: a.w };
  for (const p of KP) if (P[p]) P[p].firstElementChild.textContent = text[p];
  const g = P.d?.lastElementChild;
  if (g) { g.dataset.i18n = `kyo.d.${KDIR[a.d] || "n"}`; g.textContent = t(g.dataset.i18n); }
}
// n: how many parts have been read, less one (-1 none yet; -2 the address going)
function kyoReadStage(n) {
  if (kyRead.stage === n || !kyRead.box) return;
  kyRead.stage = n;
  const box = kyRead.box;
  box.classList.remove("read");
  box.classList.toggle("gone", n === -2);
  box.classList.toggle("done", n >= KP.length - 1);
  KP.forEach((p, i) => { const el = kyRead.parts[p]; el?.classList.toggle("on", n >= i); el?.classList.toggle("now", n >= 0 && i === Math.min(n, 3)); });
}
function nextKyoto(now) {
  const A = kyo.addr;
  if (!kyo.order.length) {                                    // each address once, in an order of their own, before any again
    kyo.order = A.map((_, i) => i);
    for (let i = kyo.order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [kyo.order[i], kyo.order[j]] = [kyo.order[j], kyo.order[i]]; }
  }
  const prev = A[kyo.k];
  let k = kyo.order.pop();
  if (prev && A[k].c[0] === prev.c[0] && A[k].c[1] === prev.c[1] && kyo.order.length) { kyo.order.unshift(k); k = kyo.order.pop(); }
  kyo.k = k; kyo.at = now; kyo.pinged = 0; kyo.skip = 0;
  const a = A[k];
  kyoTags.get(0).innerHTML = `<b lang="ja">${esc(a.t)}</b>`;
  // a north-south street is written downward, a character a line (the page's Japanese face has no vertical metrics)
  const name = (el, n, seg) => { el.innerHTML = seg[0] === seg[2] ? [...n].map((c) => `<i>${esc(c)}</i>`).join("") : esc(n); };
  name(kyoTags.get(1), a.n[0], a.a); name(kyoTags.get(2), a.n[1], a.b);
  for (let i = 0; i < 3; i++) kyoTags.get(i).classList.remove("on");
  kyoReadSet(a);
  kyoReadStage(-1);
}
// another address, at a tap: the one being read goes out quickly first
function kyoSkip() {
  if (!kyotoOn()) return loadKyoto();
  if (!settled(FORM.KYOTO) || kyo.skip) return;
  kyo.skip = performance.now() / 1000;
}
$(".kyo-next")?.addEventListener("click", kyoSkip);
WIN.lens?.addEventListener("click", (e) => {
  if (e.target.closest(".kyo-read")) return;
  if (kyotoOn() && field.motion) field.touchAt(e.clientX, e.clientY);     // a ring runs out from the finger
  kyoSkip();
});
// a point of the city on the screen (metres; a height in metres of the city, which stands taller than true)
function kyoScreen(x, y, z = 0) {
  const [wx, wy] = field.kyoWorld(x, y);
  return field.toScreen(wx, wy, z * (field.kyo?.lift ?? 1) / KYO.m);
}
// where the city's labels may stand: in the window, on the screen, below the bar and above the address at the foot
function kyoFree() {
  const r = WIN.lens.getBoundingClientRect(), rd = $(".kyo-read")?.getBoundingClientRect();
  return { x0: Math.max(r.left, 0) + 14, x1: Math.min(r.right, innerWidth) - 14, y0: Math.max(r.top, bar.getBoundingClientRect().bottom) + 12,
    y1: Math.min(r.bottom, innerHeight, rd?.width ? rd.top : Infinity) - 10 };
}
const inFree = (r, F, m = 0) => !!r.width && r.left >= F.x0 + m && r.right <= F.x1 - m && r.top >= F.y0 + m && r.bottom <= F.y1 - m;
const hit = (a, b, pad) => a.left < b.right + pad && b.left < a.right + pad && a.top < b.bottom + pad && b.top < a.bottom + pad;
// a tag at a point, standing off it the way given (the anchor: which of its edges sits on the point)
function kyoPut(el, p, ax, ay) { el.style.translate = `${(-ax * 100).toFixed(0)}% ${(-ay * 100).toFixed(0)}%`; place(el, p); }
const lmTags = tagSet("kyo-lm");
function updateKyoto() {
  if (!settled(FORM.KYOTO)) { kyoTags.hide(); lmTags.hide(); if (field.kyo) field.kyo.hi = null; return; }
  const now = performance.now() / 1000, still = !field.motion;
  field.kyo.lift = kyoCam().lift;
  if (kyo.k < 0 || now - kyo.at > (still ? 9 : KYO_T)) nextKyoto(now);
  const a = kyo.addr[kyo.k], t = still ? 3 : now - kyo.at;
  let out = still ? 1 : 1 - ease((t - (KYO_T - 1.3)) / 1.1);  // everything goes before the next
  if (kyo.skip) {
    const f = 1 - (now - kyo.skip) / 0.35;
    if (f <= 0) { nextKyoto(now); return updateKyoto(); }
    out = Math.min(out, f);
  }
  const reach = 620;
  field.kyo.hi = {
    id: kyo.k, a: a.a, b: a.b, comet: [a.c[0], a.c[1], a.q[0], a.q[1]], town: a.u,
    reachA: reach * ease(t / 1.1), strA: ease(t / 0.35) * out,
    reachB: reach * ease((t - 0.35) / 1.1), strB: ease((t - 0.35) / 0.35) * out,
    cometT: ease((t - 1.0) / 1.2), cometS: (t > 1.0 ? 1 : 0) * out,
    // the column stands only where the view is low enough to see it stand: from straight above it would be a blaze
    townS: ease((t - 1.9) / 0.7) * out, townW: 46, beamS: ease((t - 2.0) / 0.6) * out * ease((kyoCam().pitch - 0.3) / 0.5), beamH: 330 * ease((t - 1.95) / 1.3),
  };
  if (!still && kyo.pinged === 0 && t > 0.15) { field.kyoPing(a.c[0], a.c[1]); kyo.pinged = 1; }
  if (!still && kyo.pinged === 1 && t > 2.2) { field.kyoPing(a.q[0], a.q[1]); kyo.pinged = 2; }
  kyoReadStage(out < 0.6 ? -2 : KP_AT.filter((x) => t >= x).length - 1);
  const [tA, tB, tC] = [0, 1, 2].map((i) => kyoTags.get(i));
  const C = kyoScreen(a.c[0], a.c[1]), Q = kyoScreen(a.q[0], a.q[1]);
  if (!C || !Q) { kyoTags.hide(); lmTags.hide(); return; }
  const F = kyoFree();
  // the town named over its column of light, where the view is low enough to see the column stand; from above, beside
  // the town on the far side from the crossing, as the address goes
  const [qx, qy] = field.kyoWorld(a.q[0], a.q[1]), T = field.toScreen(qx, qy, (field.kyo.hi.beamH || 330) / KYO.m);
  if (T && field.kyo.hi.beamS > 0.2 && Q.y - T.y > 56) kyoPut(tA, { x: T.x, y: Math.max(T.y - 6, F.y0 + 30) }, 0.5, 1);
  else {
    const dx = Q.x - C.x, dy = Q.y - C.y, vert = Math.abs(dy) >= Math.abs(dx);
    kyoPut(tA, { x: Q.x + (vert ? 0 : Math.sign(dx) * 12), y: Q.y + (vert ? Math.sign(dy) * 12 : 0) }, vert ? 0.5 : dx > 0 ? 0 : 1, vert ? (dy < 0 ? 1 : 0) : 0.5);
  }
  const rA = tA.getBoundingClientRect(), showA = t > 2.0 && out > 0.6 && inFree(rA, F, 0);
  tA.classList.toggle("on", showA);
  // the column of light, which no name may cover
  const beam = T && field.kyo.hi.beamS > 0.05 && Q.y - T.y > 8 ? { left: T.x - 9, right: T.x + 9, top: T.y, bottom: Q.y, width: 18 } : null;
  // the two streets named down their lines, where they fit and clear of the town: the north-south one written
  // downward, as on a Japanese map
  const nameStreet = (el, seg, when, sides) => {
    const ns = seg[0] === seg[2];
    el.classList.toggle("v", ns);
    for (const side of sides) for (const d of [430, 330, 240, 170, 110]) {
      const u = ns ? a.c[1] + side * d : a.c[0] + side * d;
      if (u < (ns ? seg[1] : seg[0]) || u > (ns ? seg[3] : seg[2])) continue;
      const P = ns ? kyoScreen(seg[0], u) : kyoScreen(u, seg[1]);
      if (!P) continue;
      kyoPut(el, ns ? { x: P.x + 9, y: P.y } : { x: P.x, y: P.y - 8 }, ns ? 0 : 0.5, ns ? 0.5 : 1);
      const r = el.getBoundingClientRect();
      if (inFree(r, F, 0) && !(showA && hit(r, rA, 6)) && !(beam && hit(r, beam, 4)) && !(el === tC && tB.classList.contains("on") && hit(r, tB.getBoundingClientRect(), 6))) {
        el.classList.toggle("on", when);
        return;
      }
    }
    el.classList.remove("on");
  };
  const away = (seg) => { const ns = seg[0] === seg[2], q = ns ? a.q[1] - a.c[1] : a.q[0] - a.c[0]; return q > 0 ? [-1, 1] : q < 0 ? [1, -1] : [1, -1]; };
  nameStreet(tB, a.a, t > 0.6 && out > 0.6, away(a.a));
  nameStreet(tC, a.b, t > 1.0 && out > 0.6, [1, -1]);
  // the places a visitor might know, named quietly where they lie, clear of the address and its streets
  const avoid = [tA, tB, tC].filter((el) => el.classList.contains("on")).map((el) => el.getBoundingClientRect());
  if (beam) avoid.push(beam);
  (kyo.lm || []).forEach(([ja, en, x, y], i) => {
    const el = lmTags.get(i);
    if (el.dataset.lang !== lang) {
      el.innerHTML = `<span lang="ja">${esc(ja)}</span>${lang === "ja" ? "" : `<small>${esc(en)}</small>`}`;
      el.dataset.lang = lang; el.dataset.w = el.offsetWidth; el.dataset.h = el.offsetHeight;
    }
    const P = kyoScreen(x, y, 0), w = +el.dataset.w, h = +el.dataset.h;
    if (!P || !w) return el.classList.remove("on");
    place(el, P);
    const r = { left: P.x - w / 2, right: P.x + w / 2, top: P.y - h / 2, bottom: P.y + h / 2, width: w };
    const on = out > 0.3 && inFree(r, F, 4) && !avoid.some((q) => hit(r, q, 12));
    el.classList.toggle("on", on);
    if (on) avoid.push(r);                                    // and not over each other
  });
}

// The skyline: its cities named, with how many registered towns stand round them
const SKY_CITIES = [["東京", "Tokyo", 35.69, 139.76], ["大阪", "Osaka", 34.69, 135.5], ["名古屋", "Nagoya", 35.17, 136.9], ["横浜", "Yokohama", 35.45, 139.63],
  ["札幌", "Sapporo", 43.06, 141.35], ["福岡", "Fukuoka", 33.59, 130.4], ["京都", "Kyoto", 35.01, 135.76], ["神戸", "Kobe", 34.69, 135.19],
  ["仙台", "Sendai", 38.27, 140.87], ["広島", "Hiroshima", 34.39, 132.46]];
const skyTags = tagSet("sky");
let skyCities = null;
function skyData() {
  if (skyCities || !field?.ready) return skyCities;
  const c = field.cell;
  skyCities = SKY_CITIES.map(([ja, en, lat, lon]) => {
    const [x, y] = geoToWorld(lat, lon), cx = Math.floor(x / c), cy = Math.floor(y / c);
    let n = 0;
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) n += field.grid.get((cx + dx) * 100003 + (cy + dy))?.length || 0;
    const i = field.nearest(x, y, 0.3);
    return { ja, en, x, y, n, h: i >= 0 ? field.word[2 * i] : 0 };
  }).sort((a, b) => b.n - a.n);
  return skyCities;
}
function updateSky() {
  const cities = sceneName === "fabric" && settled(FORM.FABRIC) ? skyData() : null;
  if (!cities) return skyTags.hide();
  const t = field.clock * field.motion, stage = $(".fabric-stage").getBoundingClientRect(), cap = narrow() ? 3 : 7, placed = [];
  cities.forEach((C, k) => {
    const el = skyTags.get(k);
    if (!el.innerHTML || el.dataset.lang !== lang) { el.innerHTML = `<span lang="ja">${esc(C.ja)}</span><small>${lang === "en" ? `${esc(C.en)} · ` : ""}${esc(t2("sky.towns", { n: num(C.n) }))}</small>`; el.dataset.lang = lang; el._w = 0; }
    el._w ||= el.offsetWidth; el._h ||= el.offsetHeight;
    const z = C.h * 1.05 * (0.86 + 0.14 * Math.sin(t * 0.6 + C.x * 0.7 - C.y * 0.3)) + 0.06;
    const p = field.toScreen(C.x, C.y, z);
    // a name stands centred over its towers: all of it inside the stage and the screen, and clear of the others
    const hw = Math.max(40, (el._w || 120) / 2), lh = el._h || 34;
    let ok = p && placed.length < cap && p.x - hw > Math.max(stage.left, 0) + 10 && p.x + hw < Math.min(stage.right, innerWidth) - 10 && p.y - lh > Math.max(stage.top, 70) && p.y < stage.bottom;
    if (ok) {
      const r = { x0: p.x - hw, x1: p.x + hw, y0: p.y - lh, y1: p.y };
      if (placed.some((q) => overlaps(r, q, 8))) ok = false; else placed.push(r);
    }
    el.classList.toggle("on", !!ok);
    if (p) place(el, p);
  });
}
const t2 = (key, vars) => t(key, vars);

// ------------------------------------------------------------------------------------------------ the features' examples on the map
// Each entry's example, worked out by JADEN ahead of time, shown where it lies while the pointer is on the entry (on a
// phone, while the entry is the one swiped into view). Whole files and the API have no one place: Japan lights up all over.
const FEAT_EX = ["normalize:shiba", "normalize:kyoto", "normalize:typofix", "compare:same", "resolve:nishiki", "history:hatogaya"];
function featStateFor(i) {
  const key = FEAT_EX[i];
  if (!key || !field?.ready) return null;
  if (key === "*") return { hi: [], amb: "pings" };
  const e = ex(key);
  if (!e?.ok) return null;
  const tool = key.split(":")[0];
  let st = null;
  try {
    if (tool === "reverse") {
      const r = e.data.results?.[0], m = r && muni(r.lg_code);
      st = r && m ? { hi: [{ code: r.lg_code, color: "jade" }, { pref: m.pref }], focus: { lat: r.latitude, lon: r.longitude }, fit: boxAround(r.latitude, r.longitude, 0.5) } : null;
    } else st = RENDER[tool]?.(e.data, {})?.state || null;
  } catch { st = null; }
  // behind the text the places glow, softer than on the map above
  return st ? { ...st, hi: (st.hi || []).map((h) => (h.pref ? h : { ...h, w: (h.w ?? 1) * 0.55 })), callouts: [], alarm: false, amb: null } : null;
}
let featAt = -1, featLeave = 0;
function showFeat(i) {
  clearTimeout(featLeave);
  if (i === featAt) return;
  featAt = i;
  featState = i >= 0 ? featStateFor(i) : null;
  if (sceneName === "feat") applyMapState(featState);
}
$$(".feat").forEach((card, i) => {
  card.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") showFeat(i); });
  // a moment's grace, so moving from one entry to the next does not send the map back to all of Japan in between
  card.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") { clearTimeout(featLeave); featLeave = setTimeout(() => showFeat(-1), 650); } });
});

// ------------------------------------------------------------------------------------------------ small interactions
// the parts of an address name places: point at one in the result and the map lights that place, its municipality or
// its prefecture, while everything else steps back
resultEl.addEventListener("pointerover", (e) => { const li = e.target.closest?.(".part"); if (li && sceneName === "console") field?.emphasize(li.dataset.k); });
resultEl.addEventListener("pointerout", (e) => { const li = e.target.closest?.(".part"); if (li && !li.contains(e.relatedTarget)) field?.emphasize(null); });
for (const f of $$(".feat")) {
  f.addEventListener("pointermove", (e) => {
    const r = f.getBoundingClientRect();
    f.style.setProperty("--mx", `${e.clientX - r.left}px`); f.style.setProperty("--my", `${e.clientY - r.top}px`);
  });
}
function selectCode(b) {
  for (const x of $$("#codeTabs .tab")) { const on = x === b; x.setAttribute("aria-selected", String(on)); x.tabIndex = on ? 0 : -1; }
  for (const k of ["py", "cli", "api", "mcp"]) $(`#code-${k}`).hidden = k !== b.dataset.code;
}
$("#codeTabs").addEventListener("click", (e) => { const b = e.target.closest(".tab"); if (b) selectCode(b); });
$("#codeTabs").addEventListener("keydown", (e) => {
  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
  const tabs = $$("#codeTabs .tab"), i = tabs.findIndex((b) => b.getAttribute("aria-selected") === "true");
  const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
  next.focus(); selectCode(next);
});
async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch { /* nothing else to try */ }
    ta.remove();
  }
  btn.textContent = t("use.copied"); btn.classList.add("done");
  setTimeout(() => { btn.textContent = t(btn.dataset.i18n || "use.copy"); btn.classList.remove("done"); }, 1600);   // back to its own label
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

// ------------------------------------------------------------------------------------------------ observers
const sceneObs = new IntersectionObserver((entries) => {
  if (narrow()) return;                                       // a phone's scene is its window most in view (phonePick)
  for (const e of entries) if (e.isIntersecting) activateScene(e.target.dataset.scene, e.target);
}, { rootMargin: "-50% 0px -50% 0px" });
for (const s of $$("[data-scene]")) sceneObs.observe(s);
// The observer hears the page scroll past the middle of the screen; but when the page changes height under a still
// screen (a result replaced by a shorter one), a section can slide past the middle unheard and leave the wrong scene
// behind (the river behind the tools). On every such change the middle is read again.
if (window.ResizeObserver) new ResizeObserver(() => {
  if (narrow()) return phoneAsk();
  const y = innerHeight / 2;
  const s = $$("[data-scene]").find((el) => { const r = el.getBoundingClientRect(); return r.top <= y && r.bottom > y; });
  if (s) activateScene(s.dataset.scene, s);
}).observe(document.querySelector("main"));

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

// ------------------------------------------------------------------------------------------------ the phone
// On a phone the map is seen only through windows in the dark page (style.css: "The phone"). The window most in view
// chooses the scene; what rides the map (names, the answer's labels, the read-out) is cut to that window; and with no
// window in view the map stops drawing until one comes back.
const PORTALS = [
  { el: $(".hero"), clip: WIN.hero, scene: "hero", section: $("#top") },
  { el: WIN.card, clip: WIN.card, scene: "console", section: $("#try") },
  { el: $(".how .cover"), clip: WIN.cover, scene: "stream", section: $("#how") },
  { el: WIN.lens, clip: WIN.lens, scene: "sea", section: $("#evidence") },
  { el: WIN.stage, clip: WIN.stage, scene: "fabric", section: $("#footer") },
].filter((P) => P.el && P.clip);
let portal = null, clipNow = "";
// the clip is set on the four layers it clips, not on the page: a value set on the page would have the browser work
// out the style of every element again, every frame the page scrolls
const CLIPPED = $$(".maplabels, .callouts, .scenelabels, .hud");
const setClip = (v) => { for (const el of CLIPPED) v ? el.style.setProperty("--pclip", v) : el.style.removeProperty("--pclip"); };
// A window still opening as it scrolls in (the card's doors, the river's shutters: style.css, "the page moves as it is
// read") shows the map only where it is open, so what rides the map keeps to the opening too.
const OPENING = new Map();
function opened(win) {
  let a = OPENING.get(win);
  if (!a || a.playState === "idle") { a = win.getAnimations?.({ subtree: true }).find((x) => /^sc(Doors|Shut)$/.test(x.animationName)) || null; OPENING.set(win, a); }
  const p = a?.effect?.getComputedTiming().progress;
  return a && p != null ? Math.min(1, Math.max(0, p)) : 1;
}
function portalClip() {
  if (!portal || !narrow()) return;
  const r = portal.clip.getBoundingClientRect(), W = innerWidth, H = innerHeight, px = (v) => `${Math.max(0, v).toFixed(1)}px`;
  let { top, right, bottom, left } = r;
  const o = portal.clip === WIN.card || portal.clip === WIN.cover ? opened(portal.clip) : 1;
  if (o < 1 && portal.clip === WIN.card) { const g = (r.width * (1 - o)) / 2; left += g; right -= g; }   // the doors part from the middle
  else if (o < 1) { const g = (r.height * (1 - o)) / 2; top += g; bottom -= g; }                        // the shutters part from the middle
  const v = `inset(${px(top)} ${px(W - right)} ${px(H - bottom)} ${px(left)} round ${portal.clip === WIN.card ? 30 : 0}px)`;
  if (v !== clipNow) { clipNow = v; setClip(v); }
}
function holdField(on) {
  if (!field || !!field.hold === on) return;
  field.hold = on;
  if (!on) field.dirty = true;
  document.documentElement.classList.toggle("field-hold", on);
}
function phonePick() {
  if (!narrow()) {
    if (portal) { portal = null; clipNow = ""; setClip(""); }
    return holdField(false);
  }
  let best = null, bestF = 0, curF = 0;
  for (const P of PORTALS) {
    const r = P.el.getBoundingClientRect(), seen = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    if (seen <= 0 || !r.height) continue;
    const f = seen / Math.min(r.height, innerHeight);
    if (P.scene === sceneName) curF = f;
    if (f > bestF) { bestF = f; best = P; }
  }
  // the scene in view keeps the map until another window is clearly more in view
  if (best && best.scene !== sceneName && curF > 0 && bestF < curF + 0.15) best = PORTALS.find((P) => P.scene === sceneName);
  holdField(!best);
  if (!best) return;
  portal = best;
  if (best.scene !== sceneName) activateScene(best.scene, best.section);
  portalClip();
}
// the bar: clear over the opening, a capsule of glass once the page moves; past the opening it offers Try, except
// while Try is what is on the screen
const heroEl = $(".hero"), tryEl = $("#try");
function barState() {
  bar.classList.toggle("scrolled", scrollY > 24);
  if (!narrow()) return bar.classList.remove("past");
  const h = heroEl.getBoundingClientRect(), tr = tryEl.getBoundingClientRect(), mid = innerHeight / 2;
  bar.classList.toggle("past", h.bottom < innerHeight * 0.3 && !(tr.top < mid && tr.bottom > mid));
}
let phoneQueued = false;
function phoneAsk() {
  if (phoneQueued) return;
  phoneQueued = true;
  requestAnimationFrame(() => { phoneQueued = false; barState(); phonePick(); });
}
addEventListener("scroll", () => {
  phoneAsk();
  if (narrow() && !enginePop.hidden) { enginePop.hidden = true; engineBtn.setAttribute("aria-expanded", "false"); }   // it stood by its line
}, { passive: true });
addEventListener("resize", () => {
  phoneAsk(); stickDeck();
  if (field && sceneName === "sea") field.setForm(SCENES.sea.form);
  if (narrow() && !kyo && field?.ready && KYO_BOX) { const r = KYO_BOX.getBoundingClientRect(); if (r.bottom > -2 * innerHeight && r.top < 3 * innerHeight) loadKyoto(); }
});
phoneAsk();

// How it works on a phone: the steps are a deck of cards, each held under the bar (a little lower than the one
// before) while the next slides up over it; a card taller than the screen is held once its foot is in view
function stickDeck() {
  const steps = $$(".how-step");
  if (!narrow()) { for (const st of steps) st.style.removeProperty("--stick"); return; }
  const bar = $("#bar").getBoundingClientRect().bottom, top = bar + 12, floor = bar + 6;
  const own = steps.map((st, i) => Math.min(top + i * 10, innerHeight - st.offsetHeight - 14));
  // and none held above the one after it, so each card's edge shows above the next (a tall card lifts those before it)
  const at = own.slice();
  for (let i = at.length - 2; i >= 0; i--) at[i] = Math.max(Math.min(at[i], at[i + 1] - 6), Math.min(own[i], floor));
  steps.forEach((st, i) => st.style.setProperty("--stick", `${Math.round(at[i])}px`));
}
document.fonts?.ready.then(stickDeck);

// the engine's line, above the card of map: a tap loads the engine, or once it is loading or in, tells about it
$("#engineLine")?.addEventListener("click", (e) => {
  e.stopPropagation();
  if (engine.state === "idle") { engine.start(); return; }
  enginePop.hidden = !enginePop.hidden;
  if (enginePop.hidden) return;
  renderEnginePop();
  const r = e.currentTarget.getBoundingClientRect();
  enginePop.style.top = `${Math.round(Math.min(r.bottom + 10, innerHeight - enginePop.offsetHeight - 16))}px`;
});
engineBtn.addEventListener("click", () => enginePop.style.removeProperty("top"));

// the menu: the sections in big type over the page, the language and the code below them
const menuBtn = $("#menuBtn"), pmenu = $("#phoneMenu");
let menuOpen = false, menuT = 0;
function setMenu(open, refocus = true) {
  if (!menuBtn || !pmenu || open === menuOpen) return;
  menuOpen = open;
  menuBtn.setAttribute("aria-expanded", String(open));
  menuBtn.setAttribute("aria-label", t(open ? "menu.close" : "menu.open"));
  document.documentElement.classList.toggle("menu-open", open);
  for (const el of [$("main"), $("footer")]) if (el) el.inert = open;
  clearTimeout(menuT);
  if (open) {
    const mid = innerHeight / 2;                              // the section being read is lit
    const cur = $$("main > section[id]").find((sec) => { const r = sec.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; })?.id;
    for (const a of $$(".pmenu-nav a")) a.classList.toggle("on", a.getAttribute("href") === `#${cur}`);
    pmenu.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => pmenu.classList.add("open")));
    $(".pmenu-nav a")?.focus({ preventScroll: true });
  } else {
    pmenu.classList.remove("open");
    menuT = setTimeout(() => { pmenu.hidden = true; }, reduced ? 0 : 460);
    if (refocus) menuBtn.focus({ preventScroll: true });
  }
}
menuBtn?.addEventListener("click", (e) => { e.stopPropagation(); setMenu(!menuOpen); });
pmenu?.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false, false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menuOpen) setMenu(false); });
phoneMQ.addEventListener?.("change", () => { if (!phoneMQ.matches) setMenu(false, false); phoneAsk(); stickDeck(); renderChart(); });
$("#pmLang")?.addEventListener("click", () => $("#langBtn").click());


// ------------------------------------------------------------------------------------------------ boot
async function boot() {
  // the opening comes in at once, in the visitor's language, without waiting for the data: a Japanese visitor reads
  // Japanese from the first moment. Its title is split into words that come in one by one, a frame after they are
  // drawn hidden.
  // the map's points are asked for at once, alongside the page's data
  const fieldData = field ? fetch("data/field.json") : null;
  if (lang !== "en") applyLang(); else if ($("#hero-title").dataset.split !== "en") splitWords($("#hero-title"));
  requestAnimationFrame(() => requestAnimationFrame(() => {
    $("#hero-title").classList.add("in");
    for (const el of $$(".hero .rv")) el.classList.add("in");
  }));
  const [m, e] = await Promise.all([
    fetch("data/meta.json").then((r) => r.json()).catch(() => ({})),
    fetch("data/examples.json").then((r) => r.json()).catch(() => ({ items: {} })),
  ]);
  meta = m; examples = e; engine.meta = m;
  if (engine.wantStart) engine.start();
  $("#heroVersion").textContent = `v${m.jaden_version || "0.3"} · MIT`;
  $("#buildInfo").textContent = `JADEN ${m.jaden_version || ""} · ${m.jaden_commit || ""} · Pyodide ${m.pyodide || ""}`;
  applyLang();
  runExample("normalize:shiba");
  // The engine (Python and the registers, some 14 MB) waits for the map to be in: on a phone's connection the two
  // would share the line, and the map, the first thing seen, would come in last. A tool touched starts it at once.
  // (an idle moment, or four seconds at most: a busy map may leave the page no idle moment at all)
  const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 1200);
  let engineQueued = false;
  const startEngineSoon = (ms) => { if (engineQueued) return; engineQueued = true; setTimeout(() => idle(maybeStartEngine), ms); };
  if (field) {
    field.onFrame = (dt, now) => { portalClip(); updateWave(); updateCity(); updateSky(); updateCallouts(); rePick(); updateHud(dt); updateKey(); refreshLabels(now); placeLabels(); drawLocator(now); };
    field.onDrop = placeAddress;
    field.addEventListener("ready", () => {
      buildPrefLabels();
      // Kyoto comes when it is a screen or two away, on a phone
      const kyoNear = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting) && narrow()) { kyoNear.disconnect(); loadKyoto(); } }, { rootMargin: "150% 0px 150% 0px" });
      if (KYO_BOX) kyoNear.observe(KYO_BOX);
      setTimeout(() => field.loadNames("13"), 2500);          // Tokyo's towns are named on most of the examples
      // results shown before the map existed are worked out again now that municipalities can be placed
      if (lastRender?.tool) render(lastRender.tool, lastRender.out, lastRender.opts, true);
      if (tickShown) showTick(tickShown, true);
      field.beginIntro();
      applyMapState(currentState());
    }, { once: true });
    field.setScene(SCENES[sceneName]);
    field.start();
    if (!touch) {
      field.addEventListener("ready", () => startEngineSoon(800), { once: true });
      setTimeout(() => startEngineSoon(0), 20000);           // a map that is slow to come does not hold it back for ever
    }
    field.load("data/field.json", fieldData).catch(() => { document.documentElement.classList.add("no-webgl"); if (!touch) startEngineSoon(0); });
  } else if (!touch) startEngineSoon(1500);
  // On a phone or a tablet it waits instead for the visitor to come to the console (or to touch a tool, which starts it
  // at once): one who reads the page and leaves has not paid for 14 MB.
  if (touch) {
    const near = new IntersectionObserver((es) => {
      if (es.some((x) => x.isIntersecting)) { near.disconnect(); startEngineSoon(0); }
    }, { rootMargin: "0px 0px -40% 0px" });                  // its top in the upper part of the screen, not peeking in
    near.observe($("#try"));
  }
  if (sceneName === "hero") tickerStart();
}
boot();
if (new URLSearchParams(location.search).has("debug")) window.__jaden = { field, engine };

// ------------------------------------------------------------------------------------------------ the phone's own parts
// On a phone an answer shows its working on request.
{
  // the answer first: on a phone, how JADEN decided and the rest of its working fold under one control
  const foldable = ".parts-hint, .facts-grid, .sec-label, .why, details.json";
  let folding = false;
  const fold = () => {
    if (folding || !phoneMQ.matches || resultEl.querySelector(".res-fold")) return;
    const parts = [...resultEl.children].filter((el) => el.matches(foldable));
    if (parts.length < 2) return;
    folding = true;
    const box = document.createElement("div");
    box.className = "res-fold";
    box.id = "resFold";
    parts.forEach((el) => box.appendChild(el));
    const more = document.createElement("button");
    more.type = "button";
    more.className = "res-more";
    more.setAttribute("aria-expanded", "false");
    more.setAttribute("aria-controls", "resFold");
    more.dataset.i18n = "r.more";
    more.textContent = t("r.more");
    resultEl.append(more, box);
    more.addEventListener("click", () => {
      const open = resultEl.classList.toggle("open");
      more.setAttribute("aria-expanded", String(open));
      more.dataset.i18n = open ? "r.less" : "r.more";
      more.textContent = t(more.dataset.i18n);
    });
    resultEl.classList.remove("open");
    folding = false;
  };
  new MutationObserver(fold).observe(resultEl, { childList: true });
  fold();
}
