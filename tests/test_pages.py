import unittest
from datetime import datetime

from scripts.pages import IST, display_quotes, session_history


class PagesHistoryTest(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 2, 12, 0, tzinfo=IST)
        self.state = {
            "early_sessions.csv": "date,close\n2014-02-01,80\n2014-02-04,\n",
            "nifty_closes.csv": "date,close\n2026-11-30,89\n2026-12-01,99\n2026-12-02,98\n",
        }
        self.report = {"a": {"forecast": [{"date": "2026-12-01"}, {"date": "2026-12-02"}]}}
        self.sessions = [{"date": "2026-12-01", "settled": True}, {"date": "2026-12-02", "settled": False}]
        self.review = {"through": "2026-12-01", "issues": {"a": {"sessions": self.sessions}}}

    def test_history_keeps_gaps_and_requires_completed_session(self):
        history = session_history(self.state.values(), self.now)
        self.assertEqual(list(history.items()), [
            ("2014-02-01", 80), ("2014-02-04", None), ("2026-11-30", 89), ("2026-12-01", 99)])
        self.assertEqual(display_quotes(self.report, self.review, history)["closes"], {"2026-12-01": 99})
        at_close = self.now.replace(hour=15, minute=30)
        self.assertEqual(session_history(self.state.values(), at_close)["2026-12-02"], 98)

    def test_overlay_requires_settled_target_with_known_close(self):
        history = session_history(self.state.values(), self.now)
        for day in ("2026-12-02", "2026-11-30"):
            with self.subTest(day=day), self.assertRaises(ValueError):
                self.sessions[1] = {"date": day, "settled": True}
                display_quotes(self.report, self.review, history)

    def test_duplicate_or_invalid_input_fails_build(self):
        for row in ("2014-02-04,99", "2026-11-28,0", "2026-11-28,nan"):
            with self.subTest(row=row), self.assertRaises(ValueError):
                state = dict(self.state)
                state["nifty_closes.csv"] += row + "\n"
                session_history(state.values(), self.now)
