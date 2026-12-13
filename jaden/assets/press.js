// sushilraj.dev/jaden — how a press is answered. Each kind of button answers in its own way: the main calls send out
// rings, a link out of the page throws its arrow, a check sweeps a light through its key, a tab fills from the finger,
// an example flies into the field, the small actions throw sparks, a copy lifts a tick, the language flips like a
// departure board, GitHub's mark turns, the menu sends out a wave, the engine sweeps like radar, a section's dot runs
// out into a dash, a menu's line slides on, a footer link draws its line, what opens hops, the page's name waves, the
// map's arrow shoots up, and Kyoto shuffles to its next address.
//
// What spills out of a button rides a layer of its own over the page, so nothing clips it; what goes with a button that
// may scroll away is drawn inside it. A press from the keyboard answers from the button's middle. Nothing here moves
// for a visitor who asks for less motion.

const EASE = { out: "cubic-bezier(.16, 1, .3, 1)", inOut: "cubic-bezier(.65, 0, .35, 1)", spring: "cubic-bezier(.3, 1.5, .4, 1)" };
let layer = null;
function fx() {
  if (!layer || !layer.isConnected) { layer = document.createElement("div"); layer.className = "pfx"; layer.setAttribute("aria-hidden", "true"); document.body.appendChild(layer); }
  return layer;
}
const drop = (anim, el) => anim.finished.then(() => el.remove(), () => el.remove());
function put(tag, cls, css, into = fx()) {
  const el = document.createElement(tag);
  el.className = cls;
  if (into !== layer) el.setAttribute("aria-hidden", "true");
  Object.assign(el.style, css);
  into.appendChild(el);
  return el;
}
const px = (v) => `${v.toFixed(1)}px`;
const at = (r) => ({ left: px(r.left), top: px(r.top), width: px(r.width), height: px(r.height) });

// a ring that runs out from a shape and fades: drawn inside the element (it moves with it), or over the page at a rect
function ring(where, { grow = 18, dur = 720, delay = 0, width = 1.5, color = "rgba(116, 240, 194, .8)", radius } = {}) {
  const inside = where instanceof Element;
  const el = inside ? put("i", "fx-ring fx-in", { borderRadius: radius || "inherit" }, where) : put("i", "fx-ring", { ...at(where), borderRadius: radius || "50%" });
  el.style.outline = `${width}px solid ${color}`;
  drop(el.animate([{ outlineOffset: "0px", opacity: 1 }, { outlineOffset: `${grow}px`, opacity: 0 }], { duration: dur, delay, easing: EASE.out, fill: "both" }), el);
}
const DIRS = { "↗": [11, -11], "↓": [0, 13], "↑": [0, -13], "←": [-13, 0], "→": [13, 0] };
function throwIt(el, v, pseudoElement) {
  el.animate([
    { translate: "0 0", opacity: 1, easing: "cubic-bezier(.55, 0, .8, .4)" },
    { translate: `${v[0]}px ${v[1]}px`, opacity: 0, offset: 0.34 },
    { translate: `${-v[0]}px ${-v[1]}px`, opacity: 0, offset: 0.36, easing: EASE.out },
    { translate: "0 0", opacity: 1 },
  ], { duration: 680, ...(pseudoElement ? { pseudoElement } : {}) });
}

