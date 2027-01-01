import unittest
from planshift_accounts.experiment import classify, summarize


class ExperimentTests(unittest.TestCase):
    def test_boundary(self):
        self.assertEqual(classify(.1, .3), "Minor Slowdown")
        self.assertEqual(classify(1, 2), "Performance Regression")
        self.assertEqual(classify(100, 130), "Minor Slowdown")
        self.assertEqual(classify(2, 1), "Improved")
        self.assertEqual(classify(3, 3), "No Change")

    def test_original_five_example_measurements(self):
        samples = [15.771, 7.361, 9.207, 8.969, 5.907]
        runs = [{"Execution Time": ms, "Plan": {"Actual Rows": 1, "sample": i}}
                for i, ms in enumerate(samples)]
        result = summarize(runs, {}, {})
        self.assertEqual(result["Execution Time"], 8.969)
        self.assertEqual(result["Plan"]["sample"], 3)
        self.assertEqual(result["PlanShift"]["trials_ms"], samples)

    def test_reject_missing_or_duplicate_matches(self):
        for count in [0, 2]:
            with self.assertRaises(ValueError):
                summarize([{"Execution Time": 4, "Plan": {"Actual Rows": count}}]*5, {}, {})

    def test_reject_zero_median(self):
        with self.assertRaises(ValueError):
            summarize([{"Execution Time": 0, "Plan": {"Actual Rows": 1}}]*5, {}, {})
