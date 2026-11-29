// sushilraj.dev/jaden — the footer's jade: a magatama (勾玉), the comma-shaped jade bead of ancient Japan, raymarched in
// WebGL2. It turns and floats on its own and leans toward the pointer; the pointer ripples the stone like liquid jade,
// and when the pointer leaves it springs back, with a little overshoot, to its exact form.

const stage = document.getElementById("jadeStage");
const canvas = stage?.querySelector("canvas");
const gl = canvas?.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "high-performance" });
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

const VS = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uRot;     // the stone's yaw, pitch, and how far it has floated up
uniform vec4 uHover;   // where the pointer meets the stone (world space) and how strongly it ripples
out vec4 o;

mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

// The magatama: a tube swept clockwise round a small circle from the head (top) to the tip of the tail, thick at the
// head and tapering to a point, a little flatter than round, with the bead's hole through the head.
const float TH0 = 1.5708, SWEEP = 4.1888, RS = 0.55;
float magatama(vec3 p) {
  p.xy += vec2(0.16, 0.21);                           // the stone's middle at the origin
  // the swept tube where the point lies within the sweep, united with round caps at the head and the tip
  float u = mod(TH0 - atan(p.y, p.x) + 6.2832, 6.2832);
  vec3 f = vec3(1.0, 1.0, 1.18);
  float body = 1e9;
  if (u <= SWEEP) {
    float s = u / SWEEP, th = TH0 - s * SWEEP;
    body = length((p - vec3(RS * cos(th), RS * sin(th), 0.0)) * f) / 1.18 - mix(0.6, 0.05, pow(s, 0.9));
  }
  float tip = TH0 - SWEEP;
  body = min(body, length((p - vec3(0.0, RS, 0.0)) * f) / 1.18 - 0.6);
  body = min(body, length((p - vec3(RS * cos(tip), RS * sin(tip), 0.0)) * f) / 1.18 - 0.05);
  float hole = length(p.xy - vec2(0.0, RS)) - 0.12;
  return max(body, -hole);
}

vec3 toStone(vec3 p) { return rotX(-uRot.y) * rotY(-uRot.x) * (p - vec3(0.0, uRot.z, 0.0)); }

float map(vec3 p) {
  // the pointer's ripple runs out from where it touches, in world space, so it stays under the pointer as the stone turns
  vec3 dh = p - uHover.xyz;
  float fall = exp(-dot(dh, dh) / 0.35);
  p += normalize(dh + 1e-4) * uHover.w * fall * sin(length(dh) * 14.0 - uTime * 7.0) * 0.075;
  return magatama(toStone(p));
}