// ---------------------------------------------------------------- the kinds of button, each with its answer
// the main calls (Try it live, Read the paper): two rings run out from the button, which sinks and springs back
function sonar(b) {
  ring(b, { grow: 22, width: 2 });
  ring(b, { grow: 36, delay: 120, width: 1, color: "rgba(116, 240, 194, .5)" });
  b.animate({ scale: [1, 0.95, 1.02, 1] }, { duration: 560, easing: "ease-out" });
}
// a link out of the page: its arrow is thrown the way it points and comes back from behind
function throwArrow(b) {
  const a = b.querySelector(".arrow, [data-arrow]");
  if (!a || !a.offsetWidth) return turn(b);                  // the mark alone (a phone's round GitHub key)
  throwIt(a, DIRS[a.textContent.trim()] || DIRS["→"]);
  b.animate({ scale: [1, 0.97, 1] }, { duration: 380, easing: "ease-out" });
}
// a check (the tools' keys): it gathers itself, and a light sweeps through it the way the answer comes
function sweep(b) {
  const s = put("i", "fx-sweep", {}, b);
  drop(s.animate([{ translate: "-110% 0" }, { translate: "110% 0" }], { duration: 640, easing: EASE.inOut }), s);
  b.animate({ scale: [1, "1.05 0.9", "0.98 1.03", 1] }, { duration: 520, easing: "ease-out" });
}
// a tab: ink spreads from where it was pressed, and settles into the tab's own tone
function ink(tab, x, y) {
  const r = tab.getBoundingClientRect(), ox = Math.min(Math.max(x - r.left, 0), r.width), oy = Math.min(Math.max(y - r.top, 0), r.height);
  const R = Math.hypot(Math.max(ox, r.width - ox), Math.max(oy, r.height - oy)) + 2, o = `at ${px(ox)} ${px(oy)}`;
  const s = put("i", "fx-ink", {}, tab);
  drop(s.animate([
    { clipPath: `circle(0px ${o})`, opacity: 1, easing: EASE.out },
    { clipPath: `circle(${px(R)} ${o})`, opacity: 1, offset: 0.5, easing: "ease-in" },
    { clipPath: `circle(${px(R)} ${o})`, opacity: 0 },
  ], { duration: 820 }), s);
}
// an example: its address flies up into the field it fills, and the field takes it with a glow
function fly(chip) {
  const b = chip.querySelector("b") || chip, from = b.getBoundingClientRect(), font = getComputedStyle(b).font;
  const text = [...b.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim() || b.textContent.trim();
  const input = chip.closest(".tool")?.querySelector("textarea, .input");
  chip.animate({ scale: [1, 0.94, 1] }, { duration: 320, easing: "ease-out" });
  if (!text || !input) return;
  const to = input.getBoundingClientRect();
  if (!to.width) return;
  const g = put("span", "fx-fly", { left: px(from.left), top: px(from.top), font });
  g.textContent = text.length > 28 ? `${text.slice(0, 27)}…` : text;
  g.lang = "ja";
  const dx = to.left + 18 - from.left, dy = to.top + Math.min(to.height, 54) / 2 - from.height / 2 - from.top;
  drop(g.animate([
    { translate: "0 0", opacity: 0.95, scale: 1 },
    { translate: `${px(dx * 0.5)} ${px(dy * 0.5 - 16)}`, opacity: 0.9, scale: 1.05, offset: 0.5 },
    { translate: `${px(dx)} ${px(dy)}`, opacity: 0, scale: 1.1 },
  ], { duration: 700, easing: "cubic-bezier(.4, 0, .2, 1)" }), g);
  (input.closest(".field-row") || input).animate({ boxShadow: ["0 0 0 0 rgba(116, 240, 194, 0)", "0 0 0 5px rgba(116, 240, 194, .2)", "0 0 0 0 rgba(116, 240, 194, 0)"] },
    { duration: 760, delay: 380, easing: "ease-out" });
}
// the small actions under an answer (drawn again at once): sparks thrown from where it was pressed
function sparks(x, y) {
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4, d = 15 + Math.random() * 17;
    const s = put("i", "fx-spark", { left: px(x), top: px(y) });
    drop(s.animate([
      { translate: "0 0", scale: 1.2, opacity: 1 },
      { opacity: 1, offset: 0.45 },
      { translate: `${px(Math.cos(a) * d)} ${px(Math.sin(a) * d)}`, scale: 0.3, opacity: 0 },
    ], { duration: 520 + Math.random() * 220, easing: EASE.out }), s);
  }
}
// a copy: a tick lifts off it like a slip taken, and the key is stamped
function slip(b) {
  const r = b.getBoundingClientRect();
  const s = put("span", "fx-slip", { left: px(r.left + r.width / 2), top: px(r.top - 4) });
  s.textContent = "✓";
  drop(s.animate([
    { translate: "-50% 4px", opacity: 0, scale: 0.6, easing: EASE.out },
    { translate: "-50% -12px", opacity: 1, scale: 1.1, offset: 0.4, easing: "ease-in" },
    { translate: "-50% -26px", opacity: 0, scale: 1 },
  ], { duration: 900 }), s);
  b.animate({ scale: [1, 0.88, 1.07, 1] }, { duration: 440, easing: "ease-out" });
}
// the language: the new one falls into place like a flap of a departure board
function flap(b) {
  b.animate([
    { transform: "perspective(160px) rotateX(-92deg)", opacity: 0.3 },
    { transform: "perspective(160px) rotateX(14deg)", opacity: 1, offset: 0.65 },
    { transform: "perspective(160px) rotateX(-4deg)", offset: 0.85 },
    { transform: "perspective(160px) rotateX(0deg)" },
  ], { duration: 560, easing: "ease-out" });
}
// GitHub: its mark turns once, overshooting a little
function turn(b) {
  (b.querySelector("svg") || b).animate({ rotate: ["0deg", "395deg", "360deg"] }, { duration: 780, easing: EASE.out });
}
// the phone's menu key: a wave runs out from it, and it swings into its new shape
function wave(b) {
  ring(b.getBoundingClientRect(), { grow: 26, width: 1.5 });
  requestAnimationFrame(() => {
    const open = b.getAttribute("aria-expanded") === "true";
    b.animate({ rotate: [open ? "-90deg" : "90deg", "0deg"] }, { duration: 620, easing: EASE.spring });
  });
}
// the bar's Try: it wobbles like jelly
function jelly(b) {
  b.animate({ scale: [1, "1.14 0.84", "0.92 1.08", "1.04 0.97", "0.99 1.01", 1] }, { duration: 680, easing: "ease-out" });
}
// the engine: rings sweep out from its light, like radar
function radar(b) {
  const dot = b.querySelector(".engine-ring");
  let r;
  if (dot && dot.getBoundingClientRect().width) r = dot.getBoundingClientRect();
  else { const q = b.getBoundingClientRect(), pad = parseFloat(getComputedStyle(b).paddingLeft) || 0; r = { left: q.left + pad, top: q.top + q.height / 2 - 3.5, width: 7, height: 7 }; }
  for (let i = 0; i < 3; i++) ring(r, { grow: 14 + i * 8, delay: i * 150, dur: 900, width: 1.2 });
}
// a section in the bar: its dot runs out into a dash the width of the word, and draws back
function dash(a) {
  const w = a.getBoundingClientRect().width, lit = "translateX(-50%) scale(1)";
  a.animate([
    { width: "4px", borderRadius: "2px", transform: lit },
    { width: px(w), borderRadius: "1px", transform: lit, offset: 0.42 },
    { width: "4px", borderRadius: "2px", transform: lit },
  ], { duration: 760, easing: EASE.inOut, pseudoElement: "::after" });
}
// a line of a menu: it slides on, the way the page is about to go
function slide(a) {
  a.animate({ translate: ["0 0", "14px 0", "0 0"] }, { duration: 620, easing: EASE.out });
}
// a footer link: a line is drawn under it and runs on away
function line(a) {
  const r = a.getBoundingClientRect();
  const l = put("i", "fx-line", { left: px(r.left), top: px(r.bottom + 1), width: px(r.width) });
  drop(l.animate([
    { transform: "scaleX(0)", transformOrigin: "left", easing: EASE.out },
    { transform: "scaleX(1)", transformOrigin: "left", offset: 0.45 },
    { transform: "scaleX(1)", transformOrigin: "right", offset: 0.5, easing: "cubic-bezier(.6, 0, .8, .3)" },
    { transform: "scaleX(0)", transformOrigin: "right" },
  ], { duration: 820 }), l);
}
// what opens and closes (the map key, more examples, the dock, details): it hops
function hop(b) {
  b.animate({ translate: ["0 0", "0 -5px", "0 1.5px", "0 0"] }, { duration: 480, easing: "ease-out" });
}
// the page's name: its letters wave, one after another
function letters(a) {
  const w = a.querySelector(".word") || a;
  if (!w.dataset.split) {                                    // the link is named by its label, so the letters can be split
    const t = w.textContent.trim();
    w.textContent = "";
    for (const c of t) { const s = document.createElement("span"); s.className = "fx-ch"; s.textContent = c; w.appendChild(s); }
    w.dataset.split = "1";
  }
  [...w.querySelectorAll(".fx-ch")].forEach((c, i) => c.animate({ translate: ["0 0", "0 -7px", "0 1px", "0 0"] }, { duration: 520, delay: i * 55, easing: "ease-out" }));
}
// back to sushilraj.dev: it recoils the way it goes
function recoil(a) {
  a.animate({ translate: ["0 0", "-7px 0", "0 0"] }, { duration: 420, easing: EASE.out });
}
// Kyoto's next address: its words shuffle through the characters of the city's addresses and settle; its arrow turns
const SHUFFLE = "上下東西入る町通条烏丸室新四錦綾御池鉾山";
function shuffle(b) {
  b.querySelector("[data-arrow]")?.animate({ rotate: ["0deg", "360deg"] }, { duration: 600, easing: EASE.out });
  const label = b.querySelector("[data-i18n]");
  if (!label || label.dataset.shuffling) return;
  const real = label.textContent, chars = [...real], lang = document.documentElement.lang, t0 = performance.now();
  label.dataset.shuffling = "1";
  const named = b.hasAttribute("aria-label");
  if (!named) b.setAttribute("aria-label", real);            // its name holds still while its letters run
  const done = () => { delete label.dataset.shuffling; if (!named) b.removeAttribute("aria-label"); };
  const step = () => {
    if (document.documentElement.lang !== lang) return done();   // the page changed language under it
    const k = Math.min(1, (performance.now() - t0) / 420), keep = Math.floor(k * chars.length);
    label.textContent = k >= 1 ? real : chars.map((c, i) => (i < keep || c === " " ? c : SHUFFLE[Math.floor(Math.random() * SHUFFLE.length)])).join("");
    if (k < 1) requestAnimationFrame(step); else done();
  };
  requestAnimationFrame(step);
}

