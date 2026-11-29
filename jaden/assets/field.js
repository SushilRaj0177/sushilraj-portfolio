// The field: every registered town in Japan (191,100 points from MLIT's town list) drawn with WebGL2.
// The same points re-form for each part of the page: a nebula that condenses into Japan, a river for
// "how it works", a sea for the evidence. Results light up the municipalities JADEN names: jade when it is
// sure, amber when several places remain, cinnabar when nothing matches.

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
export const FORM = { NEBULA: 0, MAP: 1, STREAM: 2, SEA: 3, FABRIC: 4 };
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
layout(location = 2) in vec2 aWord;      // each light's place in the footer's name
uniform mat4 uPV;
uniform vec2 uOff;
uniform float uTime, uMotion, uProg, uStagger, uCount, uSize, uDpr, uGain, uHiOn, uPulse, uAlarm, uIntro;
uniform int uFrom, uTo;
uniform vec3 uMouse;
uniform vec3 uMass[2];     // the evidence's sea: two bodies drifting over spacetime (place, mass)
uniform vec3 uCursor;      // the pointer on screen (NDC) and the screen's aspect
uniform vec3 uCamRight, uCamUp;   // the screen's axes in the world, for things that face the eye
uniform vec2 uFog;         // depth haze: where it starts and where it is thickest
uniform vec3 uLens;        // the pointer's lens: reach², lift, push, scaled so it looks the same at every zoom
uniform vec4 uFocus;
uniform vec4 uAmb;        // each quiet part of the page has its own life: scan, pings, rain, spores
uniform vec4 uDrops[6];   // pings on the map, drops on the sea: place, age (s), strength
uniform vec2 uSel;        // the light the pointer reads (vertex id) and how lit it is
uniform vec4 uTouch;      // phones: a ring of light from a touch: place, radius, strength
uniform vec4 uTrail[8];   // the pointer's wake over the map: place, age (s), strength
uniform float uTrailN;
uniform vec4 uArc[6];     // streams of light between places: from, to
uniform vec4 uArcMeta[6]; // and each stream's strength, arc height, speed
uniform sampler2D uHi;
out vec3 vCol;

