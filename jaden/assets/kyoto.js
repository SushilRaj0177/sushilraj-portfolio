// The phone's Kyoto, as it is: every light is put down on the real city, drawn from the 国土地理院 map (地理院
// ベクトルタイル): street lamps along the true centre-lines of the streets, brighter on the wider ones; window lights over
// the real buildings, standing as tall as their kind (low town houses, mid-rise, high-rise); traffic both ways on the
// avenues; light on the Kamo river. Nijo Castle, the palace grounds and the temples stay dark because nothing is built
// there. Loaded only on a phone, when the scene comes near.
//
// What comes back is four whole numbers a light (x and y in decimetres east and north of the city's middle, its height
// in decimetres, and what it is), drawn by field.js as its fifth form; the real addresses the scene reads, each with the
// stretch of street that is its town; and the places it names.

// a light's kind (field.js reads the same numbers). A beam light has no place of its own: it stands in the column of
// light raised over the town an address names, wherever that is.
export const LAMP = 0, WINDOW = 16, WATER = 32, TRAFFIC = 48, BEAM = 64;

function rng(seed) {                                         // mulberry32: the same city on every load
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// a sampler over weights: the index of a weighted pick, by a binary search of the running total
function picker(w) {
  const cum = new Float64Array(w.length);
  let s = 0;
  for (let i = 0; i < w.length; i++) { s += w[i]; cum[i] = s; }
  return (u) => {
    const x = u * s;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < x) lo = mid + 1; else hi = mid; }
    return lo;
  };
}
async function pixels(url) {
  const blob = await (await fetch(url)).blob();
  let img;
  try { img = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" }); }
  catch { img = await createImageBitmap(blob); }
  const c = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(img.width, img.height) : Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, img.width, img.height).data;
  const v = new Uint8Array(img.width * img.height);
  for (let i = 0; i < v.length; i++) v[i] = d[4 * i];
  return { w: img.width, h: img.height, v };
}

// n lights; base: where data/ is; pause: a moment for the page between long pieces of work
export async function buildKyoto(n, base, pause) {
  const [data, ras] = await Promise.all([fetch(base + "kyoto.json?v=2").then((r) => r.json()), pixels(base + "kyoto.png")]);
  await pause();
  const [X0, X1, Y0, Y1] = data.box, cell = data.cell;
  // the lights gather where the scene looks: the grid between Horikawa and the river, Gojo and Marutamachi
  const near = (x, y) => (Math.abs(x + 40) < 980 && y > -1350 && y < 1500 ? 1 : 0.3);
  // the streets: pieces of centre-line, weighted by their length and how wide the street is
  const RANK = [0.4, 1, 1.35, 1.8, 2.6], HALF = [1.2, 1.6, 3.5, 7, 13];
  const sx0 = [], sy0 = [], sx1 = [], sy1 = [], srk = [], sw = [];
  for (const r of data.roads) {
    let x = r[1], y = r[2];
    for (let k = 3; k + 1 < r.length; k += 2) {
      const nx = x + r[k], ny = y + r[k + 1], L = Math.hypot(nx - x, ny - y);
      if (L > 0.5) { sx0.push(x); sy0.push(y); sx1.push(nx); sy1.push(ny); srk.push(r[0]); sw.push(L * RANK[r[0]] * near((x + nx) / 2, (y + ny) / 2)); }
      x = nx; y = ny;
    }
  }
  const pickRoad = picker(sw);
  await pause();
  // the buildings and the water, from the map's 8 m cells
  const bw = new Float32Array(ras.v.length), ww = new Float32Array(ras.v.length);
  for (let i = 0; i < ras.v.length; i++) {
    const b = ras.v[i], cover = (b >> 5) / 7, kind = (b >> 2) & 3, water = (b & 3) / 3;
    const x = X0 + ((i % ras.w) + 0.5) * cell, y = Y1 - (Math.floor(i / ras.w) + 0.5) * cell;
    const w = near(x, y);
    bw[i] = cover * (1 + 0.5 * kind) * w;                    // taller buildings have more windows
    ww[i] = water * w;
  }
  await pause();
  const pickCell = picker(bw), pickWater = picker(ww);
  await pause();
  const aves = data.ave, aveW = aves.map((a) => (a[3] - a[2]) * (a[0] === "ns" ? 1 : 0.9));
  const pickAve = picker(aveW);
  const R = rng(20261212), out = new Int16Array(n * 4);
  const HEIGHT = [0, 9, 22, 48];                             // metres: town houses, mid-rise, high-rise
  for (let i = 0; i < n; i++) {
    if (i % 24000 === 23999) await pause();
    const u = R();
    let x, y, z = 0, kind;
    if (u < 0.008) {                                         // a beam light: placed by field.js
      x = 0; y = 0; kind = BEAM;
    } else if (u < 0.45) {                                   // a street lamp
      const j = pickRoad(R()), t = R(), rk = srk[j];
      const dx = sx1[j] - sx0[j], dy = sy1[j] - sy0[j], L = Math.hypot(dx, dy) || 1;
      // across the street: the wide ones are lit along both kerbs, the narrow ones down the middle
      const h = HALF[rk], side = rk >= 3 && R() < 0.7 ? (R() < 0.5 ? -1 : 1) * h * (0.8 + 0.2 * R()) : (R() * 2 - 1) * h;
      x = sx0[j] + dx * t - (dy / L) * side; y = sy0[j] + dy * t + (dx / L) * side;
      kind = LAMP + rk;
    } else if (u < 0.88) {                                   // a window
      const c = pickCell(R()), b = ras.v[c], k = (b >> 2) & 3;
      x = X0 + ((c % ras.w) + R()) * cell; y = Y1 - (Math.floor(c / ras.w) + R()) * cell;
      const top = HEIGHT[k] * (0.7 + 0.6 * R());
      z = k >= 2 ? top * R() : top * R() * R();             // town houses keep their lights low
      kind = WINDOW + k;
    } else if (u < 0.94) {                                   // light on the water
      const c = pickWater(R());
      x = X0 + ((c % ras.w) + R()) * cell; y = Y1 - (Math.floor(c / ras.w) + R()) * cell;
      kind = WATER;
    } else {                                                 // traffic, each way along an avenue
      const a = aves[pickAve(R())], dir = R() < 0.5 ? -1 : 1, along = a[2] + 150 + R() * (a[3] - a[2] - 300);
      const lane = dir * a[4] * (0.75 + 0.5 * R());          // the two ways apart, keeping left
      if (a[0] === "ns") { x = a[1] - lane; y = along; } else { x = along; y = a[1] + lane; }
      kind = TRAFFIC + (a[0] === "ew" ? 2 : 0) + (dir > 0 ? 1 : 0);
    }
    out[4 * i] = Math.round(x * 10); out[4 * i + 1] = Math.round(y * 10); out[4 * i + 2] = Math.round(z * 10); out[4 * i + 3] = kind;
  }
  return { pos: out, addr: data.addr, box: data.box, lm: data.lm || [] };
}
