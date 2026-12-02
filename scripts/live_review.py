"""Settle published paths against completed close candles and score paired live origins."""
import csv
from datetime import date, datetime, time
from decimal import Decimal
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
METHODS = ("astro", "last_close", "drift")


def before_open(stamp, day):
    if not stamp:
        return False
    when = datetime.fromisoformat(stamp)
    return when.tzinfo is not None and when < datetime.combine(date.fromisoformat(day), time(9, 15), IST)


def complete_closes(path, now):
    closes = {}
    with path.open() as stream:
        for row in csv.DictReader(stream):
            day = row["date"]
            if not row["close"] or now < datetime.combine(date.fromisoformat(day), time(15, 30), IST):
                continue
            price = Decimal(row["close"])
            if not price.is_finite() or price <= 0 or day in closes:
                raise ValueError(f"Invalid or repeated close on {day}.")
            closes[day] = price
    return closes


def freeze_baselines(snapshots, issue, report, baseline, timestamp):
    if report["as_of"] != baseline["as_of"]:
        raise ValueError("Forecast and baseline origins differ.")
    path = [(r["day"], r["date"]) for r in report["forecast"]]
    if path != [(r["day"], r["date"]) for r in baseline["rows"]]:
        raise ValueError("Forecast and baseline targets differ.")
    for row in baseline["rows"]:
        for name in METHODS[1:]:
            value = Decimal(str(row[name]))
            if not value.is_finite() or value <= 0:
                raise ValueError(f"Invalid {name} benchmark.")
    if issue in snapshots:
        return
    entry = {"captured_at": timestamp, "as_of": baseline["as_of"], "rows": baseline["rows"]}
    if report.get("retrospective") is True and issue.endswith("-replay"):
        # Reproduced from the notebook's historical origin, for replay charts only.
        snapshots[issue] = {**entry, "kind": "replay"}
    elif report.get("retrospective") is False and before_open(timestamp, path[0][1]):
        snapshots[issue] = entry


def judgment(a, b):
    if a == b:
        return "tie"
    return "win" if a < b else "loss"


def reconcile(reports, snapshots, closes):
    """Earliest eligible issue per origin/lead/target; identical pairs for all methods."""
    review = {"through": max(closes, default=None), "issues": {}, "leads": []}
    seen = set()
    paired = {1: [], 5: []}
    for key, r in sorted(reports.items(), key=lambda item: (item[1].get("generated_at", ""), item[0])):
        first = r["forecast"][0]["date"]
        live = (r.get("retrospective") is False and not key.endswith("-replay")
                and before_open(r.get("generated_at"), first))
        snap = snapshots.get(key, {})
        same_origin = snap.get("as_of") == r["as_of"]
        frozen = (same_origin and live and snap.get("kind") != "replay" and
                  before_open(snap.get("captured_at"), first))
        replay = (same_origin and r.get("retrospective") is True and key.endswith("-replay") and
                  snap.get("kind") == "replay")
        by_target = {(s["day"], s["date"]): s for s in snap.get("rows", [])} if frozen or replay else {}
        dates = []
        astro_errors = []
        for row in r["forecast"]:
            day, target = row["day"], row["date"]
            baseline = by_target.get((day, target))
            result = {"day": day, "date": target, "settled": target in closes}
            estimates = {"astro": row["close"]}
            if baseline:
                for method in METHODS[1:]:
                    result[method] = estimates[method] = baseline[method]
            if target in closes:
                errors = {name: abs(Decimal(str(value)) - closes[target]) for name, value in estimates.items()}
                result["absolute_errors"] = {name: float(value) for name, value in errors.items()}
                astro_errors.append(errors["astro"])
                if baseline:
                    best = min(errors.values())
                    result["closest"] = [method for method in METHODS if errors[method] == best]
                    if frozen:
                        result["vs_last_close"] = judgment(errors["astro"], errors["last_close"])
                        result["vs_drift"] = judgment(errors["astro"], errors["drift"])
                        identity = (r["as_of"], day, target)
                        if day in paired and identity not in seen:
                            paired[day].append(errors)
                            seen.add(identity)
            dates.append(result)
        review["issues"][key] = {
            "live": live, "baselines_frozen": bool(frozen and by_target), "replay_baselines": bool(replay and by_target),
            "sessions": dates,
            "settled_count": len(astro_errors),
            "astro_mae": float(round(sum(astro_errors) / len(astro_errors), 4)) if astro_errors else None,
        }
    for day, matches in paired.items():
        summary = {"day": day, "count": len(matches)}
        means = {m: sum((r[m] for r in matches), Decimal(0)) / len(matches) for m in METHODS} if matches else {}
        for m in METHODS:
            summary[m + "_mae"] = float(round(means[m], 4)) if matches else None
        for m in METHODS[1:]:
            summary["vs_" + m] = judgment(means["astro"], means[m]) if matches else "pending"
        review["leads"].append(summary)
    return review
