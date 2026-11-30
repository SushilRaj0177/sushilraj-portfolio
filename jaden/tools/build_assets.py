"""Builds the data files behind sushilraj.dev/jaden from a JADEN checkout.

    python3 jaden/tools/build_assets.py /path/to/JADEN

Writes, next to this folder:
  py/jaden-<version>-py3-none-any.whl   the package the page runs in the browser (via Pyodide)
  data/field.json                       every registered town's point, for the map of Japan
  data/names/<pref>.json                those towns' names, one prefecture to a file, fetched as the map needs them
  data/borders/pref.json, muni.json     the borders between prefectures, and between municipalities (cut at the
                                        coast with tools/land_japan.json.gz: Natural Earth's 1:10m land, public domain)
  data/meta.json                        versions and counts shown on the page
Then run tools/precompute.mjs (Node) for data/examples.json, the real outputs of the examples.
"""

import gzip
import json
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parent                      # .../jaden
QUANT = 0.0002                          # degrees per step for the town points (about 20 m)
SUFFIXES = {"SHI", "KU", "CHO", "MACHI", "MURA", "SON"}


def pretty_romaji(romaji: str) -> str:
    """'SAPPORO SHI CHUO KU' -> 'Chuo-ku, Sapporo-shi'; 'KAMIKAWA GUN BIEI CHO' -> 'Biei-cho'."""
    words = romaji.split()
    if "GUN" in words:                                  # drop the county
        words = words[words.index("GUN") + 1:]
    parts = []
    for w in words:
        if w in SUFFIXES and parts:
            parts[-1] += "-" + w.lower()
        else:
            parts.append(w.capitalize())
    return ", ".join(reversed(parts)) if len(parts) == 2 and parts[1].endswith("-ku") else " ".join(parts)


def pretty_pref(romaji: str) -> str:
    return romaji.split()[0].capitalize()


def build_wheel(repo: Path) -> Path:
    out = SITE / "py"
    for old in out.glob("jaden-*.whl"):
        old.unlink()
    subprocess.run([sys.executable, "-m", "pip", "wheel", str(repo), "--no-deps", "-q", "-w", str(out)], check=True)
    shutil.rmtree(repo / "build", ignore_errors=True)
    return next(out.glob("jaden-*.whl"))


def build_field(repo: Path) -> dict:
    data = repo / "src" / "jaden" / "data"
    records = json.loads((data / "municipalities.json").read_text(encoding="utf-8"))
    readings = json.loads((data / "municipality_readings.json").read_text(encoding="utf-8"))
    index = {r["lg_code"]: i for i, r in enumerate(records)}
    city_of = {(r["prefecture_code"], r["city"]): r["lg_code"] for r in records if r["entity_type"] == "designated_city"}

    towns: dict = {}
    with gzip.open(data / "towns.tsv.gz", "rt", encoding="utf-8") as f:
        next(f)
        for line in f:
            p = line.rstrip("\n").split("\t")
            towns.setdefault(p[0], []).append((float(p[6]), float(p[7])))

    munis, flat = [], []
    prev_lon = prev_lat = 0
    for r in records:
        code = r["lg_code"]
        pts = towns.get(code, [])
        rd = readings.get(code)
        parent = city_of.get((r["prefecture_code"], r["city"])) if r["entity_type"] == "administrative_ward" else None
        lat = sum(p[0] for p in pts) / len(pts) if pts else None
        lon = sum(p[1] for p in pts) / len(pts) if pts else None
        munis.append([code, r["prefecture_name"], r["name"],
                      pretty_romaji(rd["romaji"]) if rd else "", pretty_pref(rd["prefecture_romaji"]) if rd else "",
                      round(lat, 4) if lat else None, round(lon, 4) if lon else None, len(pts),
                      index[parent] if parent else -1, r["entity_type"]])
        for la, lo in pts:                              # delta-coded, so the JSON compresses well
            a, b = round(lo / QUANT), round(la / QUANT)
            flat += [a - prev_lon, b - prev_lat]
            prev_lon, prev_lat = a, b
    # a designated city's own entry has no points: give it the centre of its wards
    for m in munis:
        if m[9] == "designated_city":
            kids = [k for k in munis if k[8] == index[m[0]] and k[5] is not None]
            if kids and not m[3]:                       # 'Chuo-ku, Sapporo-shi' -> 'Sapporo-shi'
                m[3], m[4] = kids[0][3].split(", ")[-1], kids[0][4]
            if kids:
                total = sum(k[7] for k in kids)
                m[5] = round(sum(k[5] * k[7] for k in kids) / total, 4)
                m[6] = round(sum(k[6] * k[7] for k in kids) / total, 4)
    field = {"quant": QUANT,
             "fields": ["code", "pref", "name", "romaji", "pref_romaji", "lat", "lon", "count", "parent", "type"],
             "munis": munis, "points": flat}
    (SITE / "data" / "field.json").write_text(json.dumps(field, ensure_ascii=False, separators=(",", ":")),
                                               encoding="utf-8")
    return {"municipalities": len(records), "towns": sum(len(v) for v in towns.values())}


