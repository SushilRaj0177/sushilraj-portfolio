// The field: every registered town in Japan (191,100 points from MLIT's town list) drawn with WebGL2.
// The same points re-form for each part of the page: loose dust that settles into Japan, a river of dust for
// "how it works", Kyoto's streets at night for the evidence, a skyline of every town for the footer. Results light up
// the places JADEN names: jade when it is sure, amber when several places remain, cinnabar when nothing matches.

const LON0 = 137.2, LAT0 = 36.6, KX = Math.cos(36.6 * Math.PI / 180);
export const geoToWorld = (lat, lon) => [(lon - LON0) * KX, lat - LAT0];
export const worldToGeo = (x, y) => [y + LAT0, x / KX + LON0];

// The shader's integer hash, so a light's random numbers (and so where it breathes to) are known here too.
function hashU(x) {
  x = (x ^ (x >>> 16)) >>> 0; x = Math.imul(x, 0x7feb352d) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0; x = Math.imul(x, 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}
const rnd01 = (x) => (hashU(x >>> 0) >>> 8) / 16777216;

// The pointer's lens over all of Japan (world units); closer in it scales with the view.
const LENS_R2 = 0.62, LENS_LIFT = 1.3, LENS_PUSH = 0.14;
export const FORM = { NEBULA: 0, MAP: 1, STREAM: 2, SEA: 3, FABRIC: 4, KYOTO: 5 };
const HI_W = 2048;

// ------------------------------------------------------------------------------------------------ math
const ident = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
const translate = (x, y, z) => { const m = ident(); m[12] = x; m[13] = y; m[14] = z; return m; };
const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
const rotZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
function invert(a) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return null;
  det = 1 / det;
  return new Float32Array([
    (a11 * b11 - a12 * b10 + a13 * b09) * det, (a02 * b10 - a01 * b11 - a03 * b09) * det, (a31 * b05 - a32 * b04 + a33 * b03) * det, (a22 * b04 - a21 * b05 - a23 * b03) * det,
    (a12 * b08 - a10 * b11 - a13 * b07) * det, (a00 * b11 - a02 * b08 + a03 * b07) * det, (a32 * b02 - a30 * b05 - a33 * b01) * det, (a20 * b05 - a22 * b02 + a23 * b01) * det,
    (a10 * b10 - a11 * b08 + a13 * b06) * det, (a01 * b08 - a00 * b10 - a03 * b06) * det, (a30 * b04 - a31 * b02 + a33 * b00) * det, (a21 * b02 - a20 * b04 - a23 * b00) * det,
    (a11 * b07 - a10 * b09 - a12 * b06) * det, (a00 * b09 - a01 * b07 + a02 * b06) * det, (a31 * b01 - a30 * b03 - a32 * b00) * det, (a20 * b03 - a21 * b01 + a22 * b00) * det,
  ]);
}
const xform = (m, x, y, z, w) => [
  m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w,
  m[2] * x + m[6] * y + m[10] * z + m[14] * w, m[3] * x + m[7] * y + m[11] * z + m[15] * w,
];
const damp = (cur, tgt, k, dt) => cur + (tgt - cur) * (1 - Math.exp(-k * dt));
// a critically damped spring: it follows its target with weight and settles without overshooting
function spring(x, v, tgt, w, dt) { v += (w * w * (tgt - x) - 2 * w * v) * dt; return [x + v * dt, v]; }
function dampAngle(cur, tgt, k, dt) {
  let d = tgt - cur;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return cur + d * (1 - Math.exp(-k * dt));
}

// ------------------------------------------------------------------------------------------------ shaders
const VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aGeo;
layout(location = 1) in float aMuni;
layout(location = 2) in vec2 aWord;      // x: how crowded the town's place is, so how tall it stands in the footer's skyline
layout(location = 3) in vec4 aKyo;       // the phone's Kyoto (kyoto.js): where the light stands in the real city, and what it is
uniform mat4 uPV;
uniform vec2 uOff;
uniform float uTime, uMotion, uProg, uStagger, uSize, uDpr, uGain, uHiOn, uPulse, uAlarm, uIntro, uNoise;
uniform int uFrom, uTo;
uniform vec3 uMouse;       // the pointer over the ground (world, followed with weight) and how strongly it touches
uniform vec3 uCursor;      // the pointer on screen (NDC, followed with weight) and the screen's aspect
uniform vec2 uFog;         // depth haze: where it starts and where it is thickest
uniform vec3 uLens;        // the pointer's lens: reach², lift, push, scaled so it looks the same at every zoom
uniform vec4 uFocus;       // the place found, and whether there is one
uniform vec4 uAmb;         // each quiet part of the page has its own life: -, -, addresses found in the city, spores
uniform vec4 uDrops[12];   // addresses landing: place, age (s), kind (1 answered, 2 declined)
uniform vec2 uSel;         // the light the pointer reads (vertex id) and how lit it is
uniform vec4 uTouch;       // phones: a ring of light from a touch: place, radius, strength
uniform vec4 uTrail[8];    // the pointer's wake over the map: place, age (s), strength
uniform float uTrailN;
uniform vec4 uHov;         // the municipality under the pointer, and the one it just left: index, strength, index, strength
uniform vec3 uEmph;        // the part of the address pointed at in the result: its prefecture, its municipality, its place
uniform float uStreets;    // how loud the city's avenues and traffic are: quieter on a phone, where the words fill the width
uniform vec4 uKyo;         // the real Kyoto: its middle (metres), units a metre, how much taller than true
uniform vec4 uStA, uStB;   // an address's street, and the street it crosses (pieces of them, in place)
uniform vec4 uKyoA;        // how far each has lit from the crossing, and how strongly: street, -, crossing street, -
uniform vec4 uComet;       // from the crossing to the town along the street
uniform vec2 uCometT;      // how far the light has run there (0 to 1), and how strongly
uniform vec4 uTown;        // the stretch of the street that is the town: from the crossing to the next street across
uniform vec4 uKyoB;        // how lit the town is and how far either side of its street it reaches; the beam over it: how
                           // bright, how tall
uniform sampler2D uHi;     // per municipality: the place found, places it could be, where a wrong code points, its prefecture
out vec3 vCol;

