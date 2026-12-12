// The page's handle on JADEN running in a worker.
export const PYODIDE_BASE = "https://cdn.jsdelivr.net/pyodide/v0.29.5/full/";

export class Engine extends EventTarget {
  constructor(meta) {
    super();
    this.meta = meta;
    this.state = "idle";           // idle, loading, ready, error
    this.phase = "idle";
    this.progress = 0;
    this.info = null;
    this.warm = new Set();
    this.pending = new Map();
    this.backlog = [];
    this.seq = 0;
  }

  start() {
    if (this.worker) return;
    if (!this.meta || !this.meta.wheel) { this.wantStart = true; return; }   // page data not loaded yet
    this.state = "loading"; this.phase = "download";
    this.worker = new Worker(new URL("./worker.js", import.meta.url));
    this.worker.onmessage = (e) => this.onMessage(e.data);
    this.worker.onerror = (e) => this.fail(e.message || "worker error");
    const base = new URL("../", import.meta.url);
    this.worker.postMessage({
      type: "init", pyodideBase: PYODIDE_BASE,
      wheelUrl: new URL(`py/${this.meta.wheel}?v=${this.meta.jaden_commit || ""}`, base).href, wheelBytes: this.meta.wheel_bytes,
      webUrl: new URL("py/jaden_web.py?v=c7", base).href,
    });
    for (const m of this.backlog.splice(0)) this.worker.postMessage(m);
    this.emit();
  }

  retry() {
    if (this.worker) this.worker.terminate();
    this.worker = null;
    for (const [, p] of this.pending) p.reject(new Error("restarted"));
    this.pending.clear();
    this.start();
  }

  fail(message) {
    this.state = "error"; this.phase = "error"; this.error = message;
    for (const [, p] of this.pending) p.reject(new Error(message));
    this.pending.clear();
    this.emit();
  }

  onMessage(m) {
    if (m.type === "status") {
      this.phase = m.phase;
      if (m.phase === "download" && m.total) this.progress = Math.min(1, m.loaded / m.total);
      if (m.phase === "ready") { this.state = "ready"; this.info = m.info; this.progress = 1; }
      if (m.phase === "error") return this.fail(m.message);
      this.emit();
    } else if (m.type === "warm") {
      this.warm.add(m.name);
      this.dispatchEvent(new CustomEvent("warm", { detail: m.name }));
    } else if (m.type === "result") {
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      if (m.dropped) p.reject(Object.assign(new Error("superseded"), { dropped: true }));
      else p.resolve({ ok: m.ok, data: m.data, ms: m.ms });
    }
  }

  emit() { this.dispatchEvent(new CustomEvent("change")); }

  // key: requests with the same key replace each other while queued (hover, autocomplete)
  call(path, params, key) {
    if (this.state === "error") {                       // a failed engine answers at once instead of never
      return Promise.reject(Object.assign(new Error(this.error || "engine unavailable"), { engine: true }));
    }
    if (!this.worker) this.start();
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const msg = { type: "call", id, path, params, key };
      if (this.worker) this.worker.postMessage(msg); else this.backlog.push(msg);
    });
  }
}
