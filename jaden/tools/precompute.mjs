// Runs the page's examples through the same wheel the page loads, inside Pyodide under Node, and saves the
// real outputs to data/examples.json. The page shows these at once, before the engine has loaded in the
// visitor's browser; once it has, every result comes from the visitor's own device.
//
//   npm install pyodide@0.29.5          (anywhere; pass its folder below)
//   node jaden/tools/precompute.mjs path/to/node_modules/pyodide

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, "..");
const pyodideDir = path.resolve(process.argv[2] || "node_modules/pyodide");
const { loadPyodide } = await import(pathToFileURL(path.join(pyodideDir, "pyodide.mjs")).href);

export const EXAMPLES = [
  // tool, id, path, params
  ["normalize", "shiba", "/v1/normalize", { q: "港区芝公園4-2-8" }],
  ["normalize", "nishiki", "/v1/normalize", { q: "錦町1-2" }],
  ["normalize", "kyoto", "/v1/normalize", { q: "京都市中京区寺町通御池上る上本能寺前町488" }],
  ["normalize", "sapporo", "/v1/normalize", { q: "札幌市中央区北1条西2丁目" }],
  ["normalize", "fullwidth", "/v1/normalize", { q: "〒105-0011 東京都港区芝公園４－２－８" }],
  ["normalize", "kanji", "/v1/normalize", { q: "東京都港区芝公園四丁目二番八号" }],
  ["normalize", "fuchu", "/v1/normalize", { q: "府中市宮西町2-24" }],
  ["normalize", "merged", "/v1/normalize", { q: "埼玉県鳩ヶ谷市里1650" }],
  ["normalize", "kana", "/v1/normalize", { q: "とうきょうとみなとくしばこうえん4-2-8" }],
  ["normalize", "typo", "/v1/normalize", { q: "東京都港区芝公圓4-2-8" }],
  ["normalize", "typofix", "/v1/normalize", { q: "東京都港区芝公圓4-2-8", fix: "1" }],
  ["normalize", "rural", "/v1/normalize", { q: "長野県長野市大字南長野字幅下692-2" }],
  ["normalize", "notaddr", "/v1/normalize", { q: "東京タワー" }],
  ["normalize", "osaka", "/v1/normalize", { q: "大阪市北区梅田3-1-3" }],
  ["normalize", "naha", "/v1/normalize", { q: "沖縄県那覇市泉崎1-2-2" }],
  ["normalize", "kasumi", "/v1/normalize", { q: "千代田区霞ヶ関1丁目1番1号" }],
  ["resolve", "nishiki", "/v1/resolve", { q: "錦町1-2", limit: 60 }],
  ["resolve", "sapporo", "/v1/resolve", { q: "南3条東1-2-1", limit: 60 }],
  ["resolve", "sakae", "/v1/resolve", { q: "栄町1-1", limit: 60 }],
  ["resolve", "shiba", "/v1/resolve", { q: "芝公園4-2-8", limit: 60 }],
  ["compare", "same", "/v1/compare", { a: "東京都港区芝公園4-2-8", b: "港区芝公園四丁目２番８号" }],
  ["compare", "variant", "/v1/compare", { a: "東京都千代田区霞が関1-1-1", b: "千代田区霞ヶ関1丁目1番1号" }],
  ["compare", "diff", "/v1/compare", { a: "東京都港区芝公園4-2-8", b: "東京都港区芝公園4-2-9" }],
  ["extract", "email", "/v1/extract", { text: "お世話になっております。来週の打ち合わせは東京都港区芝公園4-2-8の会議室で行います。資料は〒530-0001 大阪府大阪市北区梅田3-1-3までお送りください。" }],
  ["extract", "label", "/v1/extract", { text: "Ship to: 〒060-0001 札幌市中央区北1条西2丁目 / Return to: 福岡市中央区天神1-8-1 (2F)" }],
  ["postal", "shiba", "/v1/postal", { code: "105-0011" }],
  ["postal", "sapporo", "/v1/postal", { code: "060-0001" }],
  ["postal", "naha", "/v1/postal", { code: "900-0006" }],
  ["history", "hatogaya", "/x/history", { q: "112267" }],
  ["history", "hamamatsu", "/x/history", { q: "221350" }],
  ["history", "kasahara", "/x/history", { q: "岐阜県多治見市笠原町2950" }],
  ["audit", "retired", "/x/audit", { address: "埼玉県鳩ヶ谷市里1650", code: "112267" }],
  ["audit", "ok", "/x/audit", { address: "東京都港区芝公園4-2-8", code: "131032" }],
  ["audit", "conflict", "/x/audit", { address: "東京都港区芝公園4-2-8", code: "131016" }],
  ["suggest", "shiba", "/v1/suggest", { q: "東京都港区芝", limit: 8 }],
  ["reverse", "tower", "/v1/reverse", { lat: 35.6586, lon: 139.7454 }],
];

const meta = JSON.parse(fs.readFileSync(path.join(site, "data", "meta.json"), "utf8"));
const py = await loadPyodide({ indexURL: pyodideDir + "/" });
const purelib = py.runPython("import sysconfig; sysconfig.get_paths()['purelib']");
py.unpackArchive(new Uint8Array(fs.readFileSync(path.join(site, "py", meta.wheel))), "zip", { extractDir: purelib });
py.FS.writeFile(purelib + "/jaden_web.py", fs.readFileSync(path.join(site, "py", "jaden_web.py"), "utf8"));
const web = py.pyimport("jaden_web");

const items = {};
for (const [tool, id, p, params] of EXAMPLES) {
  const out = JSON.parse(web.call(p, JSON.stringify(params)));
  if (!out.ok) console.error("example failed:", tool, id, JSON.stringify(out.data));
  delete out.ms;                                   // timings come from the visitor's device, not this build
  items[`${tool}:${id}`] = { tool, id, path: p, params, ...out };
}
const info = JSON.parse(web.info());
fs.writeFileSync(path.join(site, "data", "examples.json"),
  JSON.stringify({ jaden_version: meta.jaden_version, jaden_commit: meta.jaden_commit, python: info.python,
                   data: info.data, items }));
console.log(`${Object.keys(items).length} examples written (Python ${info.python})`);
