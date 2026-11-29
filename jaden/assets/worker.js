// Runs JADEN in this worker: Python (Pyodide) plus the same wheel anyone can pip install.
// Nothing typed on the page leaves the browser; the only downloads are Python, the wheel and its data.

let web = null;
let ready = false;
const queue = [];          // visitor requests, served before any warm-up
const warmups = [];        // first-use costs paid in idle time: indexes for the map, probabilities, autocomplete
let busy = false;

const post = (msg) => self.postMessage(msg);

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") init(m).catch((err) => post({ type: "status", phase: "error", message: String(err && err.message || err) }));
  else if (m.type === "call") {
    if (m.key) {                                            // only the latest request of a kind matters
      for (let i = queue.length - 1; i >= 0; i--) if (queue[i].key === m.key) {
        post({ type: "result", id: queue[i].id, ok: false, dropped: true, data: null });
        queue.splice(i, 1);
      }
    }
    queue.push(m);
    pump();
  }
};

async function fetchBytes(url, expected, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const total = Number(res.headers.get("content-length")) || expected || 0;
  if (!res.body || !res.body.getReader) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader(), chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); loaded += value.length;
    onProgress(loaded, Math.max(total, loaded));
  }
  const out = new Uint8Array(loaded);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

async function init({ pyodideBase, wheelUrl, wheelBytes, webUrl }) {
  post({ type: "status", phase: "download", loaded: 0, total: wheelBytes });
  importScripts(pyodideBase + "pyodide.js");
  const t0 = performance.now();
  const pyP = loadPyodide({ indexURL: pyodideBase, stdout: () => {}, stderr: () => {} }).then((py) => {
    post({ type: "status", phase: "python-ready" });
    return py;
  });
  const wheelP = fetchBytes(wheelUrl, wheelBytes, (loaded, total) => post({ type: "status", phase: "download", loaded, total }));
  const webP = fetch(webUrl).then((r) => r.text());
  const [py, wheel, src] = await Promise.all([pyP, wheelP, webP]);
  post({ type: "status", phase: "python" });
  const purelib = py.runPython("import sysconfig; sysconfig.get_paths()['purelib']");
  py.unpackArchive(wheel, "zip", { extractDir: purelib });
  py.FS.writeFile(purelib + "/jaden_web.py", src);
  post({ type: "status", phase: "towns" });
  await tick();
  web = py.pyimport("jaden_web");
  web.call("/v1/normalize", JSON.stringify({ q: "東京都港区芝公園4-2-8" }));      // loads the towns and postal codes
  const info = JSON.parse(web.info());
  info.pyodide = py.version;
  info.load_ms = Math.round(performance.now() - t0);
  ready = true;
  post({ type: "status", phase: "ready", info });
  warmups.push(["reverse", "/v1/reverse", { lat: 35.6586, lon: 139.7454 }],
    ["resolve", "/v1/resolve", { q: "錦町1番2号" }],
    ["postal", "/v1/postal", { code: "105-0011" }],
    ["suggest", "/v1/suggest", { q: "しば" }]);
  pump();
}

const tick = () => new Promise((r) => setTimeout(r, 0));

async function pump() {
  if (!ready || busy) return;
  busy = true;
  try {
    for (;;) {
      if (queue.length) {
        const m = queue.shift();
        let out;
        try { out = JSON.parse(web.call(m.path, JSON.stringify(m.params || {}))); }
        catch (err) { out = { ok: false, data: { error: { code: "internal", message: String(err && err.message || err) } } }; }
        post({ type: "result", id: m.id, ...out });
      } else if (warmups.length) {
        const [name, path, params] = warmups.shift();
        try { web.call(path, JSON.stringify(params)); } catch (err) { /* a failed warm-up only costs time later */ }
        post({ type: "warm", name });
      } else break;
      await tick();                                         // let new requests arrive between calls
    }
  } finally { busy = false; }
}