vec3 normalAt(vec3 p) {
  const vec2 e = vec2(1.0, -1.0) * 0.0015;
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 ro = vec3(0.0, 0.0, 3.6), rd = normalize(vec3(uv * 0.74, -1.0));
  // march only inside the stone's bounding sphere
  float b = dot(ro, rd), c = dot(ro, ro) - 1.75 * 1.75, h = b * b - c;
  if (h < 0.0) { o = vec4(0.0); return; }
  h = sqrt(h);
  float t = max(0.0, -b - h), tEnd = -b + h, minD = 1e9;
  bool hit = false;
  for (int i = 0; i < 100; i++) {
    float d = map(ro + rd * t);
    minD = min(minD, d);
    if (d < 0.0012) { hit = true; break; }
    t += d * 0.72;
    if (t > tEnd) break;
  }
  if (!hit) {                                         // a jade aura round the stone
    float glow = exp(-max(minD, 0.0) * 9.0) * (0.24 + 0.06 * sin(uTime * 1.2));
    o = vec4(vec3(0.18, 0.83, 0.6) * glow, glow);
    return;
  }
  vec3 p = ro + rd * t, n = normalAt(p), L = normalize(vec3(-0.5, 0.8, 0.6));
  // jade: deep green, mottled and veined, lit through where the stone is thin
  vec3 q = toStone(p);
  float m = noise(q * 2.4) * 0.6 + noise(q * 7.0) * 0.4;                       // soft clouds in the stone
  float vein = smoothstep(0.035, 0.0, abs(noise(q * 3.0 + vec3(0.0, 0.0, 3.0)) - 0.5)) * 0.55;   // fine pale veins
  vec3 deep = vec3(0.02, 0.24, 0.16), light = vec3(0.32, 0.88, 0.64);
  vec3 base = mix(deep, light, 0.22 + m * 0.3) + vein * vec3(0.30, 0.50, 0.40);
  float thick = clamp(-map(p - n * 0.22) / 0.22, 0.0, 1.0);
  float dif = pow(dot(n, L) * 0.5 + 0.5, 2.0);
  float fres = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  float spec = pow(max(dot(reflect(rd, n), L), 0.0), 60.0);
  float pulse = 0.5 + 0.5 * sin(uTime * 1.2);
  vec3 col = base * (0.25 + 0.85 * dif) + light * (1.0 - thick) * (0.35 + 0.25 * pulse)
           + vec3(0.5, 1.0, 0.82) * fres * 0.55 + vec3(0.9, 1.0, 0.95) * spec * 0.8;
  vec3 dp = p - uHover.xyz;
  col += light * abs(uHover.w) * exp(-dot(dp, dp) / 0.12) * 0.35;   // the touched spot glows
  o = vec4(col, 1.0);
}`;

function program() {
  const make = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, make(gl.VERTEX_SHADER, VS)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

if (stage && gl) {
  try {
    const prog = program(), vao = gl.createVertexArray();
    const u = Object.fromEntries(["uRes", "uTime", "uRot", "uHover"].map((n) => [n, gl.getUniformLocation(prog, n)]));
    const scale = Math.min(devicePixelRatio || 1, 1.5) * 0.85;
    let W = 1, H = 1, visible = false, raf = 0, last = 0, time = 2;
    let hovering = false, hp = [0, 0, 0], amp = 0, vel = 0, lean = [0, 0];

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width * scale)); H = Math.max(1, Math.round(r.height * scale));
      canvas.width = W; canvas.height = H;
      if (reduced) draw();
    };
    const draw = () => {
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog); gl.bindVertexArray(vao);
      gl.uniform2f(u.uRes, W, H);
      gl.uniform1f(u.uTime, time);
      gl.uniform3f(u.uRot, time * 0.35 + lean[0], 0.22 * Math.sin(time * 0.4) + lean[1], 0.06 * Math.sin(time * 0.8));
      gl.uniform4f(u.uHover, hp[0], hp[1], hp[2], amp);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const tick = (now) => {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
      time += dt;
      // an underdamped spring: the ripple swells while the pointer is on the stone, then settles back to nothing
      vel += ((hovering ? 1 : 0) - amp) * 60 * dt - vel * 7 * dt;
      amp += vel * dt;
      if (!hovering && Math.abs(amp) < 1e-3 && Math.abs(vel) < 1e-3) { amp = 0; vel = 0; }
      const k = 1 - Math.exp(-dt * 4);
      lean[0] += ((hovering ? hp[0] * 0.35 : 0) - lean[0]) * k;
      lean[1] += ((hovering ? -hp[1] * 0.3 : 0) - lean[1]) * k;
      draw();
      raf = visible ? requestAnimationFrame(tick) : 0;
    };
    // the pointer meets the stone on the plane through its middle, facing the camera
    const aim = (e) => {
      const r = canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) - r.width / 2) / r.height, y = (r.height / 2 - (e.clientY - r.top)) / r.height;
      const d = [x * 0.74, y * 0.74, -1], tz = 3.6 / 1;          // camera at z 3.6; the plane z 0
      hp = [d[0] * tz, d[1] * tz, 0];
      hovering = Math.hypot(hp[0], hp[1]) < 1.15;
    };
    canvas.addEventListener("pointermove", aim, { passive: true });
    canvas.addEventListener("pointerdown", aim, { passive: true });
    canvas.addEventListener("pointerleave", () => { hovering = false; });
    canvas.addEventListener("pointerup", (e) => { if (e.pointerType === "touch") hovering = false; });
    new ResizeObserver(resize).observe(canvas);
    resize();
    if (reduced) draw();
    else new IntersectionObserver((es) => {
      visible = es.some((e) => e.isIntersecting);
      if (visible && !raf) { last = 0; raf = requestAnimationFrame(tick); }
    }, { rootMargin: "120px" }).observe(stage);
    window.__jade = { get amp() { return amp; }, get hovering() { return hovering; } };
  } catch (err) {
    stage.hidden = true;                                  // no WebGL2 or the shader would not build: the footer goes on without it
  }
} else if (stage) stage.hidden = true;
