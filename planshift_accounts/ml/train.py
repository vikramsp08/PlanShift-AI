"""Fit on Storefront and Transit. Evaluate once on the held-out Helpdesk domain."""

import argparse
import gzip
import json
from pathlib import Path
import platform

from .engine import ROOT, NAMES, FIELDS, OPS, features, score

SEED = 31
HOLDOUT = "Helpdesk"


def label(row):
    a, b = row["before"]["ms"], row["after"]["ms"]
    return int(b >= max(2 * a, a + 1))


def vector(row):
    return features(row["before"]["plan"], row["after"]["plan"])


def export_forest(rf):
    trees = []
    for estimator in rf.estimators_:
        t = estimator.tree_
        nodes = []
        for i in range(t.node_count):
            if t.children_left[i] == -1:
                values = t.value[i, 0]
                nodes.append([float(values[1] / values.sum())])
            else:
                nodes.append(
                    [
                        int(t.feature[i]),
                        float(t.threshold[i]),
                        int(t.children_left[i]),
                        int(t.children_right[i]),
                    ]
                )
        trees.append(nodes)
    return dict(names=NAMES, fields=FIELDS, ops=OPS, trees=trees)


def neural(x, y, test):
    import torch
    from torch import nn
    from sklearn.preprocessing import StandardScaler

    torch.manual_seed(SEED)
    torch.set_num_threads(1)
    scale = StandardScaler()
    x = torch.tensor(scale.fit_transform(x), dtype=torch.float32)
    y = torch.tensor(y, dtype=torch.float32)
    test = torch.tensor(scale.transform(test), dtype=torch.float32)
    net = nn.Sequential(
        nn.Linear(x.size(1), 32), nn.ReLU(), nn.Linear(32, 12), nn.ReLU(), nn.Linear(12, 1)
    )
    opt = torch.optim.AdamW(net.parameters(), lr=0.008)
    loss = nn.BCEWithLogitsLoss()
    for _ in range(100):
        opt.zero_grad()
        error = loss(net(x).squeeze(1), y)
        error.backward()
        opt.step()
    with torch.no_grad():
        return torch.sigmoid(net(test)).flatten().tolist()


def evaluate(rows, values):
    from sklearn.metrics import average_precision_score, roc_auc_score

    y = [label(row) for row in rows]
    order = sorted(range(len(rows)), key=lambda i: (-values[i], rows[i]["id"]))
    metrics = {
        "averagePrecision": round(float(average_precision_score(y, values)), 5),
        "rocAuc": round(float(roc_auc_score(y, values)), 5),
        "budgets": [],
    }
    for pct in (5, 10, 20, 25, 30, 50):
        k = max(1, len(rows) * pct // 100)
        hits = sum(y[i] for i in order[:k])
        metrics["budgets"].append(
            dict(percent=pct, k=k, hits=hits, recall=hits / sum(y), precision=hits / k)
        )
    return metrics


def train(source, dest, full):
    import sklearn
    import numpy as np
    from sklearn.ensemble import RandomForestClassifier

    versions = dict(
        python=platform.python_version(), sklearn=sklearn.__version__, numpy=np.__version__
    )
    with gzip.open(source, "rt", encoding="utf8") as fp:
        data = json.load(fp)
    train_rows = [row for row in data["rows"] if row["domain"] != HOLDOUT]
    test = [row for row in data["rows"] if row["domain"] == HOLDOUT]
    x = np.array([vector(r) for r in train_rows])
    y = np.array([label(r) for r in train_rows])
    z = np.array([vector(r) for r in test])
    if len(set(y)) < 2 or len(set(map(label, test))) < 2:
        raise ValueError("Collect both regression and non-regression examples in each split")
    rf = RandomForestClassifier(
        n_estimators=96, max_depth=8, min_samples_leaf=3, n_jobs=1, random_state=SEED
    ).fit(x, y)
    forest = export_forest(rf)
    predicted = [score(v, forest) for v in z]
    np.testing.assert_allclose(predicted, rf.predict_proba(z)[:, 1], atol=1e-9)
    values = {
        "Random forest": predicted,
        "Cost ratio": [
            (r["after"]["plan"]["Total Cost"] + 1) / (r["before"]["plan"]["Total Cost"] + 1)
            for r in test
        ],
    }
    if full:
        import xgboost
        import torch

        versions.update(xgboost=xgboost.__version__, torch=torch.__version__)
        boost = xgboost.XGBClassifier(
            n_estimators=70, max_depth=3, learning_rate=0.09, n_jobs=1, random_state=SEED
        ).fit(x, y)
        values["XGBoost"] = boost.predict_proba(z)[:, 1].tolist()
        values["PyTorch MLP"] = neural(x, y, z)
    report = dict(
        postgres=data["postgres"],
        trials=data["repeats"],
        versions=versions,
        training=len(y),
        trainHits=int(sum(y)),
        holdout=HOLDOUT,
        testing=len(test),
        positives=sum(map(label, test)),
        features=len(NAMES),
        seed=SEED,
        models={name: evaluate(test, v) for name, v in values.items()},
    )
    for name, m in report["models"].items():
        print(
            f"{name:16s} AP {m['averagePrecision']:.4f}  AUC {m['rocAuc']:.4f}  "
            f"hits at 25%: {m['budgets'][3]['hits']}/{report['positives']}"
        )
    for i, row in enumerate(test):
        row.update(
            scores={name: float(v[i]) for name, v in values.items()}, regressed=bool(label(row))
        )
    dest = Path(dest)
    dest.mkdir(exist_ok=True, parents=True)
    for name, content in [("report", report), ("forest", forest), ("holdout", test)]:
        (dest / f"{name}.json").write_text(
            json.dumps(
                content,
                indent=2 if name == "report" else None,
                allow_nan=False,
                separators=(",", ":"),
            ),
            encoding="utf8",
        )
    example = max(test, key=lambda row: row["scores"]["Random forest"] if row["regressed"] else -1)
    pair = {k: [{"Plan": example[k]["plan"]}] for k in ("before", "after")}
    (dest / "example.json").write_text(json.dumps(pair, indent=2), encoding="utf-8")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", type=Path, default=ROOT / "data" / "benchmark.json.gz")
    p.add_argument("--out", type=Path, default=ROOT / "artifacts")
    p.add_argument("--full", action="store_true", help="Also train XGBoost and PyTorch")
    args = p.parse_args()
    train(args.data, args.out, args.full)
