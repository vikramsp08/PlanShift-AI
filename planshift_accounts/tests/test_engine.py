import gzip
import json
import statistics
import unittest

from planshift_accounts.ml.benchmark import DOMAINS, LAYOUTS, CHANGES, workload
from planshift_accounts.ml.engine import ROOT, NAMES, features, flatten, load_model, score, rank
from planshift_accounts.ml.train import label, vector, HOLDOUT

SIMPLE = {"Node Type": "Seq Scan", "Total Cost": 123, "Plan Rows": 30}
MODEL = load_model()


class ParserTests(unittest.TestCase):
    def test_wrappers(self):
        self.assertEqual(flatten([{"Plan": SIMPLE}]), flatten(SIMPLE))
        self.assertEqual(flatten({"Plan": SIMPLE}), flatten(SIMPLE))

    def test_reject_multiple_statements(self):
        with self.assertRaises(ValueError):
            flatten([SIMPLE, SIMPLE])

    def test_reject_invalid_numbers(self):
        for val in (None, True, -1, "too big", float("inf"), float("nan"), 10**60):
            with self.subTest(val=val), self.assertRaises(ValueError):
                flatten({**SIMPLE, "Total Cost": val})

    def test_invalid_nodes(self):
        for obj in (
            {},
            [],
            {"Plan": 1},
            {**SIMPLE, "Plans": None},
            {**SIMPLE, "Plans": [1]},
            {**SIMPLE, "Node Type": " "},
            {**SIMPLE, "Relation Name": {}},
            {**SIMPLE, "Plans": [{**SIMPLE, "Index Name": []}]},
            {**SIMPLE, "Filter": {"column": "example"}},
        ):
            with self.subTest(obj=obj), self.assertRaises(ValueError):
                flatten(obj)

    def test_size_limits(self):
        d = SIMPLE
        for _ in range(64):
            d = {**SIMPLE, "Plans": [d]}
        with self.assertRaises(ValueError):
            flatten(d)
        with self.assertRaises(ValueError):
            flatten({**SIMPLE, "Plans": [SIMPLE] * 1000})

    def test_counts_and_depth(self):
        v = dict(
            zip(
                NAMES,
                features(SIMPLE, {**SIMPLE, "Node Type": "Nested Loop", "Plans": [SIMPLE, SIMPLE]}),
            )
        )
        self.assertEqual((v["after depth"], v["after nodes"], v["after Seq Scan"]), (2, 3, 2))
        self.assertGreater(v["change Seq Scan"], 0)
        self.assertEqual(v["change Total Cost"], 0)

    def test_no_timing_or_names(self):
        b = {
            **SIMPLE,
            "Actual Total Time": 567,
            "Execution Time": 500,
            "Actual Rows": 400,
            "Index Name": "abc",
            "Relation Name": "xyz",
            "Filter": "x = 1",
        }
        self.assertEqual(features(SIMPLE, b), features(SIMPLE, SIMPLE))

    def test_tie_break(self):
        pairs = [dict(id=name, before=SIMPLE, after=SIMPLE) for name in ("C", "A", "B")]
        self.assertEqual([r["id"] for r in rank(pairs, 2, MODEL)], ["A", "B"])

    def test_threshold(self):
        for a, b, expected in [(1, 2, 1), (0.01, 0.9, 0), (2, 3.999, 0), (3, 6.1, 1)]:
            self.assertEqual(label({"before": {"ms": a}, "after": {"ms": b}}), expected)


class MeasurementTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with gzip.open(ROOT / "data" / "benchmark.json.gz", "rt", encoding="utf8") as file:
            cls.rows = json.load(file)["rows"]
        cls.test = json.loads((ROOT / "artifacts" / "holdout.json").read_text(encoding="utf8"))
        cls.report = json.loads((ROOT / "artifacts" / "report.json").read_text(encoding="utf8"))

    def test_domains(self):
        train = {r["id"] for r in self.rows if r["domain"] != HOLDOUT}
        test_ids = {r["id"] for r in self.test}
        self.assertTrue(train.isdisjoint(test_ids))
        self.assertEqual(len(train), 720)
        self.assertEqual(test_ids, {r["id"] for r in self.rows if r["domain"] == HOLDOUT})
        self.assertEqual(len(test_ids), 360)

    def test_measurements(self):
        for row in self.rows:
            for stage in ["before", "after"]:
                item = row[stage]
                self.assertEqual(len(item["trials"]), 5)
                self.assertEqual(item["ms"], statistics.median(item["trials"]))
                self.assertNotIn("Actual Rows", json.dumps(item["plan"]))

    def test_exported_model(self):
        for row in self.test:
            self.assertAlmostEqual(
                score(vector(row), MODEL), row["scores"]["Random forest"], places=10
            )
            self.assertEqual(bool(label(row)), row["regressed"])

    def test_metrics(self):
        self.assertEqual(sum(map(label, self.test)), self.report["positives"])
        for method, metrics in self.report["models"].items():
            ordered = sorted(self.test, key=lambda r: (-r["scores"][method], r["id"]))
            for b in metrics["budgets"]:
                self.assertEqual(sum(map(label, ordered[: b["k"]])), b["hits"])

    def test_workloads(self):
        self.assertTrue(all(len(workload(d)) == 60 for d in DOMAINS))
        self.assertTrue(all(a in LAYOUTS and b in LAYOUTS and a != b for _, a, b in CHANGES))
        self.assertTrue(all(sql.startswith("SELECT") for d in DOMAINS for _, sql in workload(d)))
