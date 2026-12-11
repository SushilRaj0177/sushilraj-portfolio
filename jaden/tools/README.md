# Rebuilding the JADEN page's data

The page at `/jaden/` runs the real JADEN package in the browser with [Pyodide](https://pyodide.org) 0.29.5.
When JADEN changes, rebuild the files it uses from a checkout of the JADEN repository:

```bash
python3 jaden/tools/build_assets.py ../JADEN       # py/jaden-*.whl, data/field.json, data/meta.json
npm install pyodide@0.29.5                         # once, anywhere
node jaden/tools/precompute.mjs node_modules/pyodide  # data/examples.json
```

- `py/jaden-*.whl` is the package the page loads; `py/jaden_web.py` is the small bridge from the page to
  JADEN's own API code (`jaden.server.JadenApi`), so the page shows what `jaden serve` returns.
- `data/field.json` holds every registered town's point (MLIT's town list, as bundled with JADEN), drawn as the
  map of Japan.
- `data/examples.json` holds the examples' real outputs, computed by the same wheel under Pyodide. The page shows
  them before the engine has loaded; after that, every result is computed on the visitor's device.
- `og.html` renders the link preview: serve the repository, open it at 1200×630, wait for `body[data-ready]`
  (the map is the page's own, with the 93 places of 錦町 lit) and save a screenshot as `../og.jpg`.
