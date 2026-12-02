"""Build the public dashboard from the published session-close CSV files."""
import argparse
import csv
import io
import json
import math
import shutil
from datetime import date, datetime, time
from pathlib import Path
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
ROOT = Path(__file__).resolve().parents[1]


def session_history(tapes, now):
    """One row per recorded regular session. A missing candle stays a gap."""
    closes = {}
    for tape in tapes:
        for row in csv.DictReader(io.StringIO(tape)):
            day = date.fromisoformat(row["date"])
            if now < datetime.combine(day, time(15, 30), IST):
                continue
            key = day.isoformat()
            if key in closes:
                raise ValueError(f"Repeated session on {key}.")
            price = float(row["close"]) if row["close"] else None
            if price is not None and (not math.isfinite(price) or price <= 0):
                raise ValueError(f"Invalid session close on {key}.")
            closes[key] = price
    return dict(sorted(closes.items()))


def display_quotes(reports, review, history):
    quotes = {}
    for key, issue in reports.items():
        targets = {row["date"] for row in issue["forecast"]}
        for row in review["issues"][key]["sessions"]:
            if row["settled"]:
                day = row["date"]
                if day not in targets or history.get(day) is None:
                    raise ValueError(f"Missing or invalid settled target {day} in {key}.")
                quotes[day] = history[day]
    return {"through": review["through"], "closes": quotes}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="A new directory for the deployable Pages artifact")
    out = parser.parse_args().output
    docs = ROOT / "docs"
    reports = {p.stem: json.loads(p.read_text()) for p in (docs / "reports").glob("*.json")}
    review = json.loads((docs / "live-results.json").read_text())
    tapes = ((ROOT / "data" / name).read_text() for name in ("early_sessions.csv", "nifty_closes.csv"))
    history = session_history(tapes, datetime.now(IST))
    quotes = display_quotes(reports, review, history)
    series = {
        "instrument": "NIFTY 50 spot index",
        "observation": "Final 15-minute candle ending 15:30 Asia/Kolkata",
        "columns": ["date", "close"],
        "credits": [
            {"through": "2015-01-08", "source": "Nishanth Salian / Trading Tuitions. Resampled from minute data.",
             "url": "https://www.kaggle.com/datasets/nishanthsalian/indian-stock-index-1minute-data-2008-2020/versions/8",
             "license": "https://creativecommons.org/licenses/by-nc-sa/4.0/"},
            {"from": "2015-01-09", "through": "2026-03-20", "source": "Maintainer-supplied historical NIFTY 50 candles"},
            {"after": "2026-03-20", "source": "Upstox", "url": "https://upstox.com/developer/api-documentation/v3/get-historical-candle-data/"},
        ],
        "rows": list(history.items()),
    }
    shutil.copytree(docs, out)
    with (out / "history.csv").open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(("date", "close"))
        writer.writerows(history.items())
    for filename, data in (("actuals.json", quotes), ("history.json", series)):
        (out / filename).write_text(json.dumps(data, allow_nan=False, separators=(",", ":")) + "\n")
    print(f"Published {sum(v is not None for v in history.values()):,} closes and {len(quotes['closes'])} settled forecast targets.")


if __name__ == "__main__":
    main()
