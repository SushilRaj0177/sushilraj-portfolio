"""Builds the data files behind sushilraj.dev/jaden from a JADEN checkout.

    python3 jaden/tools/build_assets.py /path/to/JADEN

Writes, next to this folder:
  py/jaden-<version>-py3-none-any.whl   the package the page runs in the browser (via Pyodide)
  data/field.json                       every registered town's point, for the map of Japan
  data/names/<pref>.json                those towns' names, one prefecture to a file, fetched as the map needs them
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


def main() -> None:
    repo = Path(sys.argv[1] if len(sys.argv) > 1 else "../JADEN").resolve()
    if "--names-only" in sys.argv:
        print(build_names(repo), "prefecture name files")
        return
    wheel = build_wheel(repo)
    counts = build_field(repo)
    build_names(repo)
    commit = subprocess.run(["git", "-C", str(repo), "rev-parse", "--short", "HEAD"], capture_output=True,
                            text=True, check=True).stdout.strip()
    meta = {"wheel": wheel.name, "wheel_bytes": wheel.stat().st_size, "jaden_version": wheel.name.split("-")[1],
            "jaden_commit": commit, "pyodide": "0.29.5",
            "built": datetime.now(timezone.utc).strftime("%Y-%m-%d"), **counts}
    (SITE / "data" / "meta.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    print(json.dumps(meta))


if __name__ == "__main__":
    main()
