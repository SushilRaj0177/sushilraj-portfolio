"""The page's bridge to JADEN, run inside the browser by Pyodide.

Every call goes through JADEN's own API code (jaden.server.JadenApi), so the page shows exactly what
`jaden serve` would return. A few extra calls (/x/...) cover the history and audit tools and the map.
"""

import dataclasses
import json
import time

from jaden.server import ApiError, JadenApi

_api = JadenApi()


def _muni(code):
    """A municipality code with its name, for codes that exist today."""
    from jaden import get_registry
    rec = get_registry().get_municipality_by_code(code)
    return {"code": code, "name": (rec.prefecture_name + rec.name) if rec else None}


def _history(params):
    from jaden.history import code_change, current_codes, former_municipality
    q = str(params.get("q", "")).strip()
    if not q:
        raise ApiError(400, "missing_parameter", "parameter 'q' is required")
    digits = q.replace("-", "")
    if digits.isdigit() and len(digits) in (5, 6):
        change = code_change(digits)
        current = current_codes(digits)
        return {
            "kind": "code",
            "query": q,
            "change": dataclasses.asdict(change) if change else None,
            "current": [_muni(c) for c in current],
            "is_current": bool(current) and change is None,
        }
    former = former_municipality(q)
    record = _api.handle("/v1/normalize", {"q": q})
    return {
        "kind": "address",
        "query": q,
        "former": dataclasses.asdict(former) if former else None,
        "successors": [_muni(c) for c in former.successors] if former else [],
        "today": {"canonical": record.get("canonical"), "lg_code": record.get("lg_code"),
                  "status": record.get("status"), "location": record.get("location"),
                  "warnings": record.get("warnings") or []},
    }


def _audit(params):
    from jaden.audit import check_record
    address = str(params.get("address", "")).strip()
    code = str(params.get("code", "")).strip()
    if not address or not code:
        raise ApiError(400, "missing_parameter", "both 'address' and 'code' are required")
    result = dataclasses.asdict(check_record(address, code))
    codes = {result.get("claimed_code"), result.get("resolved_code"), result.get("suggested_code"),
             *result.get("claimed_current", ())}
    result["names"] = {c: _muni(c)["name"] for c in codes if c}
    return result


_EXTRA = {"/x/history": _history, "/x/audit": _audit}


def call(path, params_json):
    """Runs one request and returns {"ok", "data", "ms"} as JSON text."""
    params = json.loads(params_json) if params_json else {}
    started = time.perf_counter()
    try:
        handler = _EXTRA.get(path)
        data = handler(params) if handler else _api.handle(path, params)
        ok = True
    except ApiError as exc:
        data, ok = {"error": {"code": exc.code, "message": exc.message, "status": exc.status}}, False
    except Exception as exc:  # anything else is a bug worth seeing, not a blank result
        data, ok = {"error": {"code": "internal", "message": f"{type(exc).__name__}: {exc}"}}, False
    ms = (time.perf_counter() - started) * 1000
    return json.dumps({"ok": ok, "data": data, "ms": round(ms, 3)}, ensure_ascii=False, default=list)


def info():
    data = _api.handle("/v1", {})
    import sys
    data["python"] = sys.version.split()[0]
    return json.dumps(data, ensure_ascii=False)
