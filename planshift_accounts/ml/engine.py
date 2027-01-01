"""Plan parsing and portable random forest inference. No database access or pickle."""

import heapq
import json
import math
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OPS = [
    "Seq Scan",
    "Index Scan",
    "Index Only Scan",
    "Bitmap Heap Scan",
    "Bitmap Index Scan",
    "Nested Loop",
    "Hash Join",
    "Merge Join",
    "Sort",
    "Aggregate",
    "Limit",
    "Gather",
    "Materialize",
]
FIELDS = ["Total Cost", "Plan Rows", "Plan Width", "Startup Cost"]
BASE = FIELDS + ["nodes", "depth", "largest rows", "sum rows"] + OPS
NAMES = [part + " " + key for part in ["before", "after", "change"] for key in BASE]


def root(obj):
    if isinstance(obj, list) and len(obj) == 1:
        obj = obj[0]
    if isinstance(obj, dict):
        obj = obj.get("Plan", obj)
    if not isinstance(obj, dict):
        raise ValueError("Expected one EXPLAIN JSON document per plan")
    return obj


def number(node, field):
    val = node.get(field, 0 if field in ("Plan Width", "Startup Cost") else None)
    if type(val) not in (int, float) or not (0 <= val <= 1e30):
        raise ValueError(f"Missing or invalid {field}. Use EXPLAIN with costs enabled")
    return val


def flatten(obj):
    top = root(obj)
    stack = [(top, 1)]
    depth = largest = total = count = 0
    ops = dict.fromkeys(OPS, 0)
    while stack:
        node, level = stack.pop()
        count += 1
        if level > 64 or count > 1000:
            raise ValueError("Each plan is limited to 64 levels and 1,000 nodes")
        if (
            not isinstance(node, dict)
            or not isinstance(node.get("Node Type"), str)
            or not node["Node Type"].strip()
        ):
            raise ValueError("Each node needs a Node Type")
        for key in ("Relation Name", "Index Name", "Filter"):
            if key in node and not isinstance(node[key], str):
                raise ValueError(f"{key} must be text. Paste the original EXPLAIN JSON.")
        values = [number(node, f) for f in FIELDS]
        depth = max(depth, level)
        largest = max(largest, values[1])
        total += values[1]
        if node["Node Type"] in ops:
            ops[node["Node Type"]] += 1
        kids = node.get("Plans", [])
        if not isinstance(kids, list) or len(kids) > 1000:
            raise ValueError("Plans must be an array of at most 1,000 nodes")
        stack.extend((kid, level + 1) for kid in kids)
    return [number(top, f) for f in FIELDS] + [count, depth, largest, total] + list(ops.values())


def features(before, after):
    a, b = flatten(before), flatten(after)
    return a + b + [math.log1p(y) - math.log1p(x) for x, y in zip(a, b)]


def load_model(path=ROOT / "artifacts" / "forest.json"):
    model = json.loads(Path(path).read_text(encoding="utf-8"))
    if model["names"] != NAMES or not model["trees"]:
        raise ValueError("Forest and feature schema must match")
    return model


def score(vector, model):
    # scikit-learn casts inputs to float32 before traversal.
    vector = struct.unpack(f"{len(vector)}f", struct.pack(f"{len(vector)}f", *vector))
    risk = 0
    for tree in model["trees"]:
        i = 0
        while len(tree[i]) != 1:
            col, threshold, left, right = tree[i]
            i = left if vector[col] <= threshold else right
        risk += tree[i][0]
    return risk / len(model["trees"])


def indicators(vector):
    n = len(BASE)
    a, b = vector[:n], vector[n : n * 2]
    signals = []
    for op in OPS:
        i = BASE.index(op)
        if a[i] != b[i]:
            signals.append(f"{op} count {a[i]} → {b[i]}")
    for i in (0, 1, 4, 5):
        if a[i] != b[i]:
            signals.append(f"{BASE[i]} {a[i]} → {b[i]}")
    return signals or ["No change in tracked operators or root estimates"]


def predict(before, after, model):
    v = features(before, after)
    return {"risk": score(v, model), "changes": indicators(v)}


def rank(pairs, k, model):
    def candidates():
        for pair in pairs:
            try:
                yield dict(id=pair["id"], **predict(pair["before"], pair["after"], model))
            except ValueError as exc:
                raise ValueError(f"{pair['id']}: {exc}") from exc

    return heapq.nsmallest(k, candidates(), key=lambda item: (-item["risk"], item["id"]))