// ---------------------------------------------------------------- which kind a pressed thing is (the first that fits)
const KINDS = [
  [".brand", (el) => letters(el)],
  ["#langBtn, #pmLang", (el) => flap(el)],
  [".gh-btn", (el) => turn(el)],
  [".menu-btn", (el) => wave(el)],
  [".bar-try", (el) => jelly(el)],
  [".engine, .engine-line", (el) => radar(el)],
  [".kyo-next", (el) => shuffle(el)],
  [".btn-jade", (el) => sonar(el)],
  [".btn-ghost, .pm-pill[href]", (el) => throwArrow(el)],
  [".go", (el) => sweep(el)],
  [".tab", (el, x, y) => ink(el, x, y)],
  [".chip:not(.chip-more), .suggest li", (el) => fly(el)],
  [".copy", (el) => slip(el)],
  [".small-btn", (el, x, y) => sparks(x, y)],
  [".seemap", (el) => throwArrow(el)],
  [".chip-more", (el) => { const row = el.closest(".chips"); requestAnimationFrame(() => { const m = row?.querySelector(".chip-more"); if (m) hop(m); }); }],   // drawn again on a press
  [".res-more, .key-toggle, .dock-now, details > summary", (el) => hop(el)],
  [".back, .pm-back", (el) => recoil(el)],
  [".nav a", (el) => dash(el)],
  [".pmenu-nav a, .dock-menu a", (el) => slide(el)],
  [".foot-bottom a", (el) => throwIt(el, DIRS["↑"], "::before")],
  [".foot-grid a", (el) => line(el)],
];
const ANY = KINDS.map(([s]) => s).join(", ");

export function pressFx({ reduced = false } = {}) {
  if (reduced || typeof Element.prototype.animate !== "function") return;
  let down = null;                                           // where the last press came down, and on what
  addEventListener("pointerdown", (e) => {
    const el = e.target.closest?.(ANY);
    down = el ? { el, x: e.clientX, y: e.clientY, t: performance.now() } : null;
  }, { capture: true, passive: true });
  addEventListener("click", (e) => {
    const el = e.target.closest?.(ANY);
    if (!el || el.disabled || el.getAttribute("aria-disabled") === "true") return;
    let x, y;
    if (down && down.el === el && performance.now() - down.t < 1500 && e.detail !== 0) ({ x, y } = down);
    else { const r = el.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }   // from the keyboard
    down = null;
    for (const [sel, run] of KINDS) if (el.matches(sel)) { try { run(el, x, y); } catch { /* a flourish only */ } break; }
  }, { capture: true });
}