def build_names(repo: Path) -> int:
    """Each town's name, in the same order as field.json's points: for every municipality, its distinct names (kanji
    and romaji) and a [name, 丁目] pair per town. One file per prefecture, so the page fetches only what it shows."""
    data = repo / "src" / "jaden" / "data"
    records = json.loads((data / "municipalities.json").read_text(encoding="utf-8"))
    towns: dict = {}
    with gzip.open(data / "towns.tsv.gz", "rt", encoding="utf-8") as f:
        next(f)
        for line in f:
            p = line.rstrip("\n").split("\t")
            towns.setdefault(p[0], []).append((p[3], p[4], p[9]))
    out_dir = SITE / "data" / "names"
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.json"):
        old.unlink()
    by_pref: dict = {}
    for i, r in enumerate(records):
        ts = towns.get(r["lg_code"], [])
        if not ts:
            continue
        ja, en, pairs, index = [], [], [], {}
        for name, chome, romaji in ts:
            if name not in index:
                index[name] = len(ja)
                ja.append(name)
                en.append(" ".join(w.capitalize() for w in romaji.split()))
            pairs += [index[name], int(chome) if chome.isdigit() else 0]
        by_pref.setdefault(r["lg_code"][:2], {})[str(i)] = [ja, en, pairs]
    for pref, munis in by_pref.items():
        (out_dir / f"{pref}.json").write_text(json.dumps({"m": munis}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return len(by_pref)


def build_borders(repo: Path) -> int:
    """Where one municipality's towns give way to another's: the edges of the towns' Voronoi cells that separate two
    municipalities, joined into lines between the points where three meet, smoothed (the cells' zigzag is the towns'
    spacing, not the border's), cut at the coast (Natural Earth's land, and anywhere within a kilometre of a town, for
    land made since), and simplified to ~150 m. Prefecture borders go to pref.json, the rest to muni.json, each as
    {"q", "v": quantized x,y delta-coded, "p": [vertex count, municipality, municipality]...}. Needs numpy, scipy and
    Pillow."""
    import math
    from collections import defaultdict
    import numpy as np
    from PIL import Image, ImageDraw
    from scipy import ndimage
    from scipy.spatial import Voronoi
    data = repo / "src" / "jaden" / "data"
    records = json.loads((data / "municipalities.json").read_text(encoding="utf-8"))
    towns: dict = {}
    with gzip.open(data / "towns.tsv.gz", "rt", encoding="utf-8") as f:
        next(f)
        for line in f:
            p = line.rstrip("\n").split("\t")
            towns.setdefault(p[0], []).append((float(p[6]), float(p[7])))
    k = math.cos(math.radians(36.6))
    pts, mun = [], []
    for i, r in enumerate(records):                      # the field's own coordinates and municipality indexes
        for la, lo in towns.get(r["lg_code"], []):
            pts.append(((lo - 137.2) * k, la - 36.6))
            mun.append(i)
    P, M = np.array(pts), np.array(mun)
    pref = np.array([int(records[m]["lg_code"][:2]) for m in M])

    # land, on a grid of ~550 m: Natural Earth's coast (public domain), and within ~1 km of any town
    C, X0, X1, Y0, Y1 = 0.005, -11.6, 9.6, -12.8, 9.2
    W, H = int((X1 - X0) / C) + 1, int((Y1 - Y0) / C) + 1
    ne = json.loads(gzip.decompress((HERE / "land_japan.json.gz").read_bytes()))
    img = Image.new("L", (W, H), 0)
    draw = ImageDraw.Draw(img)
    px = lambda ring: [(((ring[i] - 137.2) * k - X0) / C, (Y1 - (ring[i + 1] - 36.6)) / C) for i in range(0, len(ring), 2)]
    for ring in ne["outer"]:
        draw.polygon(px(ring), fill=255)
    for ring in ne["holes"]:
        draw.polygon(px(ring), fill=0)
    land = np.array(img)[::-1] > 0
    gx, gy = ((P[:, 0] - X0) / C).astype(int), ((P[:, 1] - Y0) / C).astype(int)
    inside = (gx >= 0) & (gx < W) & (gy >= 0) & (gy < H)
    seeded = np.zeros((H, W), bool)
    seeded[gy[inside], gx[inside]] = True
    land |= ndimage.binary_dilation(seeded, structure=np.array([[0, 1, 1, 1, 0], [1, 1, 1, 1, 1], [1, 1, 1, 1, 1], [1, 1, 1, 1, 1], [0, 1, 1, 1, 0]], bool))

    def on_land(xy):
        i, j = ((xy[:, 0] - X0) / C).astype(int), ((xy[:, 1] - Y0) / C).astype(int)
        ok = (i >= 0) & (i < W) & (j >= 0) & (j < H)
        out = np.zeros(len(xy), bool)
        out[ok] = land[j[ok], i[ok]]
        return out

    # the cells' edges between two municipalities
    _, first = np.unique(P.round(7), axis=0, return_index=True)
    dup = np.setdiff1d(np.arange(len(P)), first)
    P[dup] += np.random.default_rng(1).normal(0, 1e-5, (len(dup), 2))      # identical points would break the diagram
    V = Voronoi(P)
    VV, rp, rv = V.vertices, V.ridge_points, np.array(V.ridge_vertices)
    a, b = rp[:, 0], rp[:, 1]
    finite = (rv[:, 0] >= 0) & (rv[:, 1] >= 0)
    radius = np.maximum(np.linalg.norm(VV[np.maximum(rv[:, 0], 0)] - P[a], axis=1), np.linalg.norm(VV[np.maximum(rv[:, 1], 0)] - P[a], axis=1))
    idx = np.nonzero(finite & (M[a] != M[b]) & (radius < 0.4))[0]
    E = rv[idx]
    pairs = [tuple(sorted((int(M[a[j]]), int(M[b[j]])))) for j in idx]
    is_pref = pref[a[idx]] != pref[b[idx]]

    # joined into lines that run from one meeting point (or change of neighbour) to the next
    adj = defaultdict(list)
    for e, (u, v) in enumerate(E):
        adj[u].append(e)
        adj[v].append(e)
    fixed = lambda v: len(adj[v]) != 2 or pairs[adj[v][0]] != pairs[adj[v][1]]
    seen = np.zeros(len(E), bool)
    chains = []

    def walk(v, e):
        vs = [v]
        while True:
            seen[e] = True
            u, w = E[e]
            v = w if u == v else u
            vs.append(v)
            if fixed(v):
                return vs
            e = adj[v][0] if adj[v][1] == e else adj[v][1]
            if seen[e]:
                return vs
    for v in list(adj):
        if fixed(v):
            for e in adj[v]:
                if not seen[e]:
                    chains.append((walk(v, e), pairs[e], bool(is_pref[e])))
    for e in range(len(E)):                               # closed rings round an enclave
        if not seen[e]:
            chains.append((walk(E[e][0], e), pairs[e], bool(is_pref[e])))

    # smoothed: each point between two others moves toward their middle, four times; meeting points stay put
    X = VV.copy()
    mid = {vs[i]: (vs[i - 1], vs[i + 1]) for vs, _, _ in chains for i in range(1, len(vs) - 1)}
    ids = np.fromiter(mid.keys(), np.int64)
    n1, n2 = np.array([mid[v][0] for v in ids]), np.array([mid[v][1] for v in ids])
    for _ in range(4):
        X[ids] = 0.5 * X[ids] + 0.25 * (X[n1] + X[n2])

    def simplify(xy, tol=0.0015):                         # Douglas-Peucker
        keep = np.zeros(len(xy), bool)
        keep[0] = keep[-1] = True
        stack = [(0, len(xy) - 1)]
        while stack:
            i, j = stack.pop()
            if j <= i + 1:
                continue
            d = xy[j] - xy[i]
            L = math.hypot(d[0], d[1])
            q = xy[i + 1:j] - xy[i]
            dist = np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / L if L > 1e-12 else np.hypot(q[:, 0], q[:, 1])
            m = int(np.argmax(dist))
            if dist[m] > tol:
                keep[i + 1 + m] = True
                stack += [(i, i + 1 + m), (i + 1 + m, j)]
        return xy[keep]

    # cut at the coast: each line walked in ~220 m steps, kept where it is on land; a scrap cut off at both ends and
    # shorter than ~1.5 km (a border crossing a channel between islands) is dropped
    pieces = {}
    for vs, pair, at_pref in chains:
        xy = X[vs]
        steps = [xy[:1]]
        for A, B in zip(xy[:-1], xy[1:]):
            n = max(1, math.ceil(math.hypot(*(B - A)) / 0.002))
            steps.append(A + (B - A) * (np.arange(1, n + 1)[:, None] / n))
        fine = np.concatenate(steps)
        ok = on_land(fine)
        i = 0
        while i < len(fine):
            if not ok[i]:
                i += 1
                continue
            j = i
            while j + 1 < len(fine) and ok[j + 1]:
                j += 1
            run = fine[i:j + 1]
            cut = i > 0 and j < len(fine) - 1
            length = float(np.hypot(*np.diff(run, axis=0).T).sum()) if len(run) > 1 else 0.0
            if len(run) > 1 and not (cut and length < 0.014):
                pieces.setdefault("pref" if at_pref else "muni", []).append((simplify(run), pair))
            i = j + 1

    out_dir = SITE / "data" / "borders"
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.json"):
        old.unlink()
    for key, ps in pieces.items():
        ps.sort(key=lambda t: (round(float(t[0][0, 1]) * 4), float(t[0][0, 0])))      # neighbours together: smaller steps
        q = np.round(np.concatenate([xy for xy, _ in ps]) / 1e-4).astype(np.int64)
        flat = np.diff(np.vstack([[0, 0], q]), axis=0).ravel().tolist()
        meta = [x for xy, (m1, m2) in ps for x in (len(xy), m1, m2)]
        (out_dir / f"{key}.json").write_text(json.dumps({"q": 1e-4, "v": flat, "p": meta}, separators=(",", ":")), encoding="utf-8")
    return sum(len(ps) for ps in pieces.values())


def main() -> None:
    repo = Path(sys.argv[1] if len(sys.argv) > 1 else "../JADEN").resolve()
    if "--names-only" in sys.argv:
        print(build_names(repo), "prefecture name files")
        return
    if "--borders-only" in sys.argv:
        print(build_borders(repo), "border lines")
        return
    wheel = build_wheel(repo)
    counts = build_field(repo)
    build_names(repo)
    build_borders(repo)
    commit = subprocess.run(["git", "-C", str(repo), "rev-parse", "--short", "HEAD"], capture_output=True,
                            text=True, check=True).stdout.strip()
    meta = {"wheel": wheel.name, "wheel_bytes": wheel.stat().st_size, "jaden_version": wheel.name.split("-")[1],
            "jaden_commit": commit, "pyodide": "0.29.5",
            "built": datetime.now(timezone.utc).strftime("%Y-%m-%d"), **counts}
    (SITE / "data" / "meta.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    print(json.dumps(meta))


if __name__ == "__main__":
    main()