// Each light's random numbers come from an integer hash of its index, the same on every GPU. (fract(sin(n)) loses
// its precision on real GPUs for indexes this large: thousands of lights then share the same numbers and travel
// together on the river as one visible thread.)
uint hashU(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
float rnd(uint x) { return float(hashU(x) >> 8) * (1.0 / 16777216.0); }
// a lot's own random numbers, from where it lies
vec4 lotRnd(vec2 lot) {
  uint h = hashU(uint(int(lot.x) + 32768) * 73856093u ^ uint(int(lot.y) + 32768) * 19349663u);
  return vec4(float(h >> 8), float(hashU(h + 1u) >> 8), float(hashU(h + 2u) >> 8), float(hashU(h + 3u) >> 8)) * (1.0 / 16777216.0);
}

// The footer: Japan standing up. The towns of each small lot stand together as one building, as tall as their place is
// crowded; every town is a lit window on one of its storeys and the top storey burns. Setbacks narrow the tallest toward
// the sky and their spires blink red. A tenth of the lights stay on the ground and draw the coast at the buildings' feet,
// and a slow swell rolls through the skyline from west to east.
vec3 skyline(vec2 g, float H0, vec3 r, float t, inout vec2 tag) {
  if (r.y < 0.1 || H0 < 0.02) return vec3(g, 0.0);
  const float L = 0.045;
  vec2 lot = floor(g / L);
  vec4 q = lotRnd(lot);
  vec2 c = (lot + 0.5 + (q.yz - 0.5) * 0.5) * L;
  bool tall = q.w > 0.94 && H0 > 0.3;
  float Hs = H0 * (0.35 + 0.65 * q.x) * (tall ? 1.9 : 1.0);
  float nf = max(1.0, floor(Hs / 0.05));
  float k = floor(r.z * nf);
  float z = (k + 0.5) / nf * Hs * (0.86 + 0.14 * sin(t * 0.6 + c.x * 0.7 - c.y * 0.3));
  float bw = L * mix(0.04, 0.16, q.y) * (0.6 + 0.4 * min(H0, 1.0)) * (1.0 - 0.55 * smoothstep(0.55, 1.0, (k + 0.5) / nf));
  vec2 off = (vec2(r.x, fract(r.x * 37.0)) - 0.5) * 2.0 * bw;
  tag.x = k > nf - 1.5 ? 0.7 : 0.0;
  if (tall && r.y < 0.118) {
    z = Hs * (1.0 + 0.2 * r.z); off = vec2(0.0);
    tag = vec2(0.4, r.z > 0.8 ? 1.0 + q.z * 0.9 : 0.0);
  }
  return vec3(c + off, z);
}

// The evidence: Kyoto's chessboard of streets (碁盤の目, the grid its street-direction addresses are written against), at
// night. The streets are ribbons of lamps and the great avenues twice as wide, with traffic running each way along them;
// rows of narrow town houses face the street round every block, their gardens dark in the middle. The city breathes.
vec3 city(vec3 r, float t, inout vec2 tag) {
  const float NX = 44.0, NY = 30.0, W = 36.0, D = 24.0, YC = -3.0;   // the city fills what the camera sees of it
  float bx = W / NX, by = D / NY;
  float x, y, z = 0.0;
  float a = fract(r.z * 37.0) + fract(r.z * 91.0) - 1.0;          // across a street: most lamps near its middle
  if (r.y < 0.42) {
    bool ew = r.y < 0.21;
    float j = floor(fract(r.z * 7.31) * (ew ? NY : NX));
    bool ave = ew ? (j == 4.0 || j == 10.0 || j == 16.0 || j == 21.0) : (j == 12.0 || j == 22.0 || j == 33.0);
    float w = ave ? 0.085 : 0.04;
    if (ew) { x = (r.x - 0.5) * W; y = ((j + 0.5) / NY - 0.5) * D + YC + a * w; }
    else { x = ((j + 0.5) / NX - 0.5) * W + a * w; y = (r.x - 0.5) * D + YC; }
    tag.x = w > 0.05 ? 0.3 : 0.0;
  } else if (r.y < 0.54) {
    bool ew = r.y < 0.48;
    float k = floor(fract(r.z * 5.17) * (ew ? 4.0 : 3.0));
    float j = ew ? (k < 1.0 ? 4.0 : k < 2.0 ? 10.0 : k < 3.0 ? 16.0 : 21.0) : (k < 1.0 ? 12.0 : k < 2.0 ? 22.0 : 33.0);
    float dir = fract(r.z * 53.0) < 0.5 ? -1.0 : 1.0;
    float s = fract(r.x + t * (0.005 + 0.007 * fract(r.z * 17.0)) * dir);
    if (ew) { x = (s - 0.5) * W; y = ((j + 0.5) / NY - 0.5) * D + YC + dir * 0.04; }
    else { x = ((j + 0.5) / NX - 0.5) * W + dir * 0.04; y = (s - 0.5) * D + YC; }
    tag.x = 1.0;
  } else if (r.y < 0.92) {
    float u = (r.y - 0.54) / 0.38;                                   // what is left of r.y is a fresh random number
    float bi = floor(r.x * (NX - 1.0)), bj = floor(fract(r.x * 61.0) * (NY - 1.0));
    float x0 = ((bi + 0.5) / NX - 0.5) * W, y0 = ((bj + 0.5) / NY - 0.5) * D + YC;
    float side = floor(u * 4.0);
    float d = fract(u * 31.0) < 0.6 ? 0.09 : 0.17;                  // the house fronts, and their backs
    float len = (side < 2.0 ? bx : by) - 0.2, n = floor(len / 0.07);
    float q = 0.1 + (floor(fract(r.z * 3.7) * n) + 0.5) * (len / n);
    if (side < 1.0) { x = x0 + q; y = y0 + d; }
    else if (side < 2.0) { x = x0 + q; y = y0 + by - d; }
    else if (side < 3.0) { x = x0 + d; y = y0 + q; }
    else { x = x0 + bx - d; y = y0 + q; }
    z = 0.03 + 0.05 * fract(u * 7.0);
  } else {
    x = (r.x - 0.5) * W; y = (r.z - 0.5) * D + YC;
  }
  z += sin(x * 0.32 + t * 0.55) * cos(y * 0.27 + t * 0.38) * 0.75 + sin(length(vec2(x, y + 8.0)) * 0.45 - t * 0.7) * 0.35;
  return vec3(x, y, z);
}

// The phone's Kyoto, as it is. Every light stands where the 国土地理院 map puts it (kyoto.js): lamps down the true
// centre-lines of the streets, windows over the real buildings, light on the Kamo river, traffic both ways on the
// avenues. The ground is flat; the castle, the palace grounds and the temples are dark because nothing is built there.
vec3 kyoto(vec4 k, vec3 r, float t, inout vec2 tag) {
  if (k.w > 63.5) {                                          // a beam light: in a thin column of light over the town
    float h = pow(r.z, 0.85);                                // found, fading as it climbs
    vec2 j = (vec2(r.x, fract(r.x * 37.0)) - 0.5) * (2.0 + 2.5 * h) * uKyo.z;
    tag = vec2(1.0 - 0.75 * h, 5.0);
    return vec3(uComet.zw + j, 0.01 + h * uKyoB.w);
  }
  vec2 m = k.xy * 0.1;
  if (k.w > 47.5) {                                          // traffic: each light runs a stretch of its avenue and fades
    float c = k.w - 48.0, dir = mod(c, 2.0) * 2.0 - 1.0;     // at the ends, so the avenue flows without a seam
    float s = fract(r.x * 7.0 + t * (0.02 + 0.03 * r.z));
    float o = (s - 0.5) * 300.0 * dir;
    if (c > 1.5) m.x += o; else m.y += o;
    tag = vec2(sin(3.14159 * s), dir > 0.0 ? 3.0 : 2.0);     // going north or east, seen by their tail lights
  } else if (k.w > 31.5) {                                   // the river: light drifting downstream
    float s = fract(r.x * 5.0 + t * 0.045);
    m.y -= s * 36.0;
    tag.y = -sin(3.14159 * s);
  } else if (k.w > 15.5) {
    tag.x = k.w > 18.5 ? 0.08 : 0.0;                         // the high-rises' windows a little brighter
  } else {
    tag.x = 0.08 + 0.06 * k.w;                               // lamps, brighter on the wider streets
  }
  return vec3((m - uKyo.xy) * uKyo.z, k.z * 0.1 * uKyo.z * uKyo.w);
}
float segD(vec2 q, vec4 s) {
  vec2 d = s.zw - s.xy;
  float h = clamp(dot(q - s.xy, d) / max(dot(d, d), 1e-9), 0.0, 1.0);
  return length(q - s.xy - d * h);
}

vec3 formation(int f, vec2 g, vec2 w, vec3 r, float t, inout vec2 tag) {
  if (f == 1) return vec3(g, 0.0);
  if (f == 5) return kyoto(aKyo, r, t, tag);
  if (f == 4) return skyline(g, w.x, r, t, tag);
  if (f == 3) return city(r, t, tag);
  if (f == 2) {
    float s = fract(r.x + t * (0.010 + 0.018 * r.y));
    float band = r.z - 0.5;
    float x = (s - 0.5) * 46.0;
    float y = sin(s * 7.0 + t * 0.22 + band * 1.6) * 2.4 + band * 3.4 + sin(s * 19.0 + r.y * 6.0) * 0.18;
    float z = cos(s * 5.0 + band * 4.0 + t * 0.18) * 1.7 + (r.y - 0.5) * 1.2;
    return vec3(x, y, z);
  }
  // the beginning: the towns' dust hangs loose in the air over the country, slowly turning, before it settles
  vec3 d = (r + fract(r * 7.13) - 1.0) * vec3(9.0, 7.0, 4.0);
  float an = t * 0.04 + r.y * 0.5;
  d.xy = mat2(cos(an), sin(an), -sin(an), cos(an)) * d.xy;
  return vec3(g * 0.5, 1.0) + d;
}

void main() {
  float id = float(gl_VertexID);
  uint uid = uint(gl_VertexID) * 3u;
  vec3 r = vec3(rnd(uid), rnd(uid + 1u), rnd(uid + 2u));
  float t = uTime * uMotion;
  vec2 tagA = vec2(0.0), tagB = vec2(0.0);
  vec3 a = formation(uFrom, aGeo, aWord, r, t, tagA);
  vec3 b = a;
#ifdef STILL
  tagB = tagA;                                             // a still map never travels from one form to another
#else
  if (uTo != uFrom) b = formation(uTo, aGeo, aWord, r, t, tagB); else tagB = tagA;
#endif
  float p = clamp(uProg * (1.0 + uStagger) - r.y * uStagger, 0.0, 1.0);
  p = p * p * (3.0 - 2.0 * p);
  vec3 pos = mix(a, b, p);
  vec2 tag = mix(tagA, tagB, p);
#ifndef STILL
  float moving = float(uFrom != uTo) * sin(3.14159 * p);
  pos.z += moving * (1.2 + 3.5 * r.x);
  pos.xy += moving * vec2(sin(id * 0.37 + t), cos(id * 0.41 + t)) * (0.6 + r.z);
#endif

  float onMap = (uTo == 1 ? p : 0.0) + (uFrom == 1 ? 1.0 - p : 0.0);
  pos.z += onMap * (sin(pos.x * 1.7 + t * 0.6 + r.x * 6.28) + sin(pos.y * 1.3 - t * 0.5 + r.z * 6.28)) * 0.035;
  pos.xy += (vec2(fract(r.x * 31.7), fract(r.z * 17.3)) - 0.5) * uNoise * 0.7 * onMap;   // messy, then clean

  float onKyo = (uTo == 5 ? p : 0.0) + (uFrom == 5 ? 1.0 - p : 0.0);
  float onSea = (uTo == 3 ? p : 0.0) + (uFrom == 3 ? 1.0 - p : 0.0) + onKyo;
  float onFab = (uTo == 4 ? p : 0.0) + (uFrom == 4 ? 1.0 - p : 0.0);
#ifdef STILL
  float lens = 0.0, rip = 0.0;                             // the pointer moves nothing on a still map
#else
  vec2 dm = pos.xy - uMouse.xy;
  float md2 = dot(dm, dm);
  float lens = uMouse.z * exp(-md2 / uLens.x) * max(0.0, 1.0 - onSea - onFab);
  pos.z += lens * uLens.y * uMotion;
  pos.xy += normalize(dm + 1e-5) * lens * uLens.z * uMotion;
  // round the pointer on the map a faint ripple keeps running outward
  float rip = uMouse.z * onMap * sin(sqrt(md2 / uLens.x) * 3.0 - uTime * 3.5) * exp(-md2 / (uLens.x * 5.0));
  pos.z += rip * uLens.y * 0.12 * uMotion;
#endif

  float ping = 0.0, pingA = 0.0, rain = 0.0, spore = 0.0, kp = 0.0;
#ifndef STILL
  if (uAmb.y + uAmb.z > 0.001) for (int k = 0; k < 12; k++) {
    vec4 D = uDrops[k];
    if (D.w <= 0.0) continue;
    float dd = length(pos.xy - D.xy);
    float life = clamp(1.0 - D.z / 2.6, 0.0, 1.0);
    if (D.w > 2.5) {                                         // Kyoto: a small ring where the address is, as wide as a block
      float kw = 9.0 * uKyo.z;
      kp += life * (exp(-pow((dd - D.z * 46.0 * uKyo.z) / kw, 2.0)) * 0.7 + exp(-dd * dd / (kw * kw * 0.6)) * life);
      continue;
    }
    // an address lands: a small ring, jade where JADEN answered, amber where it declined
    float pv = life * (exp(-pow((dd - D.z * 0.32) / 0.07, 2.0)) * 0.5 + exp(-dd * dd / 0.008) * life * 0.95);
    if (D.w > 1.5) pingA += pv; else ping += pv;
    // the evidence: an address found at a crossing of the streets, its ring running out through the city
    rain += min(D.w, 1.0) * (exp(-pow((dd - D.z * 1.7) / 0.32, 2.0)) * exp(-D.z * 0.6) + exp(-dd * dd / 0.25) * exp(-D.z * 5.0) * 1.5);
  }
  ping *= onMap * uAmb.y; pingA *= onMap * uAmb.y;
  rain *= onSea * uAmb.z;
  kp *= onKyo;
  pos.z += rain * 0.4 * uMotion;
  // the paper: now and then a light lifts off the map like a spore and settles back
  spore = (uAmb.w > 0.0 && r.y < 0.3) ? pow(max(0.0, sin(uTime * 0.21 + r.x * 61.0)), 30.0) * onMap * uAmb.w * uMotion : 0.0;
  pos.z += spore * (0.8 + 2.4 * r.z);
#endif
  float sel = uSel.y * (1.0 - step(0.5, abs(id - uSel.x))) * onMap;
  float tr = 0.0, rise = 0.0, wake = 0.0;
#ifndef STILL
  // phones: a ring of light runs out from the finger through whatever the lights are forming
  tr = uTouch.w > 0.0 ? exp(-pow((length(pos.xy - uTouch.xy) - uTouch.z) / (0.05 + uTouch.z * 0.12), 2.0)) * uTouch.w : 0.0;
  pos.z += tr * (0.2 + uTouch.z * 0.06) * uMotion;
  // the skyline under the pointer: the towers there grow, and a ripple of height runs out through the city round them
  if (onFab > 0.0 && uMouse.z > 0.0) {
    vec4 c0 = uPV * vec4(pos, 1.0);
    vec2 sd0 = (c0.xy / c0.w + uOff - uCursor.xy) * vec2(uCursor.z, 1.0);
    float d0 = length(sd0);
    rise = uMouse.z * onFab * uMotion * (exp(-d0 * d0 / 0.012) * 0.9 + exp(-d0 * d0 / 0.08) * 0.3 * (0.5 + 0.5 * sin(d0 * 70.0 - uTime * 4.0)));
    pos.z *= 1.0 + rise * 1.4;
  }
  // the pointer's wake: where it passed over the map, the lights flare and fade
  for (int k = 0; k < 8; k++) {
    if (float(k) >= uTrailN) break;
    vec4 T = uTrail[k];
    vec2 d = pos.xy - T.xy;
    wake += T.w * exp(-dot(d, d) / (uLens.x * 0.35)) * max(0.0, 1.0 - T.z / 1.2);
  }
  wake *= onMap;
#endif

  vec4 hi = texelFetch(uHi, ivec2(int(aMuni + 0.5), 0), 0) * onMap;
  float hiAmt = max(max(hi.r, hi.g), hi.b);
  // The place found, in its municipality, in its prefecture: a ping runs out from the place through the municipality's
  // towns, then on, fainter, through the prefecture's, and stops at their borders, so the levels of the address show.
  float fd = length(pos.xy - uFocus.xy);
  float fs = max(uFocus.z, 0.06);                          // close in, the place's glow and its ping shrink with the view
#ifdef STILL
  float wave = 0.0;
#else
  float wave = uFocus.w * exp(-pow((fd - uPulse * 0.4 * fs) / (0.035 * fs), 2.0)) * max(0.0, 1.0 - uPulse / 4.2) * (hi.r + hi.a * 0.5 * (1.0 - hi.r));
#endif
  float near = uFocus.w * exp(-fd * fd / (0.0009 * fs * fs)) * onMap * (1.0 + uEmph.z * 1.6);
  // the municipality under the pointer lights up whole, so its extent shows; the one it left fades
  float hov = ((abs(aMuni - uHov.x) < 0.5 ? uHov.y : 0.0) + (abs(aMuni - uHov.z) < 0.5 ? uHov.w : 0.0)) * onMap;
  // a part of the address pointed at in the result lights its place on the map, and the rest steps back
  float emIn = max(hi.a * uEmph.x, hi.r * uEmph.y);
  float emOn = max(uEmph.x, uEmph.y) * onMap;

  // Kyoto: an address read the Kyoto way. Its street lights from the crossing outward, the crossing street more faintly,
  // and a light runs from the crossing the way the address says, to the town.
  float kyHi = 0.0;
  if (onKyo > 0.001 && uKyoA.y + uKyoA.w + uCometT.y + uKyoB.x > 0.001) {
    vec2 q = pos.xy;
    float kw = 7.0 * uKyo.z, kw2 = kw * kw, run = length(q - uComet.xy);
    float dA = segD(q, uStA), dB = segD(q, uStB);
    kyHi += uKyoA.y * exp(-dA * dA / kw2) * (smoothstep(uKyoA.x, uKyoA.x * 0.6, run) * 0.75 + exp(-pow((run - uKyoA.x) / (2.0 * kw), 2.0)) * 1.3);
    kyHi += uKyoA.w * exp(-dB * dB / kw2) * (smoothstep(uKyoA.z, uKyoA.z * 0.6, run) * 0.4 + exp(-pow((run - uKyoA.z) / (2.0 * kw), 2.0)) * 0.7);
    vec2 cd = uComet.zw - uComet.xy;
    float cs = clamp(dot(q - uComet.xy, cd) / max(dot(cd, cd), 1e-9), 0.0, 1.0);
    vec2 cq = q - uComet.xy - cd * cs, hq = q - uComet.xy - cd * uCometT.x;
    float trail = exp(-dot(cq, cq) / kw2) * step(cs, uCometT.x) * cs / max(uCometT.x, 1e-3);
    kyHi += uCometT.y * (exp(-dot(hq, hq) / (kw2 * 2.2)) * 2.4 + trail * 1.3);
    // the town: both sides of its stretch of street, as a Kyoto town is (両側町)
    kyHi += uKyoB.x * smoothstep(uKyoB.y, uKyoB.y * 0.4, segD(q, uTown)) * (0.55 + 0.25 * sin(uTime * 1.7 + r.x * 6.0));
    kyHi *= onKyo;
  }

  vec4 clip = uPV * vec4(pos, 1.0);
  clip.xy += uOff * clip.w;
  // Over the city the pointer is a loupe: light from behind it is bent outward into a ring that travels with it, the
  // streets inside magnified (the lens equation, on screen). As its touch fades, everything returns to where it was.
  float lensRing = 0.0;
#ifndef STILL
  float lensOn = onSea * uMouse.z * uMotion;
  if (lensOn > 0.001) {
    vec2 sd = (clip.xy / clip.w - uCursor.xy) * vec2(uCursor.z, 1.0);
    float bb = length(sd), E = 0.12 * lensOn;
    float th = 0.5 * (bb + sqrt(bb * bb + 4.0 * E * E));
    clip.xy = (uCursor.xy + (sd / max(bb, 1e-5)) * th / vec2(uCursor.z, 1.0)) * clip.w;
    lensRing = exp(-pow((th - E) / (0.2 * E + 1e-4), 2.0)) * lensOn;
  }
#endif
  gl_Position = clip;

  float tw = 0.72 + 0.28 * sin(t * (0.5 + r.z * 2.2) + r.x * 40.0);
  float wat = max(0.0, -tag.y) * onKyo;                      // Kyoto's river
  tw += wat * 0.5 * sin(t * 5.0 + r.x * 90.0);
  float base = mix(0.42, 0.26, uHiOn * onMap) * tw * (1.0 + onFab * 0.6) * (1.0 - 0.55 * emOn * (1.0 - emIn));
  // in the skyline, windows go dark and light again now and then
  base *= 1.0 - onFab * 0.45 * step(0.62, fract(r.x * 53.0 + floor(t * 0.05 + r.z * 9.0) * 0.618));
  base *= 1.0 - onFab * (0.35 - 0.35 / (1.0 + aWord.x * 1.5));
  // in Kyoto the windows sit back from the streets, until the view comes down among them and the city stands up
  base *= 1.0 - onKyo * (aKyo.w > 15.5 && aKyo.w < 31.5 ? mix(0.45, 0.08, smoothstep(1.4, 3.0, uKyo.w)) : 0.0);
  vec3 col = mix(vec3(0.05, 0.42, 0.29), vec3(0.42, 1.0, 0.77), r.z * r.z) * base;
  col = mix(col, vec3(0.10, 0.62, 0.66) * base * 1.5, min(1.0, wat * 1.4));
  col += hi.a * (1.0 - hi.r) * vec3(0.16, 0.62, 0.46) * 0.2;                      // its prefecture, faintly
  col += hi.r * vec3(0.30, 1.00, 0.72) * (1.2 + 0.25 * sin(uTime * 1.6 + r.x * 0.8));   // the place found breathes
  col += hi.g * vec3(1.00, 0.62, 0.18) * 1.45;
  col += hi.b * vec3(1.00, 0.30, 0.22) * 1.45;
  col += emIn * vec3(0.35, 1.00, 0.78) * 0.9;
  col += (wave * 1.2 + near * 0.5) * vec3(0.40, 1.0, 0.78);
  col += hov * vec3(0.30, 0.95, 0.72) * 0.5;
  col += lens * vec3(0.35, 0.95, 0.70) * 0.9;
  col += onFab * vec3(0.40, 1.00, 0.80) * (smoothstep(0.3, 2.4, pos.z) * 0.4 + rise * 0.6);   // the towers' tops burn
  float street = tag.x * (onSea * uStreets + onFab);
  col += street * vec3(0.50, 1.00, 0.84) * 0.85;                                 // avenues, traffic, rooftops
  float blink = step(0.5, tag.y) * onFab * pow(max(0.0, sin(uTime * 2.3 + (tag.y - 1.0) * 7.0)), 18.0);
  col += blink * vec3(1.00, 0.26, 0.18) * 3.2;                                    // aviation lights on the tallest
  col += lensRing * vec3(0.55, 1.00, 0.86) * 2.4;
  col += ping * vec3(0.55, 1.00, 0.82) + pingA * vec3(1.00, 0.72, 0.32) + rain * vec3(0.40, 0.95, 0.80) * 2.0 + spore * vec3(0.45, 1.00, 0.80) * 0.7;
  col += sel * vec3(0.62, 1.00, 0.86) * 1.7;
  col += tr * vec3(0.55, 1.00, 0.85) * 1.3;
  col += (kyHi * 1.4 + kp * 1.3) * vec3(0.55, 1.00, 0.86);
  col += (wake * 0.8 + max(rip, 0.0) * 0.2) * vec3(0.50, 1.00, 0.84);
  col *= mix(1.0, uStreets, onSea * step(0.9, tag.x));                           // the traffic itself, as loud
  // Kyoto's traffic in its own colours, warm headlights coming and red tail lights going; and the beam over the town
  float car = onKyo * step(1.5, tag.y) * step(tag.y, 3.5), beam = onKyo * step(4.5, tag.y);
  col = mix(col, mix(vec3(1.0, 0.84, 0.62), vec3(1.0, 0.2, 0.13), step(2.5, tag.y)) * (base * 0.8 + street * 0.95), car);
  col = mix(col, vec3(0.62, 1.0, 0.88) * uKyoB.z * tag.x * 0.85, beam);
  col = mix(col, vec3(dot(col, vec3(0.33)) * 1.6, col.g * 0.25, col.b * 0.2), uAlarm * 0.85);
  col *= uGain * uIntro;
  col *= 1.0 - smoothstep(uFog.x, uFog.y, clip.w) * 0.6;    // far lights sink into haze
  vCol = col;
  float zf = pow(20.0 / max(clip.w, 0.5), 0.35);          // points grow slowly as the camera comes closer
  float size = uSize * (1.0 + hiAmt * 1.1 + near * 0.9 + lens * 0.9 + wave * 1.4 + (ping + pingA) * 1.4 + rain * 0.9 + spore * 0.6 + sel * 2.4 + tr * 1.3 + wake * 0.8 + lensRing * 1.4 + hov * 0.4 + emIn * 0.6 + street * 0.5 + blink * 1.2 + kyHi * 1.1 + kp * 1.1) * mix(zf, min(zf, 1.3), beam) * (1.0 - beam * 0.35) * mix(1.0, 0.75 + 0.45 * fract(r.y * 41.0), onFab);
  gl_PointSize = clamp(size * uDpr, 1.0, 9.0 * uDpr);
}`;

// ---------------------------------------------------------------- the light pipeline
const VS_POST = `#version 300 es
out vec2 v;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
// a quarter-size copy that keeps only what is lit (or everything, for the second step down)
const FS_DOWN = `#version 300 es
precision highp float;
in vec2 v;
uniform sampler2D uTex;
uniform vec2 uTexel, uKnee;
out vec4 o;
void main() {
  vec3 c = (texture(uTex, v + uTexel * vec2(-1.0, -1.0)).rgb + texture(uTex, v + uTexel * vec2(1.0, -1.0)).rgb
          + texture(uTex, v + uTexel * vec2(-1.0, 1.0)).rgb + texture(uTex, v + uTexel * vec2(1.0, 1.0)).rgb) * 0.25;
  float l = max(c.r, max(c.g, c.b));
  o = vec4(c * (uKnee.x < 0.0 ? 1.0 : smoothstep(uKnee.x, uKnee.y, l)), 1.0);
}`;
const FS_BLUR = `#version 300 es
precision highp float;
in vec2 v;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 o;
void main() {
  vec3 c = texture(uTex, v).rgb * 0.227027;
  c += (texture(uTex, v + uDir * 1.3846).rgb + texture(uTex, v - uDir * 1.3846).rgb) * 0.316216;
  c += (texture(uTex, v + uDir * 3.2308).rgb + texture(uTex, v - uDir * 3.2308).rgb) * 0.070270;
  o = vec4(c, 1.0);
}`;
// the lights, their glow and their halo, compressed by a filmic curve and gathered toward the middle, over the page's dark
const FS_COMP = `#version 300 es
precision highp float;
in vec2 v;
uniform sampler2D uScene, uB1, uB2;
uniform float uBloom;
uniform vec3 uBg;
out vec4 o;
void main() {
  vec3 light = texture(uScene, v).rgb + (texture(uB1, v).rgb * 0.8 + texture(uB2, v).rgb * 1.25) * uBloom;
  light = vec3(1.0) - exp(-light * 1.3);
  vec2 q = v - 0.5;
  light *= 1.0 - dot(q, q) * 0.6;
  o = vec4(uBg + light, 1.0);
}`;

const FS = `#version 300 es
precision mediump float;
in vec3 vCol;
out vec4 o;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float d = dot(c, c);
  if (d > 1.0) discard;
  o = vec4(vCol * exp(-d * 2.6), 1.0);
}`;

// ---------------------------------------------------------------- the borders
// Where one municipality's towns give way to another's (the edges of the towns' Voronoi cells, from the same town list),
// drawn as fine lines of light on the ground: each piece a thin strip facing the screen, brightest along its middle.
// A border of the place found shows in jade, of the places it could be in amber, of the one under the pointer faintly;
// near the pointer the lines lift with the lens like the lights round them.
const VS_LINE = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;    // which end of the piece, which side of it
layout(location = 1) in vec4 aSeg;       // its two ends on the ground
layout(location = 2) in vec2 aMunis;     // the municipalities either side
uniform mat4 uPV;
uniform vec2 uOff, uView, uFog;
uniform float uAlpha, uWidth, uFade, uMotion, uAlarm;
uniform vec3 uTint, uMouse, uLens, uEmph;
uniform vec4 uHov;
uniform sampler2D uHi;
out vec3 vCol;
out float vSide;
vec4 place(vec2 g) {
  vec2 dm = g - uMouse.xy;
  float lens = uMouse.z * exp(-dot(dm, dm) / uLens.x) * uMotion;
  vec4 c = uPV * vec4(g + normalize(dm + 1e-5) * lens * uLens.z, lens * uLens.y, 1.0);
  c.xy += uOff * c.w;
  return c;
}
void main() {
  vec4 a = place(aSeg.xy), b = place(aSeg.zw);
  vSide = aCorner.y;
  if (a.w < 0.05 || b.w < 0.05) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vCol = vec3(0.0); return; }
  // a border between what is lit and what is not: the outline of the place found, its candidates, its prefecture
  vec4 edge = abs(texelFetch(uHi, ivec2(int(aMunis.x + 0.5), 0), 0) - texelFetch(uHi, ivec2(int(aMunis.y + 0.5), 0), 0));
  float lit = edge.r * (1.0 + uEmph.y * 1.3);
  float ctx = edge.a * (0.4 + uEmph.x * 1.6);
  float hov = (abs(aMunis.x - uHov.x) < 0.5 || abs(aMunis.y - uHov.x) < 0.5 ? uHov.y : 0.0)
            + (abs(aMunis.x - uHov.z) < 0.5 || abs(aMunis.y - uHov.z) < 0.5 ? uHov.w : 0.0);
  float w = uWidth * (1.0 + lit * 1.1 + max(edge.g, edge.b) * 0.5 + hov * 0.6 + ctx * 0.3);
  vec2 d = (b.xy / b.w - a.xy / a.w) * uView;
  vec2 dir = dot(d, d) > 1e-10 ? normalize(d) : vec2(1.0, 0.0);
  vec4 p = mix(a, b, aCorner.x);
  p.xy += vec2(-dir.y, dir.x) * aCorner.y * w * 2.0 / uView * p.w;
  gl_Position = p;
  // (the candidates' outlines keep their line when many share the light, so the places still read)
  vec3 col = uTint * uAlpha + vec3(0.32, 1.00, 0.74) * (lit * 2.0 + hov * 0.8 + ctx * 0.6)
           + vec3(1.00, 0.62, 0.18) * sqrt(edge.g) * 1.1 + vec3(1.00, 0.30, 0.22) * sqrt(edge.b) * 1.1;
  col = mix(col, vec3(dot(col, vec3(0.33)) * 1.6, col.g * 0.25, col.b * 0.2), uAlarm * 0.85);
  vCol = col * uFade * (1.0 - smoothstep(uFog.x, uFog.y, p.w) * 0.6);
}`;
const FS_LINE = `#version 300 es
precision mediump float;
in vec3 vCol;
in float vSide;
out vec4 o;
void main() { o = vec4(vCol * exp(-vSide * vSide * 4.5), 1.0); }`;

// ------------------------------------------------------------------------------------------------ field
// a software renderer's budget: the canvas's pixels and the lights drawn
const SOFT_PIXELS = 400000, SOFT_POINTS = 60000, SOFT_GAP = 160;   // and at most a frame each SOFT_GAP ms
// a moment for the page between two long pieces of work: the browser's own yield where it has one, else a new task
const pause = () => (globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise((r) => setTimeout(r, 0)));
function softRenderer(gl) {
  try {
    let r = String(gl.getParameter(gl.RENDERER));
    if (/^webkit webgl$/i.test(r)) {                         // Chrome names the renderer only through this extension
      const x = gl.getExtension("WEBGL_debug_renderer_info");
      if (x) r = String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL));
    }
    return /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render/i.test(r);
  } catch { return false; }
}

export class Field extends EventTarget {
  constructor(canvas, { reducedMotion = false, soft } = {}) {
    super();
    this.canvas = canvas;
    this.motion = reducedMotion ? 0 : 1;
    this.ready = false;
    this.count = 0;
    this.drawCount = 0;
    this.time = 0;
    this.form = { from: FORM.NEBULA, to: FORM.NEBULA, prog: 1, start: 0, dur: 1, stagger: 0.6, next: null };
    this.cam = { tx: 0, ty: 1.5, dist: 40, pitch: 0.5, yaw: 0, offX: 0, offY: 0 };
    this.camTgt = { ...this.cam };
    this.gain = 1; this.gainTgt = 1;
    this.intro = 0;
    this.hiOn = 0; this.hiOnTgt = 0;
    this.hiCur = new Float32Array(HI_W * 4); this.hiTgt = new Float32Array(HI_W * 4); this.hiBytes = new Uint8Array(HI_W * 4);
    this.hiDirty = true;
    this.focus = null; this.focusStr = 0; this.focusT = 0;
    this.alarm = 0;
    this.mouse = { x: 0, y: 0, on: false, wx: 0, wy: 0, vx: 0, vy: 0, sx: 0, sy: 0, svx: 0, svy: 0, str: 0, ez: 0 };
    this.scene = null;
    this.amb = [0, 0, 0, 0]; this.drops = []; this.dropAt = 0; this.dropBuf = new Float32Array(48); this.noise = 0;
    this.sel = -1; this.selShown = -1; this.selStr = 0;
    this.tilt = { x: 0, y: 0, tx: 0, ty: 0 }; this.touchFx = null;
    this.fullDist = 0; this.lensScale = 1;
    this.trail = []; this.trailBuf = new Float32Array(32);
    this.hov = { a: -1, as: 0, b: -1, bs: 0 };              // the municipality under the pointer, and the one it left
    this.emph = [0, 0, 0]; this.emphTgt = [0, 0, 0];         // a part of the address pointed at: prefecture, municipality, place
    this.borders = new Map(); this.borderLoading = new Map(); this.bordersOn = 0;
    this.frameTimes = [];
    this.gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, premultipliedAlpha: false, powerPreference: "high-performance" });
    if (!this.gl) throw new Error("no webgl2");
    // A software renderer (no graphics chip: a virtual machine, a card the browser has set aside, a headless browser)
    // draws every light on the processor, and sixty frames a second of that would hold the whole page up. There the
    // map is still: fewer lights at a lower resolution, no slow life, every change made at once, and a frame drawn only
    // when something in it has changed. Anywhere else nothing here applies.
    this.soft = soft ?? softRenderer(this.gl);
    if (this.soft) { this.motion = 0; this.postOff = true; }   // and without the glow, which is five more passes
    this.dirty = true; this.sceneId = 0; this.lastKey = null; this.drawnAt = -1e9;
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener("webglcontextrestored", () => {
      this.lost = false; this.dirty = true; this.warmed = false; this.initGL(); if (this.geo) this.upload();
      this.post = null; this.postProg = null;
      for (const L of this.borders.values()) L.vao = null;    // drawn again from what is already here
    });
    this.initGL();
    this.resize();
    addEventListener("resize", () => this.resize());
  }

  initGL() {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    // a still map compiles without what only moves (a third of the shader: quicker to build and to run in software)
    const vs = this.soft ? VS.replace("\n", "\n#define STILL 1\n") : VS;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    this.prog = prog;
    this.u = {};
    for (const n of ["uPV", "uOff", "uTime", "uMotion", "uProg", "uStagger", "uSize", "uDpr", "uGain", "uHiOn", "uPulse", "uAlarm", "uIntro",
      "uFrom", "uTo", "uMouse", "uCursor", "uFog", "uNoise", "uTrail", "uTrailN", "uLens", "uFocus", "uHi", "uAmb", "uDrops", "uSel", "uTouch", "uHov", "uEmph", "uStreets",
      "uKyo", "uStA", "uStB", "uKyoA", "uComet", "uCometT", "uTown", "uKyoB"]) this.u[n] = gl.getUniformLocation(prog, n);
    this.vao = gl.createVertexArray();
    this.hiTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.hiTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, HI_W, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.hiBytes);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.hiDirty = true;
    // the borders: a strip of four corners, repeated once for every piece of border
    try {
      const lp = gl.createProgram();
      gl.attachShader(lp, sh(gl.VERTEX_SHADER, VS_LINE)); gl.attachShader(lp, sh(gl.FRAGMENT_SHADER, FS_LINE));
      gl.linkProgram(lp);
      if (!gl.getProgramParameter(lp, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(lp));
      this.lineProg = lp;
      this.lu = {};
      for (const n of ["uPV", "uOff", "uView", "uFog", "uAlpha", "uWidth", "uFade", "uMotion", "uAlarm", "uTint", "uMouse", "uLens", "uEmph", "uHov", "uHi"]) this.lu[n] = gl.getUniformLocation(lp, n);
      this.cornerBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    } catch { this.lineProg = null; }                         // the map is still the map without them
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    if (w === this.W && h === this.H) return;
    const dpr = this.soft ? Math.min(window.devicePixelRatio || 1, 1, Math.sqrt(SOFT_PIXELS / (w * h)))
      : Math.min(window.devicePixelRatio || 1, w < 760 ? 2 : 1.75);
    this.dpr = dpr;
    this.W = w; this.H = h;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.aspect = w / h;
    this.fitCache = new Map();
  }

  // ---------------------------------------------------------------- data
  async load(url, pending) {                                 // pending: the fetch of url, already under way
    const data = await (await (pending || fetch(url))).json();
    // what follows is done in pieces, each a task of its own, so that the page can answer between them: in one piece,
    // on a phone, it held the page up for the best part of half a second
    await pause();
    const { munis, points, quant } = data;
    const n = points.length / 2;
    const order = new Uint32Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    let seed = 20261129;                                     // fixed shuffle: any prefix is an even sample
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
    const lat = new Float32Array(n), lon = new Float32Array(n), mu = new Float32Array(n);
    let k = 0, a = 0, b = 0;
    const firstK = new Int32Array(munis.length);                 // where each municipality's towns begin, in file order
    for (let m = 0; m < munis.length; m++) {
      firstK[m] = k;
      for (let j = 0; j < munis[m][7]; j++, k++) {
        a += points[2 * k]; b += points[2 * k + 1];
        const o = order[k];
        lon[o] = a * quant; lat[o] = b * quant; mu[o] = m;
      }
    }
    await pause();
    this.lat = lat; this.lon = lon; this.muniOf = mu;
    this.order = order; this.firstK = firstK;
    // the towns' names arrive a prefecture at a time, when the map needs them
    this.tName = new Array(n); this.tEn = new Array(n); this.tChome = new Uint8Array(n);
    this.namesBase = url.replace(/[^/]*$/, "names"); this.namesLoading = new Map();
    this.bordersBase = url.replace(/[^/]*$/, "borders");
    this.geo = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const w = geoToWorld(lat[i], lon[i]); this.geo[2 * i] = w[0]; this.geo[2 * i + 1] = w[1]; }
    this.count = n;
    this.drawCount = this.soft ? Math.min(n, SOFT_POINTS) : n;   // the shuffle makes the first of them an even sample
    this.munis = munis.map((m, i) => ({ i, code: m[0], pref: m[1], name: m[2], romaji: m[3], prefRomaji: m[4], lat: m[5], lon: m[6], count: m[7], parent: m[8], type: m[9] }));
    this.byCode = new Map(this.munis.map((m) => [m.code, m]));
    this.children = new Map();
    for (const m of this.munis) if (m.parent >= 0) {
      if (!this.children.has(m.parent)) this.children.set(m.parent, []);
      this.children.get(m.parent).push(m.i);
    }
    await pause();
    this.word = new Float32Array(n * 2);
    this.buildGrid();
    await pause();
    // each town's height in the footer's skyline: how crowded its place is (the towns in its grid cell and the cells
    // round it), so cities rise as wholes and the countryside stays low
    const cnt = (cx, cy) => this.grid.get(cx * 100003 + cy)?.length || 0, hOf = new Map();
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(this.geo[2 * i] / this.cell), cy = Math.floor(this.geo[2 * i + 1] / this.cell), key = cx * 100003 + cy;
      let h = hOf.get(key);
      if (h === undefined) {
        let sum = 0;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) sum += cnt(cx + dx, cy + dy) * (dx ? 1 : 2) * (dy ? 1 : 2);
        hOf.set(key, (h = Math.sqrt(sum / 16) * 0.16));
      }
      this.word[2 * i] = h;
    }
    this.upload();
    this.fitCache = new Map();
    this.ready = true;
    this.loadBorders("pref"); this.loadBorders("muni");
    this.dispatchEvent(new Event("ready"));
  }

  upload() {
    const gl = this.gl;
    this.dirty = true;
    gl.bindVertexArray(this.vao);
    const g = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, g); gl.bufferData(gl.ARRAY_BUFFER, this.geo, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const m = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m); gl.bufferData(gl.ARRAY_BUFFER, this.muniOf, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
    this.wordBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.wordBuf); gl.bufferData(gl.ARRAY_BUFFER, this.word, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    this.uploadKyoto();
    gl.bindVertexArray(null);
  }
  uploadKyoto() {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    if (this.kyo) {
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, this.kyo.pos, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.SHORT, false, 0, 0);
    } else { gl.disableVertexAttribArray(3); gl.vertexAttrib4f(3, 0, 0, 0, 0); }
    gl.bindVertexArray(null);
    this.dirty = true;
  }
  // The phone's Kyoto (kyoto.js): a light's place in the real city for every light, the middle of what the scene
  // shows (metres east and north), how many metres a unit of the scene is, and how much taller than true it stands
  setKyoto(k) {
    this.kyo = { ...k, hi: null };
    if (this.ready) this.uploadKyoto();
  }
  kyoWorld(x, y) { const k = this.kyo; return [(x - k.cx) / k.m, (y - k.cy) / k.m]; }
  // a ring where an address is found in Kyoto (metres)
  kyoPing(x, y) { const [wx, wy] = this.kyoWorld(x, y); this.drops.push({ x: wx, y: wy, t0: this.time, life: 2.6, w: 3 }); }

  buildGrid() {
    const cell = 0.06, grid = new Map();
    for (let i = 0; i < this.count; i++) {
      const key = Math.floor(this.geo[2 * i] / cell) * 100003 + Math.floor(this.geo[2 * i + 1] / cell);
      let list = grid.get(key);
      if (!list) grid.set(key, (list = []));
      list.push(i);
    }
    this.grid = grid; this.cell = cell;
  }

  nearest(wx, wy, maxDist = 0.5) {
    const c = this.cell, cx = Math.floor(wx / c), cy = Math.floor(wy / c);
    let best = -1, bd = maxDist * maxDist;
    const reach = Math.ceil(maxDist / c);
    for (let r = 0; r <= reach; r++) {
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const list = this.grid.get((cx + dx) * 100003 + (cy + dy));
        if (!list) continue;
        for (const i of list) {
          if (i >= this.drawCount) continue;                       // only lights that are drawn
          const ddx = this.geo[2 * i] - wx, ddy = this.geo[2 * i + 1] - wy, d = ddx * ddx + ddy * ddy;
          if (d < bd) { bd = d; best = i; }
        }
      }
      if (best >= 0 && r >= 1 && (r * c) * (r * c) > bd) break;
    }
    return best;
  }

  // ---------------------------------------------------------------- scenes and camera
  setForm(to, { dur = 1.7, stagger = 0.55 } = {}) {
    const f = this.form;
    if (!this.motion) { f.from = f.to = to; f.prog = 1; return; }
    if (f.to === to && f.next === null) return;
    if (f.prog < 1) { f.next = { to, dur, stagger }; return; }
    Object.assign(f, { from: f.to, to, prog: 0, start: this.time, dur, stagger, next: null });
  }

  beginIntro() {
    const to = this.scene?.form ?? FORM.MAP;
    this.form = { from: to, to, prog: 1, start: 0, dur: 1, stagger: 0.6, next: null };
    this.introDone = true;
    this.settle(1.8);
  }
  // the towns are scattered a little and settle exactly where they lie, as an address does when it is cleaned
  settle(sec = 2.2) { if (this.motion) { this.noise = 1; this.noiseDur = sec; } }

  // window: a DOM element whose visible part frames the map; fit: half-extents of the content in world units
  setScene(scene) {
    this.scene = scene; this.sceneId++;
    if (scene.form !== undefined) this.setForm(scene.form);
    this.gainTgt = scene.gain ?? 1;
  }

  windowRect() {
    const el = this.scene && this.scene.window;
    const vw = innerWidth, vh = innerHeight;
    if (!el) return { x: 0, y: 0, w: vw, h: vh };
    const r = el.getBoundingClientRect();
    if (this.scene.fullWindow && r.width > 0 && r.height > 0) return { x: r.left, y: r.top, w: r.width, h: r.height };
    const x0 = Math.max(0, r.left), y0 = Math.max(0, r.top), x1 = Math.min(vw, r.right), y1 = Math.min(vh, r.bottom);
    if (x1 - x0 < 120 || y1 - y0 < 120) return { x: 0, y: 0, w: vw, h: vh };
    const inset = typeof this.scene.inset === "function" ? this.scene.inset() : 0;   // e.g. the map key
    const h = inset > 0 && y1 - y0 - inset >= 180 ? y1 - y0 - inset : y1 - y0;
    return { x: x0, y: y0, w: x1 - x0, h };
  }

  // half-extents of all points, in the camera's rotated frame (robust to the remote islands)
  japanExtents(yaw) {
    const key = Math.round(yaw * 100);
    if (this.fitCache.has(key)) return this.fitCache.get(key);
    const c = Math.cos(-yaw), s = Math.sin(-yaw), xs = [], ys = [];
    for (let i = 0; i < this.count; i += 7) {
      const x = this.geo[2 * i], y = this.geo[2 * i + 1];
      xs.push(x * c - y * s); ys.push(x * s + y * c);
    }
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
    const q = (arr, p) => arr[Math.floor(p * (arr.length - 1))];
    const x0 = q(xs, 0.004), x1 = q(xs, 0.996), y0 = q(ys, 0.006), y1 = q(ys, 0.997);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const out = { cx: cx * Math.cos(yaw) - cy * Math.sin(yaw), cy: cx * Math.sin(yaw) + cy * Math.cos(yaw), hx: (x1 - x0) / 2, hy: (y1 - y0) / 2, rotated: true };
    this.fitCache.set(key, out);
    return out;
  }

  updateCameraTarget() {
    const sc = this.scene;
    if (!sc || !this.ready) return;
    const win = this.windowRect();
    const fov = 0.62;
    const t = this.camTgt;
    t.pitch = sc.pitch ?? 0.6;
    t.yaw = typeof sc.yaw === "function" ? sc.yaw(this.aspect) : (sc.yaw ?? 0);
    t.offX = ((win.x + win.w / 2) / this.W) * 2 - 1;
    t.offY = 1 - ((win.y + win.h / 2) / this.H) * 2 - (sc.drop || 0) * (win.h / this.H) * 2;
    let fit = sc.fit;
    if (typeof fit === "function") fit = fit();
    if (fit === "japan" || !fit) {
      const e = this.japanExtents(t.yaw);
      fit = e;
    }
    if (sc.dist) {
      t.tx = fit.cx ?? 0; t.ty = fit.cy ?? 0; t.dist = sc.dist;
      this.fullDist = 0;
      return;
    }
    // rotate the content box into the camera frame, then fit it inside the window
    const c = Math.cos(-t.yaw), s = Math.sin(-t.yaw);
    const hx = fit.rotated ? fit.hx : Math.abs(fit.hx * c) + Math.abs(fit.hy * s);
    const hy = fit.rotated ? fit.hy : Math.abs(fit.hx * s) + Math.abs(fit.hy * c);
    const tanH = Math.tan(fov / 2);
    const unitsPerPxAt1 = (2 * tanH) / this.H;               // world units per pixel at distance 1
    const margin = sc.margin ?? 1.12;
    const needX = (2 * hx * margin) / (win.w * unitsPerPxAt1);
    const needY = (2 * hy * Math.cos(t.pitch) * margin) / (win.h * unitsPerPxAt1);
    t.dist = Math.min(Math.max(needX, needY, sc.minDist ?? 1.2), 90);
    t.tx = fit.cx; t.ty = fit.cy;
    // how far the camera would stand to show all of Japan in this window: the pointer's lens keeps the size it has there
    const ej = this.japanExtents(t.yaw);
    this.fullDist = Math.min(Math.max((2 * ej.hx * margin) / (win.w * unitsPerPxAt1), (2 * ej.hy * Math.cos(t.pitch) * margin) / (win.h * unitsPerPxAt1), 1.2), 90);
  }

  matrices(cam) {
    const fov = 0.62;
    const P = perspective(fov, this.aspect, 0.05, 300);
    let V = translate(0, 0, -cam.dist);
    V = mul(V, rotX(-cam.pitch));
    V = mul(V, rotZ(-cam.yaw));
    V = mul(V, translate(-cam.tx, -cam.ty, 0));
    return mul(P, V);
  }

  project(lat, lon) {
    if (!this.PV) return null;
    const [wx, wy] = geoToWorld(lat, lon);
    const [x, y, , w] = xform(this.PV, wx, wy, 0, 1);
    if (w <= 0.01) return null;
    const nx = x / w + this.cam.offX, ny = y / w + this.cam.offY;
    return { x: (nx + 1) / 2 * this.W, y: (1 - ny) / 2 * this.H, w };
  }

  unproject(sx, sy) {
    if (!this.PV) return null;
    const inv = invert(this.PV);
    if (!inv) return null;
    const nx = (sx / this.W) * 2 - 1 - this.cam.offX, ny = 1 - (sy / this.H) * 2 - this.cam.offY;
    const a = xform(inv, nx, ny, -1, 1), b = xform(inv, nx, ny, 1, 1);
    const p0 = [a[0] / a[3], a[1] / a[3], a[2] / a[3]], p1 = [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
    const dz = p1[2] - p0[2];
    if (Math.abs(dz) < 1e-6) return null;
    const t = -p0[2] / dz;
    if (t < 0) return null;
    return [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
  }

  viewScale(sx, sy) {
    const a = this.unproject(sx, sy), b = this.unproject(sx + 40, sy);
    return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) / 40 : null;
  }

  // ---------------------------------------------------------------- interaction
  setPointer(x, y, on) { this.mouse.x = x; this.mouse.y = y; this.mouse.on = on; }

  pick(x, y) {
    if (!this.ready || this.form.to !== FORM.MAP || this.form.prog < 1) return null;   // once the lights have settled
    const w = this.unproject(x, y);
    if (!w) return null;
    const i = this.nearest(w[0], w[1], Math.max(0.03, this.cam.dist * 0.012));
    if (i < 0) return null;
    return { i, lat: this.lat[i], lon: this.lon[i], muni: this.munis[this.muniOf[i]] };
  }

  // where light i lies on the map, and where it is drawn right now: breathing, and lifted by the pointer's lens
  restScreen(i) { return this.toScreen(this.geo[2 * i], this.geo[2 * i + 1], 0); }
  litScreen(i) {
    const mo = this.motion, m = this.mouse, t = this.clock * mo;
    const gx = this.geo[2 * i], gy = this.geo[2 * i + 1];
    let z = (Math.sin(gx * 1.7 + t * 0.6 + rnd01(i * 3) * 6.28) + Math.sin(gy * 1.3 - t * 0.5 + rnd01(i * 3 + 2) * 6.28)) * 0.035;
    const dx = gx - m.wx + 1e-5, dy = gy - m.wy + 1e-5, n = Math.hypot(dx, dy);
    const L = this.lensScale;
    const lens = m.ez * (mo ? 1 : 0) * Math.exp(-((gx - m.wx) ** 2 + (gy - m.wy) ** 2) / (LENS_R2 * L * L));
    z += lens * LENS_LIFT * L * mo;
    return this.toScreen(gx + (dx / n) * lens * LENS_PUSH * L * mo, gy + (dy / n) * lens * LENS_PUSH * L * mo, z);
  }
  toScreen(x, y, z) {
    if (!this.PV) return null;
    const [px, py, , w] = xform(this.PV, x, y, z, 1);
    if (w <= 0.01) return null;
    return { x: (px / w + this.cam.offX + 1) / 2 * this.W, y: (1 - (py / w + this.cam.offY)) / 2 * this.H };
  }
  // the municipality under the pointer (a municipality index, or -1): it lights up whole; the one it left fades
  hoverMuni(i) {
    const h = this.hov;
    if (i === h.a) return;
    h.b = h.a; h.bs = h.as; h.a = i; h.as = 0;
  }
  // a part of the address pointed at in the result ("prefecture", "city", "town"…, or null): its place lights on the map
  emphasize(level) {
    const L = level === "prefecture" ? 0 : ["county", "city", "ward"].includes(level) ? 1 : level ? 2 : -1;
    this.emphTgt = [L === 0 ? 1 : 0, L === 1 ? 1 : 0, L === 2 ? 1 : 0];
  }

  // the names of a prefecture's towns ("13" for Tokyo), fetched once
  loadNames(pref) {
    if (!pref || !this.namesBase) return Promise.resolve();
    if (this.namesLoading.has(pref)) return this.namesLoading.get(pref);
    const pr = fetch(`${this.namesBase}/${pref}.json`).then((r) => r.json()).then((d) => {
      for (const [mi, [ja, en, pairs]] of Object.entries(d.m)) {
        const k0 = this.firstK[+mi];
        for (let j = 0; j < pairs.length / 2; j++) {
          const o = this.order[k0 + j];
          this.tName[o] = ja[pairs[2 * j]]; this.tEn[o] = en[pairs[2 * j]]; this.tChome[o] = pairs[2 * j + 1];
        }
      }
      this.namesLoaded = (this.namesLoaded || 0) + 1;
    }).catch(() => { this.namesLoading.delete(pref); });
    this.namesLoading.set(pref, pr);
    return pr;
  }
  prefOf(i) { const m = this.munis?.[this.muniOf[i]]; return m ? m.code.slice(0, 2) : null; }
  // the borders between prefectures ("pref"), or between municipalities ("muni"), fetched once
  loadBorders(key) {
    if (!key || !this.bordersBase || !this.lineProg) return Promise.resolve();
    if (this.borderLoading.has(key)) return this.borderLoading.get(key);
    const pr = fetch(`${this.bordersBase}/${key}.json`).then((r) => r.json()).then((d) => {
      // lines of points (x, y stepped from the last), each with how many points it has and the municipalities either side
      const { q, v, p } = d, xy = new Float32Array(v.length);
      let x = 0, y = 0, n = 0;
      for (let k = 0; k < v.length; k += 2) { x += v[k]; y += v[k + 1]; xy[k] = x * q; xy[k + 1] = y * q; }
      for (let j = 0; j < p.length; j += 3) n += p[j] - 1;
      const inst = new Float32Array(n * 6);
      for (let j = 0, at = 0, o = 0; j < p.length; at += p[j], j += 3) {
        for (let i = 0; i < p[j] - 1; i++, o += 6) {
          const a = (at + i) * 2;
          inst[o] = xy[a]; inst[o + 1] = xy[a + 1]; inst[o + 2] = xy[a + 2]; inst[o + 3] = xy[a + 3]; inst[o + 4] = p[j + 1]; inst[o + 5] = p[j + 2];
        }
      }
      this.borders.set(key, { key, inst, n, vao: null, vis: 0 });
    }).catch(() => { this.borderLoading.delete(key); });
    this.borderLoading.set(key, pr);
    return pr;
  }
  uploadBorder(L) {
    const gl = this.gl;
    L.vao = gl.createVertexArray();
    gl.bindVertexArray(L.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 0);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, L.inst, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16); gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
  }
  // a town's name ("芝公園4丁目", or "Shibakoen 4-chome"), if its prefecture's names are here; bare skips the 丁目
  townName(i, en = false, bare = false) {
    const n = en ? this.tEn[i] : this.tName[i];
    if (!n) return null;
    const c = bare ? 0 : this.tChome[i];
    return c ? (en ? `${n} ${c}-chome` : `${n}${c}丁目`) : n;
  }

  // the light the pointer reads glows; -1 lets it go
  select(i) { this.sel = i; }
  // phones: a touch on the dark sends a ring of light out through the lights; the phone's tilt turns the view
  touchAt(sx, sy) {
    const w = this.unproject(sx, sy);
    if (w && this.motion) this.touchFx = { x: w[0], y: w[1], t0: this.time, speed: Math.max(0.6, this.cam.dist * 0.07) };
  }
  setTilt(x, y) { this.tilt.tx = x; this.tilt.ty = y; }

  muniIndexes(code) {
    const m = this.byCode.get(code);
    if (!m) return [];
    if (m.count === 0 && this.children.has(m.i)) return this.children.get(m.i);
    return [m.i];
  }

  // items: [{code, color: 'jade'|'amber'|'cinnabar', w}], and {pref} for the prefecture a place found lies in.
  // Many places lit at once share the light: each is dimmer, so together they read as so many places and not as one
  // glare (錦町 lights 93 municipalities, and at full strength their towns' light piled into a blown-out smear,
  // worst on a phone, where the same towns sit closer together).
  highlight(items) {
    this.hiTgt.fill(0);
    const chOf = (it) => (it.color === "amber" ? 1 : it.color === "cinnabar" ? 2 : 0);
    const n = [0, 0, 0];
    for (const it of items || []) if (!it.pref) n[chOf(it)]++;
    const close = this.W && this.W < 760 ? 0.8 : 1;
    const share = n.map((c) => (c > 2 ? Math.max(0.26, Math.sqrt(2.5 / c)) * close : 1));
    for (const it of items || []) {
      if (it.pref) { for (const idx of this.prefMunis(it.pref)) this.hiTgt[idx * 4 + 3] = Math.max(this.hiTgt[idx * 4 + 3], it.w ?? 1); continue; }
      const ch = chOf(it), w = (it.w ?? 1) * share[ch];
      for (const idx of this.muniIndexes(it.code)) this.hiTgt[idx * 4 + ch] = Math.max(this.hiTgt[idx * 4 + ch], w);
    }
    this.hiOnTgt = (items || []).some((it) => !it.pref) ? 1 : 0;
    this.hiDirty = true;
  }
  prefMunis(pref) {
    if (!this.prefCache) this.prefCache = new Map();
    if (!this.prefCache.has(pref)) this.prefCache.set(pref, this.munis.filter((m) => m.pref === pref).map((m) => m.i));
    return this.prefCache.get(pref);
  }

  setFocus(lat, lon) {
    if (lat == null) { this.focus = null; return; }
    this.focus = geoToWorld(lat, lon); this.focusT = this.time; this.focusStr = 1;
  }

  flash() { this.alarm = 1; }

  // ---------------------------------------------------------------- frame
  start() {
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!this.lost && !this.hold) this.frame(dt, now);      // held: no window onto the map is in view (a phone)
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  frame(dt, now) {
    const gl = this.gl;
    this.time += dt;
    const force = this.dirty || this.hiDirty;
    this.dirty = false;
    // what fades, fades at once where the map is still
    const fd = this.soft ? 10 : dt;
    // adaptive detail: draw fewer points if frames are slow
    if (this.ready && !this.soft) {
      this.frameTimes.push(dt);
      if (this.frameTimes.length > 90) {
        // judged on the median frame, so a stall (a script loading, a page layout) does not thin the map
        const med = this.frameTimes.slice().sort((a, b) => a - b)[45];
        this.frameTimes.length = 0;
        if (this.time > 4 && med > 0.026 && this.drawCount > 90000) this.drawCount = Math.floor(this.drawCount * 0.8);
        else if (med < 0.0185 && this.drawCount < this.count) this.drawCount = Math.min(this.count, Math.floor(this.drawCount * 1.25));
      }
    }
    const f = this.form;
    if (f.prog < 1 && this.ready) {
      f.prog = Math.min(1, (this.time - f.start) / f.dur);
      if (f.prog >= 1) {
        f.from = f.to;
        if (f.to === FORM.MAP) this.introDone = true;
        if (f.next) { const n = f.next; f.next = null; Object.assign(f, { from: f.to, to: n.to, prog: 0, start: this.time, dur: n.dur, stagger: n.stagger }); }
      }
    }
    this.updateCameraTarget();
    // a phone's tilt turns the view around whatever it is looking at
    this.tilt.x = damp(this.tilt.x, this.tilt.tx, 4, dt); this.tilt.y = damp(this.tilt.y, this.tilt.ty, 4, dt);
    this.camTgt.yaw += this.tilt.x * 0.34;
    this.camTgt.pitch = Math.min(1.3, Math.max(0, this.camTgt.pitch + this.tilt.y * 0.24));
    const k = this.motion ? 2.6 : 1000;
    const c = this.cam, t = this.camTgt;
    for (const key of Object.keys(t)) if (!Number.isFinite(t[key])) t[key] = 0;
    if (!Number.isFinite(c.dist + c.tx + c.ty + c.pitch + c.yaw + c.offX + c.offY)) Object.assign(c, t);
    // fly: lift the camera while the target is far away
    const sep = Math.hypot(t.tx - c.tx, t.ty - c.ty);
    const liftTo = t.dist + Math.min(sep * 1.4, 22);
    c.dist = damp(c.dist, liftTo, k * 0.9, dt);
    c.tx = damp(c.tx, t.tx, k, dt); c.ty = damp(c.ty, t.ty, k, dt);
    c.pitch = damp(c.pitch, t.pitch, k, dt); c.yaw = dampAngle(c.yaw, t.yaw, k * 0.8, dt);
    // a scene framed in a window of the page (a phone) is held fast to it, so it scrolls with the page; it glides
    // there only when it has just come in
    if (this.scene?.fullWindow && this.offLock === this.sceneId) { c.offX = t.offX; c.offY = t.offY; }
    else {
      const ko = this.scene?.fullWindow ? k * 3 : k * 1.4;
      c.offX = damp(c.offX, t.offX, ko, dt); c.offY = damp(c.offY, t.offY, ko, dt);
      if (this.scene?.fullWindow && Math.abs(c.offX - t.offX) + Math.abs(c.offY - t.offY) < 0.004) this.offLock = this.sceneId;
    }
    this.gain = damp(this.gain, this.gainTgt, 3, fd);
    this.intro = this.ready ? damp(this.intro, 1, 1.6, fd) : 0;
    this.hiOn = damp(this.hiOn, this.hiOnTgt, 4, fd);
    this.alarm = Math.max(0, this.alarm - dt * 1.3);
    if (this.hiDirty) {
      let moving = false;
      for (let i = 0; i < this.hiCur.length; i++) {
        const v = damp(this.hiCur[i], this.hiTgt[i], 5, fd);
        if (Math.abs(v - this.hiTgt[i]) > 0.003) { moving = true; this.hiCur[i] = v; } else this.hiCur[i] = this.hiTgt[i];
        this.hiBytes[i] = Math.round(Math.min(1, this.hiCur[i]) * 255);
      }
      gl.bindTexture(gl.TEXTURE_2D, this.hiTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, HI_W, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.hiBytes);
      this.hiDirty = moving;
    }
    this.PV = this.matrices(c);
    // The pointer, over the ground and on the screen, followed by a spring so what it does glides after it with some
    // weight; its touch arrives over half a second and lets go more slowly still.
    const m = this.mouse, touching = m.on && this.ready && !this.scene?.calm;
    if (touching) {
      const w = this.unproject(m.x, m.y), fresh = m.ez < 0.01;
      if (w && fresh) { m.wx = w[0]; m.wy = w[1]; m.vx = m.vy = 0; }
      else if (w) { [m.wx, m.vx] = spring(m.wx, m.vx, w[0], 9, dt); [m.wy, m.vy] = spring(m.wy, m.vy, w[1], 9, dt); }
      if (fresh) { m.sx = m.x; m.sy = m.y; m.svx = m.svy = 0; }
      else { [m.sx, m.svx] = spring(m.sx, m.svx, m.x, 10, dt); [m.sy, m.svy] = spring(m.sy, m.svy, m.y, 10, dt); }
    }
    m.str = damp(m.str, touching ? 1 : 0, touching ? 2.6 : 1.6, dt);
    m.ez = m.str * m.str * (3 - 2 * m.str);

    // each quiet part of the page has its own life: a scan over the hero's map, towns lighting up behind the
    // features, rain on the evidence's sea, spores lifting off the map behind the paper
    const want = this.scene?.amb, kinds = ["scan", "pings", "rain", "spores"];
    for (let k = 0; k < 4; k++) this.amb[k] = damp(this.amb[k], want === kinds[k] ? 1 : 0, 1.6, fd);
    if (this.ready && this.motion && f.prog >= (want === "rain" ? 0.5 : 1) && this.time > this.dropAt &&
        ((want === "pings" && f.to === FORM.MAP) || (want === "rain" && f.to === FORM.SEA))) {
      if (want === "pings") {
        const i = Math.floor(Math.random() * (this.drawCount || this.count)), tests = this.scene?.tests;
        // the evidence: test addresses landing all over Japan, most answered, some declined, none wrong
        this.drops.push({ x: this.geo[2 * i], y: this.geo[2 * i + 1], t0: this.time, life: tests ? 1.8 : 2.6, w: tests && Math.random() < 0.15 ? 2 : 1 });
        this.dropAt = this.time + (tests ? 0.1 + Math.random() * 0.22 : 0.6 + Math.random() * 1.3);
      } else {
        // an address found: a ring of light from a crossing of the streets in view
        const kx = 8 + Math.floor(Math.random() * 28), ky = 4 + Math.floor(Math.random() * 18);
        const drop = { x: ((kx + 0.5) / 44 - 0.5) * 36, y: ((ky + 0.5) / 30 - 0.5) * 24 - 3, t0: this.time, life: 4.5, kx, ky };
        this.drops.push(drop);
        if (this.onDrop) this.onDrop(drop);
        this.dropAt = this.time + 0.35 + Math.random() * 1.0;
      }
    }
    this.drops = this.drops.filter((d) => this.time - d.t0 < d.life).slice(-12);
    this.noise = Math.max(0, this.noise - dt / (this.noiseDur || 2.2));
    this.selStr = damp(this.selStr, this.sel >= 0 ? 1 : 0, 9, fd);
    if (this.sel >= 0) this.selShown = this.sel;
    if (this.touchFx && this.time - this.touchFx.t0 > 2.4) this.touchFx = null;
    // the pointer leaves a wake of light where it passes over the map
    const mm = this.mouse;
    if (mm.on && mm.ez > 0.3 && this.ready && this.motion) {
      const lt = this.trail[this.trail.length - 1];
      if (!lt || Math.hypot(mm.wx - lt.x, mm.wy - lt.y) > Math.sqrt(LENS_R2) * this.lensScale * 0.35) this.trail.push({ x: mm.wx, y: mm.wy, t0: this.time });
    }
    this.trail = this.trail.filter((q) => this.time - q.t0 < 1.2).slice(-8);
    this.trailBuf.fill(0);
    this.trail.forEach((q, k) => this.trailBuf.set([q.x, q.y, this.time - q.t0, 1], k * 4));
    // the municipality the pointer is over comes up slowly and lets go slowly; the result's parts likewise
    const hv = this.hov;
    hv.as = damp(hv.as, hv.a >= 0 ? 1 : 0, 3.2, fd); hv.bs = damp(hv.bs, 0, 2.2, fd);
    for (let k = 0; k < 3; k++) this.emph[k] = damp(this.emph[k], this.emphTgt[k], this.emphTgt[k] > this.emph[k] ? 3.4 : 2.2, fd);
    this.dropBuf.fill(0);
    this.drops.forEach((d, k) => this.dropBuf.set([d.x, d.y, this.time - d.t0, d.w || 1], k * 4));
    // the borders come in once the lights have settled on the map, and go before they leave it
    const bordersWanted = this.ready && this.scene?.borders && f.to === FORM.MAP && f.prog >= 1;
    this.bordersOn = damp(this.bordersOn, bordersWanted ? 1 - this.noise : 0, bordersWanted ? 1.8 : 4, fd);
    for (const L of this.borders.values()) L.vis = damp(L.vis, 1, 2.2, fd);   // each layer fades in as it arrives
    // closer in, the lens shrinks with the view: it lifts the lights as far on screen as it does over all of Japan
    this.lensScale = this.fullDist ? Math.min(1, Math.max(0.02, this.cam.dist / this.fullDist)) : 1;

    // where the map is still, a frame that would show what the last one showed is not drawn
    // (and changes that come close together, as the map and its borders arriving, are drawn as one)
    if (this.soft) {
      const key = this.frameKey(f, c, m), last = this.lastKey;
      const changed = force || !last || this.drops.length || this.touchFx || key.some((v, i) => Math.abs(v - last[i]) >= 2e-4);
      if (!changed || now - this.drawnAt < SOFT_GAP) {
        if (changed && force) this.dirty = true;               // still to be drawn
        if (this.onFrame) this.onFrame(dt, now);
        return;
      }
      this.lastKey = key; this.drawnAt = now;
      if (!this.warmed) { this.warmed = true; setTimeout(() => this.warm(), 0); }   // once this frame is on the screen
    }

    const P = this.ready ? this.ensurePost() : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, P ? P.scene.f : null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    if (P) gl.clearColor(0, 0, 0, 1); else gl.clearColor(0.008, 0.031, 0.027, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.ready) {
      gl.useProgram(this.prog);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      const u = this.u;
      gl.uniformMatrix4fv(u.uPV, false, this.PV);
      gl.uniform2f(u.uOff, c.offX, c.offY);
      gl.uniform1f(u.uTime, this.clock);
      gl.uniform1f(u.uMotion, this.motion);
      gl.uniform1f(u.uProg, f.prog);
      gl.uniform1f(u.uStagger, f.stagger);
      gl.uniform1f(u.uSize, this.W < 760 ? 1.15 : 1.25);
      gl.uniform1f(u.uDpr, this.dpr);
      gl.uniform1f(u.uGain, this.gain);
      gl.uniform1f(u.uStreets, this.scene?.streets ?? 1);
      gl.uniform1f(u.uHiOn, this.hiOn);
      gl.uniform1f(u.uAlarm, this.alarm);
      gl.uniform1f(u.uIntro, this.intro);
      gl.uniform1f(u.uNoise, this.noise * this.noise * (this.motion ? 1 : 0));
      gl.uniform1i(u.uFrom, f.from); gl.uniform1i(u.uTo, f.to);
      const ez = (m.ez || 0) * (this.motion ? 1 : 0);
      gl.uniform3f(u.uMouse, m.wx, m.wy, ez);
      gl.uniform3f(u.uCursor, (m.sx / this.W) * 2 - 1, 1 - (m.sy / this.H) * 2, this.W / this.H);
      const ls = this.lensScale;
      gl.uniform3f(u.uLens, LENS_R2 * ls * ls, LENS_LIFT * ls, LENS_PUSH * ls);
      const fg = this.scene?.fog || [0.85, 1.7];                // each scene says how deep its haze lies
      gl.uniform2f(u.uFog, this.cam.dist * fg[0], this.cam.dist * fg[1]);
      gl.uniform4f(u.uAmb, this.amb[0], this.amb[1], this.amb[2], this.amb[3]);
      gl.uniform4fv(u.uDrops, this.dropBuf);
      gl.uniform2f(u.uSel, this.selShown, this.selStr);
      gl.uniform4fv(u.uTrail, this.trailBuf); gl.uniform1f(u.uTrailN, this.trail.length);
      const hs = (x) => x * x * (3 - 2 * x);
      gl.uniform4f(u.uHov, hv.a, hs(hv.as), hv.b, hs(hv.bs));
      gl.uniform3f(u.uEmph, hs(this.emph[0]), hs(this.emph[1]), hs(this.emph[2]));
      const tf = this.touchFx, ta = tf ? this.time - tf.t0 : 0;
      gl.uniform4f(u.uTouch, tf ? tf.x : 0, tf ? tf.y : 0, tf ? ta * tf.speed : 0, tf ? Math.max(0, 1 - ta / 2.4) : 0);
      const fp = this.focus;
      gl.uniform4f(u.uFocus, fp ? fp[0] : 0, fp ? fp[1] : 0, this.lensScale, fp ? 1 : 0);
      gl.uniform1f(u.uPulse, fp && !this.soft ? ((this.time - this.focusT) % 4.2) : 4.2);   // 4.2: the wave has gone
      const ky = this.kyo, kh = ky?.hi;
      gl.uniform4f(u.uKyo, ky ? ky.cx : 0, ky ? ky.cy : 0, ky ? 1 / ky.m : 1, ky ? ky.lift : 1);
      const seg = (s) => { if (!s) return [0, 0, 0, 0]; const a = this.kyoWorld(s[0], s[1]), b = this.kyoWorld(s[2], s[3]); return [a[0], a[1], b[0], b[1]]; };
      gl.uniform4fv(u.uStA, seg(kh?.a)); gl.uniform4fv(u.uStB, seg(kh?.b)); gl.uniform4fv(u.uComet, seg(kh?.comet));
      gl.uniform4f(u.uKyoA, kh ? kh.reachA / ky.m : 0, kh ? kh.strA : 0, kh ? kh.reachB / ky.m : 0, kh ? kh.strB : 0);
      gl.uniform2f(u.uCometT, kh ? kh.cometT : 0, kh ? kh.cometS : 0);
      gl.uniform4fv(u.uTown, seg(kh?.town));
      gl.uniform4f(u.uKyoB, kh ? kh.townS : 0, kh ? kh.townW / ky.m : 0, kh ? kh.beamS : 0, kh ? kh.beamH / ky.m : 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.hiTex); gl.uniform1i(u.uHi, 0);
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.POINTS, 0, this.drawCount);
      gl.bindVertexArray(null);
      if (this.lineProg && this.bordersOn > 0.004 && this.borders.size) this.drawBorders(dt, ez, hs);
      if (P) this.drawPost(P);
    }
    if (this.onFrame) this.onFrame(dt, now);
  }

  // A software renderer builds its code for a way of drawing the first time it draws that way, and the page would wait
  // some hundred milliseconds for that as the map's first frame is shown. Drawn once off the screen while the page is
  // still coming in, each way of drawing is built by the time the map is. The code is built for everything about the
  // drawing but the numbers, so the scrap is drawn as the canvas is: the lights and the borders laid out as upload()
  // and uploadBorder() lay them out, added up as they are, into four bytes a pixel with the fourth left alone (the
  // canvas has no alpha, which the browser keeps so).
  warm() {
    const gl = this.gl;
    if (this.lost) return;
    const made = [];
    try {
      const rb = gl.createRenderbuffer(), fb = gl.createFramebuffer();
      made.push(() => gl.deleteRenderbuffer(rb), () => gl.deleteFramebuffer(fb));
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 4, 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
      gl.viewport(0, 0, 4, 4);
      gl.colorMask(true, true, true, false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.hiTex);
      const buf = (data) => { const b = gl.createBuffer(); made.push(() => gl.deleteBuffer(b)); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); };
      const vao = gl.createVertexArray();
      made.push(() => gl.deleteVertexArray(vao));
      gl.bindVertexArray(vao);
      [2, 1, 2, 4].forEach((n, i) => { buf(new Float32Array(n)); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0); });
      gl.useProgram(this.prog); gl.uniform1i(this.u.uHi, 0);
      gl.drawArrays(gl.POINTS, 0, 1);
      if (this.lineProg) {
        const lv = gl.createVertexArray();
        made.push(() => gl.deleteVertexArray(lv));
        gl.bindVertexArray(lv);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuf);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 0);
        buf(new Float32Array(6));
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(1, 1);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16); gl.vertexAttribDivisor(2, 1);
        gl.useProgram(this.lineProg); gl.uniform1i(this.lu.uHi, 0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
      }
    } catch { /* only a head start */ }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.colorMask(true, true, true, true);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    for (const f of made) f();
    // a fence has the renderer take the work up now, on its own threads, while the page goes on (a flush alone can
    // leave it waiting for the next frame shown, which is the wait this is here to spare)
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    setTimeout(() => gl.deleteSync(sync), 2000);
  }

  // everything a frame shows, as numbers (the pointer only where it moves the lights)
  frameKey(f, c, m) {
    const hv = this.hov, fg = this.scene?.fog || [0.85, 1.7], fp = this.focus;
    let vis = 0;
    for (const L of this.borders.values()) vis += L.vis;
    const key = [this.ready ? 1 : 0, this.canvas.width, this.canvas.height, this.drawCount, this.sceneId, c.tx, c.ty, c.dist, c.pitch, c.yaw,
      c.offX, c.offY, f.prog, f.from, f.to, this.gain, this.hiOn, this.alarm, this.intro, this.noise, this.bordersOn, this.borders.size, vis,
      this.bloom ?? 0.6, ...this.amb, this.selShown, this.selStr, hv.a, hv.as, hv.b, hv.bs, ...this.emph, fp ? fp[0] : 0, fp ? fp[1] : 0,
      this.lensScale, fg[0], fg[1], this.scene?.streets ?? 1, this.kyo?.hi?.id ?? -1, this.kyo ? 1 : 0, this.kyo?.lift ?? 0];
    if (this.motion) key.push(m.wx, m.wy, m.ez, m.sx, m.sy, this.trail.length);
    return key;
  }
  // the time the map's slow life runs on: it stands still where the map is still
  get clock() { return this.soft ? 0 : this.time; }

  // The prefectures' borders over all of Japan; the municipalities' as the view closes in (over all of Japan only the
  // outlines of the place found and of the one under the pointer); every layer fades in as it arrives.
  drawBorders(dt, ez, hs) {
    const gl = this.gl, u = this.lu, hv = this.hov, narrowView = this.W < 760;
    gl.useProgram(this.lineProg);
    gl.uniformMatrix4fv(u.uPV, false, this.PV);
    gl.uniform2f(u.uOff, this.cam.offX, this.cam.offY);
    gl.uniform2f(u.uView, this.canvas.width, this.canvas.height);
    const fg = this.scene?.fog || [0.85, 1.7];
    gl.uniform2f(u.uFog, this.cam.dist * fg[0], this.cam.dist * fg[1]);
    gl.uniform1f(u.uMotion, this.motion);
    gl.uniform1f(u.uAlarm, this.alarm);
    gl.uniform3f(u.uMouse, this.mouse.wx, this.mouse.wy, ez);
    const ls = this.lensScale;
    gl.uniform3f(u.uLens, LENS_R2 * ls * ls, LENS_LIFT * ls, LENS_PUSH * ls);
    gl.uniform3f(u.uEmph, hs(this.emph[0]), hs(this.emph[1]), hs(this.emph[2]));
    gl.uniform4f(u.uHov, hv.a, hs(hv.as), hv.b, hs(hv.bs));
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.hiTex); gl.uniform1i(u.uHi, 0);
    const near = Math.min(1, Math.max(0, (0.42 - ls) / 0.26)), muniBase = near * near * (3 - 2 * near);
    const fade = this.bordersOn * this.gain * this.intro;
    for (const L of this.borders.values()) {
      if (!L.vao) this.uploadBorder(L);
      const pref = L.key === "pref";
      gl.uniform1f(u.uAlpha, pref ? (narrowView ? 0.26 : 0.32) * (1.0 - 0.2 * muniBase) : 0.1 * muniBase);
      gl.uniform3f(u.uTint, ...(pref ? [0.5, 1.0, 0.84] : [0.26, 0.92, 0.68]));
      gl.uniform1f(u.uWidth, (pref ? 1.9 : 1.6) * this.dpr);
      gl.uniform1f(u.uFade, fade * L.vis);
      gl.bindVertexArray(L.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, L.n);
    }
    gl.bindVertexArray(null);
  }

  // ---------------------------------------------------------------- the light pipeline
  initPost() {
    const gl = this.gl;
    this.postHdr = !!gl.getExtension("EXT_color_buffer_float");
    this.postVao = gl.createVertexArray();
    const make = (fs, names) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, VS_POST], [gl.FRAGMENT_SHADER, fs]]) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return { p, u: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)])) };
    };
    this.postProg = {
      down: make(FS_DOWN, ["uTex", "uTexel", "uKnee"]),
      blur: make(FS_BLUR, ["uTex", "uDir"]),
      comp: make(FS_COMP, ["uScene", "uB1", "uB2", "uBloom", "uBg"]),
    };
  }
  ensurePost() {
    if (this.postOff) return null;
    const gl = this.gl, W = this.canvas.width, H = this.canvas.height;
    if (this.post && this.post.W === W && this.post.H === H) return this.post;
    try {
      if (!this.postProg) this.initPost();
      if (this.post) for (const k of ["scene", "a1", "b1", "a2", "b2"]) { gl.deleteTexture(this.post[k].t); gl.deleteFramebuffer(this.post[k].f); }
      const hdr = this.postHdr;
      const target = (w, h) => {
        w = Math.max(1, w); h = Math.max(1, h);
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const f = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("framebuffer");
        return { t, f, w, h };
      };
      this.post = { W, H, scene: target(W, H), a1: target(W >> 2, H >> 2), b1: target(W >> 2, H >> 2), a2: target(W >> 3, H >> 3), b2: target(W >> 3, H >> 3) };
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return this.post;
    } catch {
      this.postOff = true; this.post = null;                 // the field draws straight to the screen instead
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return null;
    }
  }
  drawPost(P) {
    const gl = this.gl, Q = this.postProg;
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.postVao);
    const pass = (prog, src, dst, set) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.useProgram(prog.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform1i(prog.u.uTex, 0);
      set(prog.u);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    pass(Q.down, P.scene, P.a1, (u) => { gl.uniform2f(u.uTexel, 1 / P.scene.w, 1 / P.scene.h); gl.uniform2f(u.uKnee, 0.1, 0.7); });
    pass(Q.blur, P.a1, P.b1, (u) => gl.uniform2f(u.uDir, 1 / P.a1.w, 0));
    pass(Q.blur, P.b1, P.a1, (u) => gl.uniform2f(u.uDir, 0, 1 / P.a1.h));
    pass(Q.down, P.a1, P.a2, (u) => { gl.uniform2f(u.uTexel, 1 / P.a1.w, 1 / P.a1.h); gl.uniform2f(u.uKnee, -1, 0); });
    pass(Q.blur, P.a2, P.b2, (u) => gl.uniform2f(u.uDir, 1.6 / P.a2.w, 0));
    pass(Q.blur, P.b2, P.a2, (u) => gl.uniform2f(u.uDir, 0, 1.6 / P.a2.h));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const C = Q.comp;
    gl.useProgram(C.p);
    [[P.scene, C.u.uScene], [P.a1, C.u.uB1], [P.a2, C.u.uB2]].forEach(([tg, loc], k) => {
      gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, tg.t); gl.uniform1i(loc, k);
    });
    gl.uniform1f(C.u.uBloom, this.bloom ?? 0.6);
    gl.uniform3f(C.u.uBg, 0.008, 0.031, 0.027);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }
}

// A still picture of the same points for browsers without WebGL2.
export async function drawStatic(canvas, url) {
  const data = await (await fetch(url)).json();
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#020807"; ctx.fillRect(0, 0, W, H);
  const s = Math.min(W / 16, H / 16), cx = W * (W > 760 ? 0.66 : 0.5), cy = H * 0.52;
  ctx.fillStyle = "rgba(116, 240, 194, .35)";
  let a = 0, b = 0;
  for (let k = 0; k < data.points.length / 2; k++) {
    a += data.points[2 * k]; b += data.points[2 * k + 1];
    if (k % 2) continue;
    const [x, y] = geoToWorld(b * data.quant, a * data.quant);
    ctx.fillRect(cx + (x - 0.1) * s, cy - (y - 1.6) * s, 1, 1);
  }
}