// Each light's random numbers come from an integer hash of its index, the same on every GPU. (fract(sin(n)) loses
// its precision on real GPUs for indexes this large: thousands of lights then share the same numbers and travel
// together on the river as one visible thread.)
uint hashU(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
float rnd(uint x) { return float(hashU(x) >> 8) * (1.0 / 16777216.0); }

vec3 formation(int f, vec2 g, vec2 w, float cell, vec3 r, float t) {
  if (f == 1) return vec3(g, 0.0);
  if (f == 4) {
    // the footer: a black hole of dust. A disk whose inside races and outside drifts, with faint arms; dust spiralling
    // in to the throat; the disk's far side bent by gravity into a halo round the throat, facing the eye
    float rIn = 2.0, rOut = 14.0;
    if (r.y < 0.56) {
      float u = pow(r.z, 1.8), rr = mix(rIn, rOut, u), a0 = r.x * 6.2832;
      float ph = a0 + t * 0.9 * pow(rIn / rr, 1.5) + 0.35 * sin(2.0 * a0 - log(rr) * 3.0);
      return vec3(cos(ph) * rr, sin(ph) * rr, (fract(r.x * 41.0) - 0.5) * 0.12 * (0.3 + u * 2.0));
    }
    if (r.y < 0.74) {
      float k = fract(r.z + t * (0.03 + 0.02 * r.x)), rr = mix(rOut * 0.9, rIn, k * k), ph = r.x * 6.2832 + k * 9.0 + t * 0.2;
      return vec3(cos(ph) * rr, sin(ph) * rr, (fract(r.x * 23.0) - 0.5) * 0.15 * (1.0 - k));
    }
    if (r.y < 0.93) {
      float ph = r.x * 6.2832 + t * 0.25, rr = 2.35 + 0.5 * pow(r.z, 2.5) + (fract(r.x * 61.0) - 0.5) * 0.1;
      return (cos(ph) * uCamRight + sin(ph) * uCamUp) * rr;
    }
    float rr = mix(5.0, 22.0, sqrt(r.z)), ph = r.x * 6.2832 + t * 0.02;
    return vec3(cos(ph) * rr, sin(ph) * rr, (fract(r.x * 17.0) - 0.5) * 4.0);
  }
  if (f == 0) {
    vec3 d = normalize(r - 0.5 + 1e-4);
    float rad = 6.0 + 10.0 * pow(r.z, 0.65);
    float a = t * 0.045 + r.y * 0.4;
    d.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * d.xy;
    return d * rad * vec3(1.25, 1.0, 0.7) + vec3(0.0, 1.5, -2.0);
  }
  if (f == 2) {
    // how it works: a ribbon of the fabric of reality, woven of dust. Warp threads run along it with grains streaming
    // down each; weft threads cross it and travel with the weave; it twists as it flows, folding into bright creases
    // where it turns edge-on, and ripples pass through it like through cloth
    bool weft = r.y > 0.70 && r.y <= 0.82, loose = r.y > 0.82;
    float s = weft ? fract((floor(r.x * 40.0) + 0.5) / 40.0 + t * 0.016) : fract(r.x + t * (0.010 + 0.018 * r.y));
    float band = (weft || loose) ? (r.z - 0.5) * (loose ? 1.35 : 1.0) : (floor(r.z * 34.0) + 0.5) / 34.0 - 0.5 + (fract(r.x * 97.0) - 0.5) * 0.008;
    float a = s * 4.2 + t * 0.12;
    float w = 3.6 + 0.6 * sin(s * 3.0 + t * 0.1);
    float yc = sin(s * 7.0 + t * 0.22) * 2.4 + sin(s * 19.0 + t * 0.3) * 0.15;
    float zc = cos(s * 5.0 + t * 0.18) * 1.7;
    float rip = sin(s * 26.0 - t * 1.3 + band * 3.0) * 0.1;
    vec3 q = vec3((s - 0.5) * 46.0, yc + band * w * cos(a) + rip, zc + band * w * sin(a) + (r.z - 0.5) * 0.04);
    if (loose) q += (vec3(fract(r.x * 31.0), fract(r.y * 17.0), fract(r.z * 23.0)) - 0.5) * vec3(0.4, 0.9, 1.2);
    return q;
  }
  float cols = 640.0;
  float rows = ceil(uCount / cols);
  float i = mod(cell, cols), j = floor(cell / cols);
  float x = (i / cols - 0.5) * 46.0 + (r.x - 0.5) * 0.05;
  float y = (j / rows - 0.5) * 34.0;
  float z = sin(x * 0.32 + t * 0.55) * cos(y * 0.27 + t * 0.38) * 0.75 + sin(length(vec2(x, y + 8.0)) * 0.45 - t * 0.7) * 0.35;
  return vec3(x, y, z);
}

void main() {
  float id = float(gl_VertexID);
  // a fixed permutation spreads any prefix of the points evenly over the sea's grid
  float cell = float((gl_VertexID * 7919) % int(uCount));
  uint uid = uint(gl_VertexID) * 3u;
  vec3 r = vec3(rnd(uid), rnd(uid + 1u), rnd(uid + 2u));
  float t = uTime * uMotion;
  vec3 a = formation(uFrom, aGeo, aWord, cell, r, t);
  vec3 b = formation(uTo, aGeo, aWord, cell, r, t);
  float p = clamp(uProg * (1.0 + uStagger) - r.y * uStagger, 0.0, 1.0);
  p = p * p * (3.0 - 2.0 * p);
  vec3 pos = mix(a, b, p);
  float moving = float(uFrom != uTo) * sin(3.14159 * p);
  pos.z += moving * (1.2 + 3.5 * r.x);
  pos.xy += moving * vec2(sin(id * 0.37 + t), cos(id * 0.41 + t)) * (0.6 + r.z);

  float onMap = (uTo == 1 ? p : 0.0) + (uFrom == 1 ? 1.0 - p : 0.0);
  pos.z += onMap * (sin(pos.x * 1.7 + t * 0.6 + r.x * 6.28) + sin(pos.y * 1.3 - t * 0.5 + r.z * 6.28)) * 0.035;

  float onSea = (uTo == 3 ? p : 0.0) + (uFrom == 3 ? 1.0 - p : 0.0);
  float onFab = (uTo == 4 ? p : 0.0) + (uFrom == 4 ? 1.0 - p : 0.0);
  vec2 dm = pos.xy - uMouse.xy;
  float md2 = dot(dm, dm);
  float lens = uMouse.z * exp(-md2 / uLens.x) * max(0.0, 1.0 - onSea - onFab);
  pos.z += lens * uLens.y * uMotion;
  pos.xy += normalize(dm + 1e-5) * lens * uLens.z * uMotion;
  // round the pointer on the map a sonar ripple keeps running outward
  float rip = uMouse.z * onMap * sin(sqrt(md2 / uLens.x) * 3.0 - uTime * 3.5) * exp(-md2 / (uLens.x * 5.0));
  pos.z += rip * uLens.y * 0.18 * uMotion;

  // The evidence's sea is a sheet of spacetime. Two drifting bodies are masses: the sheet sinks into a
  // well around each, is drawn in toward it, and its lights brighten as they fall in. When a mass goes, the sheet is flat.
  float well = 0.0;
  if (onSea > 0.0) {
    for (int k = 1; k < 3; k++) {
      vec3 M = uMass[k - 1];
      if (M.z <= 0.0) continue;
      vec2 d = pos.xy - M.xy;
      float g = M.z / (1.0 + dot(d, d) / 3.0);
      well += g;
      pos.xy -= d * g * 0.12 * onSea * uMotion;
    }
    pos.z -= well * 2.4 * onSea * uMotion;
  }
  // the bodies themselves: a few lights leave the sheet and gather into a slowly turning sphere resting in each well
  float body = 0.0;
  if (onSea > 0.0 && r.y > 0.986) {
    int k = r.x < 0.5 ? 0 : 1;
    vec3 M = uMass[k];
    if (M.z > 0.0) {
      vec3 o = normalize(vec3(fract(r.x * 2.0), fract(r.y * 71.0), r.z) - 0.5 + 1e-4);   // all round, not one side
      float a = uTime * 0.35 + float(k) * 2.0;
      o.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * o.xy;
      float rad = 0.62 * sqrt(M.z / 0.75);
      body = onSea * smoothstep(0.0, 0.3, M.z) * uMotion;
      pos = mix(pos, vec3(M.xy, -M.z * 2.4 + rad * 0.9) + o * rad * (0.85 + 0.15 * r.z), body);
    }
  }

  float ping = 0.0, rain = 0.0;
  if (uAmb.y + uAmb.z > 0.001) for (int k = 0; k < 6; k++) {
    vec4 D = uDrops[k];
    if (D.w <= 0.0) continue;
    float dd = length(pos.xy - D.xy);
    // the features: a town lights up with a small ring, as if somewhere an address had just been checked
    float life = clamp(1.0 - D.z / 2.6, 0.0, 1.0);
    ping += D.w * life * (exp(-pow((dd - D.z * 0.45) / 0.09, 2.0)) * 0.7 + exp(-dd * dd / 0.012) * life * 1.8);
    // the evidence: gravitational waves, each a ring that runs out over the sheet and fades
    rain += D.w * (exp(-pow((dd - D.z * 1.7) / 0.32, 2.0)) * exp(-D.z * 0.6) + exp(-dd * dd / 0.25) * exp(-D.z * 5.0) * 1.5);
  }
  ping *= onMap * uAmb.y;
  rain *= onSea * uAmb.z;
  pos.z += rain * 0.4 * uMotion;
  // the paper: now and then a light lifts off the map like a spore and settles back
  float spore = (uAmb.w > 0.0 && r.y < 0.3) ? pow(max(0.0, sin(uTime * 0.21 + r.x * 61.0)), 30.0) * onMap * uAmb.w * uMotion : 0.0;
  pos.z += spore * (0.8 + 2.4 * r.z);
  float sel = uSel.y * (1.0 - step(0.5, abs(id - uSel.x))) * onMap;
  // phones: a ring of light runs out from the finger through whatever the lights are forming
  float tr = uTouch.w > 0.0 ? exp(-pow((length(pos.xy - uTouch.xy) - uTouch.z) / (0.05 + uTouch.z * 0.12), 2.0)) * uTouch.w : 0.0;
  pos.z += tr * (0.2 + uTouch.z * 0.06) * uMotion;
  // the pointer's wake: where it passed over the map, the lights flare and fade
  float wake = 0.0;
  for (int k = 0; k < 8; k++) {
    if (float(k) >= uTrailN) break;
    vec4 T = uTrail[k];
    vec2 d = pos.xy - T.xy;
    wake += T.w * exp(-dot(d, d) / (uLens.x * 0.35)) * max(0.0, 1.0 - T.z / 1.2);
  }
  wake *= onMap;
  // streams: a few lights leave their towns and fly in arcs between places, as if addresses were being checked
  float arc = 0.0;
  if (onMap > 0.0 && r.y > 0.9935) {
    int k = int(floor(fract(r.x * 7.0) * 6.0));
    vec4 A = uArc[k], M = uArcMeta[k];
    if (M.x > 0.0) {
      float sa = fract(uTime * M.z + r.z);
      vec3 ap = vec3(mix(A.xy, A.zw, sa), sin(3.14159 * sa) * M.y);
      arc = M.x * onMap * uMotion * (0.6 + 0.4 * sin(sa * 40.0 - uTime * 8.0));
      pos = mix(pos, ap + (vec3(fract(r.x * 91.0), fract(r.z * 37.0), 0.0) - 0.5) * 0.03 * M.y, M.x * onMap * uMotion);
    }
  }

  vec4 hi = texelFetch(uHi, ivec2(int(aMuni + 0.5), 0), 0) * onMap;
  float hiAmt = max(max(hi.r, hi.g), hi.b);
  float fd = length(pos.xy - uFocus.xy);
  float ring = uFocus.w * exp(-pow((fd - uPulse * 0.16) * 30.0, 2.0)) * max(0.0, 1.0 - uPulse / 2.6) * onMap * 0.6;
  float near = uFocus.w * exp(-fd * fd / 0.0009) * onMap;

  vec4 clip = uPV * vec4(pos, 1.0);
  clip.xy += uOff * clip.w;
  // Over the evidence's sheet and the footer the pointer is a lens: light from behind it is bent outward into an
  // Einstein ring that travels with it, the dust inside magnified (the lens equation, on screen); in the footer the dust
  // also swirls round it. As the pointer's touch fades, everything returns to exactly where it was.
  float lensRing = 0.0;
  float lensOn = (onSea + onFab) * uMouse.z * uMotion;
  if (lensOn > 0.001) {
    vec2 sd = (clip.xy / clip.w - uCursor.xy) * vec2(uCursor.z, 1.0);
    float bb = length(sd), E = 0.12 * lensOn;
    float th = 0.5 * (bb + sqrt(bb * bb + 4.0 * E * E));
    float sw = onFab * uMouse.z * 1.4 * exp(-bb * bb / 0.05) * uMotion;
    vec2 dir = mat2(cos(sw), sin(sw), -sin(sw), cos(sw)) * (sd / max(bb, 1e-5));
    clip.xy = (uCursor.xy + dir * th / vec2(uCursor.z, 1.0)) * clip.w;
    lensRing = exp(-pow((th - E) / (0.2 * E + 1e-4), 2.0)) * lensOn;
  }
  gl_Position = clip;

  float tw = 0.72 + 0.28 * sin(t * (0.5 + r.z * 2.2) + r.x * 40.0);
  float base = mix(0.42, 0.26, uHiOn * onMap) * tw * (1.0 + onFab * 0.6);
  vec3 col = mix(vec3(0.05, 0.42, 0.29), vec3(0.42, 1.0, 0.77), r.z * r.z) * base;
  col += hi.r * vec3(0.30, 1.00, 0.72) * (1.2 + 0.25 * sin(uTime * 1.6 + r.x * 0.8));   // the place found breathes
  col += hi.g * vec3(1.00, 0.62, 0.18) * 1.45;
  col += hi.b * vec3(1.00, 0.30, 0.22) * 1.45;
  col += (ring * 1.0 + near * 0.5) * vec3(0.40, 1.0, 0.78);
  col += lens * vec3(0.35, 0.95, 0.70) * 0.9;
  // now and then a scan crosses the country from west to east and leaves a fading wake
  float scan = 0.0;
  if (uAmb.x > 0.0) {
    float sp = mod(uTime, 13.0) / 7.5;
    float sdx = aGeo.x - mix(-8.0, 7.6, sp);
    scan = (exp(-sdx * sdx / 0.03) * step(sp, 1.0) * 0.9 + step(sdx, 0.0) * exp(sdx * 0.9) * (1.0 - smoothstep(1.0, 1.3, sp)) * 0.16)
         * onMap * uMotion * uAmb.x * (1.0 - 0.4 * uHiOn);
  }
  col += scan * vec3(0.40, 1.00, 0.80);
  col += well * vec3(0.30, 0.90, 0.70) * 0.45 * onSea + body * vec3(0.55, 1.00, 0.85) * 1.2;
  col += onFab * vec3(0.45, 1.00, 0.82) * exp(-max(length(pos.xy) - 2.0, 0.0) * 0.45) * 0.55 * (1.0 + 0.4 * pos.x / max(length(pos.xy), 1.0));   // the inner disk burns, brighter on its approaching side
  col += lensRing * vec3(0.55, 1.00, 0.86) * 2.4;
  col *= mix(1.0, smoothstep(22.0, 9.0, length(pos.xy)), onFab);                                // and the sheet dissolves at its rim
  col += ping * vec3(0.55, 1.00, 0.82) + rain * vec3(0.40, 0.95, 0.80) * 2.0 + spore * vec3(0.45, 1.00, 0.80) * 0.7;
  col += sel * vec3(0.62, 1.00, 0.86) * 1.7;
  col += tr * vec3(0.55, 1.00, 0.85) * 1.3;
  col += (wake * 0.8 + max(rip, 0.0) * 0.3) * vec3(0.50, 1.00, 0.84) + arc * vec3(0.60, 1.00, 0.86) * 0.75;
  col = mix(col, vec3(dot(col, vec3(0.33)) * 1.6, col.g * 0.25, col.b * 0.2), uAlarm * 0.85);
  col *= uGain * uIntro;
  col *= 1.0 - smoothstep(uFog.x, uFog.y, clip.w) * 0.6;    // far lights sink into haze
  vCol = col;
  float zf = pow(20.0 / max(clip.w, 0.5), 0.35);          // points grow slowly as the camera comes closer
  float size = uSize * (1.0 + hiAmt * 1.1 + near * 0.9 + lens * 0.9 + ring * 1.2 + scan * 0.8 + ping * 1.4 + rain * 0.9 + spore * 0.6 + sel * 2.4 + tr * 1.3 + well * 0.5 * onSea + body * 0.8 + wake * 0.8 + arc * 0.7 + lensRing * 1.4) * zf * mix(1.0, 0.5 + 0.9 * fract(r.y * 41.0), onFab);   // dust: grains of every size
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

// ------------------------------------------------------------------------------------------------ field
export class Field extends EventTarget {
  constructor(canvas, { reducedMotion = false } = {}) {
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
    this.mouse = { x: 0, y: 0, on: false, wx: 0, wy: 0, str: 0 };
    this.scene = null;
    this.amb = [0, 0, 0, 0]; this.drops = []; this.dropAt = 0; this.dropBuf = new Float32Array(24);
    this.sel = -1; this.selShown = -1; this.selStr = 0;
    this.tilt = { x: 0, y: 0, tx: 0, ty: 0 }; this.touchFx = null;
    this.fullDist = 0; this.lensScale = 1;
    this.trail = []; this.trailBuf = new Float32Array(32); this.streams = []; this.arcBuf = new Float32Array(24); this.arcMeta = new Float32Array(24);
    this.frameTimes = [];
    this.gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, premultipliedAlpha: false, powerPreference: "high-performance" });
    if (!this.gl) throw new Error("no webgl2");
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener("webglcontextrestored", () => { this.lost = false; this.initGL(); if (this.geo) this.upload(); });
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
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    this.prog = prog;
    this.u = {};
    for (const n of ["uPV", "uOff", "uTime", "uMotion", "uProg", "uStagger", "uCount", "uSize", "uDpr", "uGain", "uHiOn", "uPulse",
      "uAlarm", "uIntro", "uFrom", "uTo", "uMouse", "uMass", "uCursor", "uCamRight", "uCamUp", "uFog", "uTrail", "uTrailN", "uArc", "uArcMeta", "uLens", "uFocus", "uHi", "uAmb", "uDrops", "uSel", "uTouch"]) this.u[n] = gl.getUniformLocation(prog, n);
    this.vao = gl.createVertexArray();
    this.hiTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.hiTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, HI_W, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.hiBytes);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.hiDirty = true;
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    if (w === this.W && h === this.H) return;
    const dpr = Math.min(window.devicePixelRatio || 1, w < 760 ? 2 : 1.75);
    this.dpr = dpr;
    this.W = w; this.H = h;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.aspect = w / h;
    this.fitCache = new Map();
  }

  // ---------------------------------------------------------------- data
  async load(url) {
    const data = await (await fetch(url)).json();
    const { munis, points, quant } = data;
    const n = points.length / 2;
    const order = new Uint32Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    let seed = 20261129;                                     // fixed shuffle: any prefix is an even sample
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
    const lat = new Float32Array(n), lon = new Float32Array(n), mu = new Float32Array(n);
    let k = 0, a = 0, b = 0;
    for (let m = 0; m < munis.length; m++) {
      for (let j = 0; j < munis[m][7]; j++, k++) {
        a += points[2 * k]; b += points[2 * k + 1];
        const o = order[k];
        lon[o] = a * quant; lat[o] = b * quant; mu[o] = m;
      }
    }
    this.lat = lat; this.lon = lon; this.muniOf = mu;
    this.geo = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const w = geoToWorld(lat[i], lon[i]); this.geo[2 * i] = w[0]; this.geo[2 * i + 1] = w[1]; }
    this.count = n;
    this.drawCount = n;
    this.munis = munis.map((m, i) => ({ i, code: m[0], pref: m[1], name: m[2], romaji: m[3], prefRomaji: m[4], lat: m[5], lon: m[6], count: m[7], parent: m[8], type: m[9] }));
    this.byCode = new Map(this.munis.map((m) => [m.code, m]));
    this.children = new Map();
    for (const m of this.munis) if (m.parent >= 0) {
      if (!this.children.has(m.parent)) this.children.set(m.parent, []);
      this.children.get(m.parent).push(m.i);
    }
    this.word = new Float32Array(n * 2);
    this.buildGrid();
    this.upload();
    this.fitCache = new Map();
    this.ready = true;
    this.dispatchEvent(new Event("ready"));
  }

  upload() {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    const g = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, g); gl.bufferData(gl.ARRAY_BUFFER, this.geo, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const m = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m); gl.bufferData(gl.ARRAY_BUFFER, this.muniOf, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
    this.wordBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.wordBuf); gl.bufferData(gl.ARRAY_BUFFER, this.word, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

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
    this.form = { from: FORM.NEBULA, to: FORM.NEBULA, prog: 1, start: 0, dur: 1, stagger: 0.6, next: null };
    if (!this.motion) { this.form.from = this.form.to = FORM.MAP; this.introDone = true; return; }
    this.introStart = this.time;
    this.introDone = false;
    setTimeout(() => this.setForm(this.scene?.form ?? FORM.MAP, { dur: 3.4, stagger: 0.85 }), 700);
  }

  // window: a DOM element whose visible part frames the map; fit: half-extents of the content in world units
  setScene(scene) {
    this.scene = scene;
    if (scene.form !== undefined) this.setForm(scene.form);
    this.gainTgt = scene.gain ?? 1;
  }

  windowRect() {
    const el = this.scene && this.scene.window;
    const vw = innerWidth, vh = innerHeight;
    if (!el) return { x: 0, y: 0, w: vw, h: vh };
    const r = el.getBoundingClientRect();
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
    t.offY = 1 - ((win.y + win.h / 2) / this.H) * 2;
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
    const mo = this.motion, m = this.mouse, t = this.time * mo;
    const gx = this.geo[2 * i], gy = this.geo[2 * i + 1];
    let z = (Math.sin(gx * 1.7 + t * 0.6 + rnd01(i * 3) * 6.28) + Math.sin(gy * 1.3 - t * 0.5 + rnd01(i * 3 + 2) * 6.28)) * 0.035;
    const dx = gx - m.wx + 1e-5, dy = gy - m.wy + 1e-5, n = Math.hypot(dx, dy);
    const L = this.lensScale;
    const lens = m.str * (mo ? 1 : 0) * Math.exp(-((gx - m.wx) ** 2 + (gy - m.wy) ** 2) / (LENS_R2 * L * L));
    z += lens * LENS_LIFT * L * mo;
    return this.toScreen(gx + (dx / n) * lens * LENS_PUSH * L * mo, gy + (dy / n) * lens * LENS_PUSH * L * mo, z);
  }
  toScreen(x, y, z) {
    if (!this.PV) return null;
    const [px, py, , w] = xform(this.PV, x, y, z, 1);
    if (w <= 0.01) return null;
    return { x: (px / w + this.cam.offX + 1) / 2 * this.W, y: (1 - (py / w + this.cam.offY)) / 2 * this.H };
  }
  // Streams: a few lights leave their towns and fly in arcs between places, converging on the place being shown when
  // there is one, as if addresses from all over were being checked against it.
  updateStreams() {
    const want = !!this.scene?.streams && this.ready && this.motion && this.form.to === FORM.MAP && this.form.prog >= 1;
    const cap = typeof this.scene?.streams === "number" ? this.scene.streams : 6;
    for (let k = 0; k < 6; k++) {
      let st = this.streams[k];
      if (st && this.time > st.t1) st = this.streams[k] = null;
      if (!st && want && k < cap && Math.random() < 0.015) st = this.streams[k] = this.newStream();
      const w = st ? Math.max(0, Math.min(1, (this.time - st.t0) / 0.8, (st.t1 - this.time) / 0.8)) : 0;
      this.arcBuf.set(st ? [st.a[0], st.a[1], st.b[0], st.b[1]] : [0, 0, 0, 0], k * 4);
      this.arcMeta.set([want ? w : 0, st ? st.h : 0, st ? st.v : 0, 0], k * 4);
    }
  }
  newStream() {
    const f = this.focus, span = Math.max(0.4, this.cam.dist * 0.18);
    const town = () => { const i = Math.floor(Math.random() * (this.drawCount || this.count)); return [this.geo[2 * i], this.geo[2 * i + 1]]; };
    let a, b;
    if (f) {
      b = f;
      const ang = Math.random() * 6.2832, d = span * (0.4 + Math.random() * 0.8);
      const i = this.nearest(f[0] + Math.cos(ang) * d, f[1] + Math.sin(ang) * d, span * 0.5);
      a = i >= 0 ? [this.geo[2 * i], this.geo[2 * i + 1]] : town();
    } else { a = town(); b = town(); }
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]), dur = 5 + Math.random() * 4;
    return { a, b, t0: this.time, t1: this.time + dur, h: Math.min(3, Math.max(0.05, dist * 0.32)), v: 0.22 + Math.random() * 0.12 };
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

  // items: [{code, color: 'jade'|'amber'|'cinnabar', w}]
  highlight(items) {
    this.hiTgt.fill(0);
    for (const it of items || []) {
      const ch = it.color === "amber" ? 1 : it.color === "cinnabar" ? 2 : 0;
      for (const idx of this.muniIndexes(it.code)) this.hiTgt[idx * 4 + ch] = Math.max(this.hiTgt[idx * 4 + ch], it.w ?? 1);
    }
    this.hiOnTgt = items && items.length ? 1 : 0;
    this.hiDirty = true;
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
      if (!this.lost) this.frame(dt, now);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  frame(dt, now) {
    const gl = this.gl;
    this.time += dt;
    // adaptive detail: draw fewer points if frames are slow
    if (this.ready) {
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
    c.offX = damp(c.offX, t.offX, k * 1.4, dt); c.offY = damp(c.offY, t.offY, k * 1.4, dt);
    this.gain = damp(this.gain, this.gainTgt, 3, dt);
    this.intro = this.ready ? damp(this.intro, 1, 1.6, dt) : 0;
    this.hiOn = damp(this.hiOn, this.hiOnTgt, 4, dt);
    this.alarm = Math.max(0, this.alarm - dt * 1.3);
    if (this.hiDirty) {
      let moving = false;
      for (let i = 0; i < this.hiCur.length; i++) {
        const v = damp(this.hiCur[i], this.hiTgt[i], 5, dt);
        if (Math.abs(v - this.hiTgt[i]) > 0.003) { moving = true; this.hiCur[i] = v; } else this.hiCur[i] = this.hiTgt[i];
        this.hiBytes[i] = Math.round(Math.min(1, this.hiCur[i]) * 255);
      }
      gl.bindTexture(gl.TEXTURE_2D, this.hiTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, HI_W, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.hiBytes);
      this.hiDirty = moving;
    }
    this.PV = this.matrices(c);
    // pointer in world space
    const m = this.mouse;
    if (m.on && this.ready) {
      const w = this.unproject(m.x, m.y);
      if (w) { m.wx = damp(m.wx, w[0], 14, dt); m.wy = damp(m.wy, w[1], 14, dt); }
    }
    m.str = damp(m.str, m.on ? 1 : 0, 5, dt);

    // each quiet part of the page has its own life: a scan over the hero's map, towns lighting up behind the
    // features, rain on the evidence's sea, spores lifting off the map behind the paper
    const want = this.scene?.amb, kinds = ["scan", "pings", "rain", "spores"];
    const tb = this.time;
    this.bodies = [[9 * Math.cos(tb * 0.06), -9 + 4.5 * Math.sin(tb * 0.083)], [-10 * Math.cos(tb * 0.045 + 2.1), -7 + 3.5 * Math.sin(tb * 0.061 + 1.3)]];
    for (let k = 0; k < 4; k++) this.amb[k] = damp(this.amb[k], want === kinds[k] ? 1 : 0, 1.6, dt);
    if (this.ready && this.motion && f.prog >= (want === "rain" ? 0.5 : 1) && this.time > this.dropAt &&
        ((want === "pings" && f.to === FORM.MAP) || (want === "rain" && f.to === FORM.SEA))) {
      if (want === "pings") {
        const i = Math.floor(Math.random() * (this.drawCount || this.count));
        this.drops.push({ x: this.geo[2 * i], y: this.geo[2 * i + 1], t0: this.time, life: 2.6 });
        this.dropAt = this.time + 0.6 + Math.random() * 1.3;
      } else {
        // waves come off the drifting bodies, now and then from somewhere further out
        const b = this.bodies[Math.random() < 0.5 ? 0 : 1], far = Math.random() < 0.3;
        this.drops.push({ x: far ? (Math.random() - 0.5) * 30 : b[0], y: far ? -15 + Math.random() * 14 : b[1], t0: this.time, life: 4.5 });
        this.dropAt = this.time + 0.35 + Math.random() * 1.0;
      }
    }
    this.drops = this.drops.filter((d) => this.time - d.t0 < d.life).slice(-6);
    this.selStr = damp(this.selStr, this.sel >= 0 ? 1 : 0, 9, dt);
    if (this.sel >= 0) this.selShown = this.sel;
    if (this.touchFx && this.time - this.touchFx.t0 > 2.4) this.touchFx = null;
    // the pointer leaves a wake of light where it passes over the map
    const mm = this.mouse;
    if (mm.on && mm.str > 0.3 && this.ready) {
      const lt = this.trail[this.trail.length - 1];
      if (!lt || Math.hypot(mm.wx - lt.x, mm.wy - lt.y) > Math.sqrt(LENS_R2) * this.lensScale * 0.35) this.trail.push({ x: mm.wx, y: mm.wy, t0: this.time });
    }
    this.trail = this.trail.filter((q) => this.time - q.t0 < 1.2).slice(-8);
    this.trailBuf.fill(0);
    this.trail.forEach((q, k) => this.trailBuf.set([q.x, q.y, this.time - q.t0, 1], k * 4));
    this.updateStreams();
    this.dropBuf.fill(0);
    this.drops.forEach((d, k) => this.dropBuf.set([d.x, d.y, this.time - d.t0, 1], k * 4));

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
      gl.uniform1f(u.uTime, this.time);
      gl.uniform1f(u.uMotion, this.motion);
      gl.uniform1f(u.uProg, f.prog);
      gl.uniform1f(u.uStagger, f.stagger);
      gl.uniform1f(u.uCount, this.count);
      gl.uniform1f(u.uSize, this.W < 760 ? 1.15 : 1.25);
      gl.uniform1f(u.uDpr, this.dpr);
      gl.uniform1f(u.uGain, this.gain);
      gl.uniform1f(u.uHiOn, this.hiOn);
      gl.uniform1f(u.uAlarm, this.alarm);
      gl.uniform1f(u.uIntro, this.intro);
      gl.uniform1i(u.uFrom, f.from); gl.uniform1i(u.uTo, f.to);
      gl.uniform3f(u.uMouse, m.wx, m.wy, m.str * (this.motion ? 1 : 0));
      gl.uniform3f(u.uCursor, (m.x / this.W) * 2 - 1, 1 - (m.y / this.H) * 2, this.W / this.H);
      const cyw = this.cam.yaw || 0, cpt = this.cam.pitch || 0;
      gl.uniform3f(u.uCamRight, Math.cos(cyw), Math.sin(cyw), 0);
      gl.uniform3f(u.uCamUp, -Math.sin(cyw) * Math.cos(cpt), Math.cos(cyw) * Math.cos(cpt), Math.sin(cpt));
      // closer in, the lens shrinks with the view: it lifts the lights as far on screen as it does over all of Japan
      const ls = this.lensScale = this.fullDist ? Math.min(1, Math.max(0.02, this.cam.dist / this.fullDist)) : 1;
      gl.uniform3f(u.uLens, LENS_R2 * ls * ls, LENS_LIFT * ls, LENS_PUSH * ls);
      const fg = this.scene?.fog || [0.85, 1.7];                // each scene says how deep its haze lies
      gl.uniform2f(u.uFog, this.cam.dist * fg[0], this.cam.dist * fg[1]);
      const ms = this.amb[2] * (this.motion ? 1 : 0), B = this.bodies;
      gl.uniform3fv(u.uMass, [B[0][0], B[0][1], 0.75 * ms, B[1][0], B[1][1], 0.6 * ms]);
      gl.uniform4f(u.uAmb, this.amb[0], this.amb[1], this.amb[2], this.amb[3]);
      gl.uniform4fv(u.uDrops, this.dropBuf);
      gl.uniform2f(u.uSel, this.selShown, this.selStr);
      gl.uniform4fv(u.uTrail, this.trailBuf); gl.uniform1f(u.uTrailN, this.trail.length);
      gl.uniform4fv(u.uArc, this.arcBuf); gl.uniform4fv(u.uArcMeta, this.arcMeta);
      const tf = this.touchFx, ta = tf ? this.time - tf.t0 : 0;
      gl.uniform4f(u.uTouch, tf ? tf.x : 0, tf ? tf.y : 0, tf ? ta * tf.speed : 0, tf ? Math.max(0, 1 - ta / 2.4) : 0);
      const fp = this.focus;
      gl.uniform4f(u.uFocus, fp ? fp[0] : 0, fp ? fp[1] : 0, 0, fp ? 1 : 0);
      gl.uniform1f(u.uPulse, fp ? ((this.time - this.focusT) % 2.6) : 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.hiTex); gl.uniform1i(u.uHi, 0);
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.POINTS, 0, this.drawCount);
      gl.bindVertexArray(null);
      if (P) this.drawPost(P);
    }
    if (this.onFrame) this.onFrame(dt, now);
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
