import unittest
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from tempfile import TemporaryDirectory
from scripts.live_review import IST, complete_closes, freeze_baselines, reconcile


class LiveReviewTest(unittest.TestCase):
    def setUp(self):
        self.stamp = "2026-11-28T09:17:00+05:30"
        self.origin = "2026-11-27"
        days = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]
        self.forecast = [dict(day=i, date=d, close=100 + i) for i, d in enumerate(days, 1)]
        self.report = dict(as_of=self.origin, generated_at=self.stamp, retrospective=False, forecast=self.forecast)
        self.baseline = dict(as_of=self.origin, rows=[dict(day=r["day"], date=r["date"], last_close=99,
                                                           drift=102) for r in self.forecast])
        self.book = {}
        freeze_baselines(self.book, "weekly", self.report, self.baseline, self.stamp)
        self.closes = {days[0]: Decimal("103"), days[-1]: Decimal("102")}

    def test_completed_pairs_partial_weeks_and_retries(self):
        results = reconcile({"weekly": self.report}, self.book, self.closes)
        one, five = results["leads"]
        self.assertEqual((one["astro_mae"], one["last_close_mae"], one["drift_mae"]), (2,4,1))
        self.assertEqual((one["vs_last_close"], one["vs_drift"]), ("win","loss"))
        self.assertEqual((five["vs_last_close"], five["vs_drift"]), ("tie","loss"))
        self.assertEqual(results["issues"]["weekly"]["settled_count"], 2)
        pending = reconcile({"weekly": self.report}, self.book, {self.forecast[0]["date"]: Decimal("102")})["leads"][1]
        self.assertEqual((pending["count"], pending["astro_mae"], pending["vs_drift"]), (0,None,"pending"))
        self.assertEqual(results, reconcile({"weekly": self.report}, self.book, self.closes))

    def test_replay_unfrozen_late_and_duplicate_issues(self):
        reports = {"weekly": self.report, "x-replay": {**self.report,"retrospective":True},
                   "late": {**self.report,"generated_at":"2026-11-30T09:15:00+05:30"},
                   "legacy": self.report, "rolling": self.report}
        snapshots = {key: self.book["weekly"] for key in ("weekly","x-replay","late","rolling")}
        r = reconcile(reports,snapshots,self.closes)
        self.assertEqual([v["count"] for v in r["leads"]],[1,1])
        self.assertFalse(r["issues"]["x-replay"]["live"])
        self.assertFalse(r["issues"]["late"]["live"])
        self.assertFalse(r["issues"]["legacy"]["baselines_frozen"])
        self.assertTrue(r["issues"]["x-replay"]["sessions"][0]["settled"])

    def test_snapshots_cannot_be_replaced_or_created_late(self):
        new = {**self.baseline, "rows":[{**row,"drift":777} for row in self.baseline["rows"]]}
        freeze_baselines(self.book, "weekly", self.report, new, self.stamp)
        self.assertEqual(self.book["weekly"]["rows"][0]["drift"],102)
        freeze_baselines(self.book, "legacy", self.report, new, "2026-11-30T09:15:00+05:30")
        self.assertNotIn("legacy",self.book)
        with self.assertRaises(ValueError):
            freeze_baselines(self.book, "mismatch", self.report, {**new, "rows":new["rows"][1:]}, self.stamp)

    def test_ist_close_cutoff_skips_unobserved_and_future(self):
        with TemporaryDirectory() as d:
            p = Path(d)/"closes.csv"
            p.write_text("date,close\n2026-11-30,100\n2026-12-01,\n2026-12-02,101\n2026-12-03,333\n")
            self.assertEqual(len(complete_closes(p,datetime(2026,12,2,15,29,tzinfo=IST))),1)
            self.assertEqual(len(complete_closes(p,datetime(2026,12,2,15,30,tzinfo=IST))),2)
