"""Run the research notebook, settle previous forecasts and publish the weekly reports."""
from __future__ import annotations

import json
import os
from datetime import date, datetime, time, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from zoneinfo import ZoneInfo

import nbformat
from nbclient import NotebookClient

from live_review import complete_closes, freeze_baselines, reconcile

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
DOCS = ROOT / "docs"
BASELINES = DOCS / "live-baselines.json"


def validate(report, mode):
    origin = date.fromisoformat(report["as_of"])
    path = report["forecast"]
    days = [date.fromisoformat(row["date"]) for row in path]
    if not 1 <= len(days) <= 5 or sorted(set(days)) != days or days[0] <= origin:
        raise ValueError("Invalid forecast dates.")
    if any(row["day"] != n or not 0 < row["close"] < 10_000_000 for n, row in enumerate(path, 1)):
        raise ValueError("Invalid forecast predictions.")
    if mode == "next-week":
        today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
        saturday = today - timedelta(days=(today.weekday() - 5) % 7)
        monday = saturday + timedelta(days=2)
        if not all(monday <= d <= monday + timedelta(days=4) for d in days):
            raise ValueError("Scheduled output must cover the coming Monday–Friday window.")
    elif days[-1] > origin + timedelta(days=7):
        raise ValueError("Rolling output exceeds one week.")
    if len(report["history_test"]) != 4 or any(r["origins"] < 100 for r in report["history_test"]):
        raise ValueError("Incomplete paired holdout results.")


def main():
    mode = os.environ.get("NIFTY_MODE", "rolling")
    if mode not in {"rolling", "next-week"}:
        raise ValueError("Unknown publication mode.")
    DATA.mkdir(exist_ok=True)
    snapshots = json.loads(BASELINES.read_text()) if BASELINES.exists() else {}

    with TemporaryDirectory() as temp:
        output = Path(temp) / "report.json"
        baseline_file = Path(temp) / "benchmarks.json"
        os.environ.update(NIFTY_EXPORT=str(output), NIFTY_BASELINE_EXPORT=str(baseline_file), NIFTY_MODE=mode)
        book = nbformat.read(ROOT / "NIFTY50_Session_Forecast.ipynb", as_version=4)
        NotebookClient(book, timeout=360, kernel_name=os.environ.get("NIFTY_KERNEL", "python3"),
                       resources={"metadata": {"path": str(ROOT)}}).execute()
        report = json.loads(output.read_text())
        baseline = json.loads(baseline_file.read_text())
    validate(report, mode)
    directory = DOCS / "reports"
    directory.mkdir(exist_ok=True)
    zone = ZoneInfo("Asia/Kolkata")
    created = datetime.now(zone)
    first_day = date.fromisoformat(report["forecast"][0]["date"])
    replay = mode == "next-week" and created >= datetime.combine(first_day, time(9, 15), zone)
    label = "replay" if replay else mode
    issue = f"{report['as_of']}-{label}"
    filename = directory / f"{issue}.json"
    if filename.exists():
        stored = json.loads(filename.read_text())
        if stored["forecast"] != report["forecast"]:
            raise ValueError(f"Forecast {issue} already exists and differs. Review the revision.")
        report = stored
    if "generated_at" not in report:
        report.update(generated_at=created.isoformat(timespec="seconds"), retrospective=replay)
        filename.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    def issue_order(key):
        return key[:10], key.endswith("-next-week"), key.endswith("-rolling")
    issues = sorted((p.stem for p in directory.glob("*.json")), key=issue_order, reverse=True)
    (DOCS / "issues.json").write_text(json.dumps(issues, indent=2) + "\n")
    freeze_baselines(snapshots, issue, report, baseline, created.isoformat(timespec="seconds"))
    reports = {key: json.loads((directory / f"{key}.json").read_text()) for key in issues}
    review = reconcile(reports, snapshots, complete_closes(DATA / "nifty_closes.csv", created))
    (DOCS / "live-results.json").write_text(json.dumps(review, indent=2, allow_nan=False) + "\n")
    BASELINES.write_text(json.dumps(snapshots, indent=2, allow_nan=False, sort_keys=True) + "\n")
    print(f"Published {issue} with {len(report['forecast'])} sessions.")


if __name__ == "__main__":
    main()
