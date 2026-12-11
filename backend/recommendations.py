"""
recommendations.py
------------------
Turns historical records (and the latest prediction) into practical suggestions.

Each suggestion comes from a simple, readable rule, for example:
    "average waste above 15% AND at least half of the records above 15%"
        -> suggest testing a smaller preparation quantity

Suggestions are worded carefully ("consider", "may", "could"): they are
starting points for the kitchen team, not guaranteed outcomes.
"""

from datetime import datetime
from statistics import mean
from urllib.parse import quote

import config

SELL_OUT_PCT = 3.0          # waste at or below 3% means the food (almost) ran out
LOW_ATTENDANCE_RATIO = 0.85  # fewer than 85% of expected people actually came
TREND_POINTS = 5.0          # change in average waste % that counts as a real trend
SEVERITY_ORDER = {"high": 0, "medium": 1, "low": 2, "info": 3, "positive": 4}

DISCLAIMER = (
    "Recommendations are based on patterns in past records. They are suggestions to test and "
    "monitor, not guaranteed results. Always consider events, menus, season and local knowledge."
)


def _is_weekend(date_text):
    return datetime.strptime(date_text, "%Y-%m-%d").weekday() >= 5


def category_statistics(records):
    """Summary numbers for each category, using its most recent records."""
    grouped = {}
    for r in sorted(records, key=lambda r: r["preparation_date"], reverse=True):
        grouped.setdefault(r["category"], []).append(r)

    stats = []
    for category, rows in grouped.items():
        rows = rows[: config.HISTORY_WINDOW]  # newest first
        wastes = [r["waste_percentage"] for r in rows]
        attendance = [r["people_served"] / r["people_expected"] for r in rows if r["people_expected"]]
        recent, earlier = wastes[:7], wastes[7:]
        trend_change = mean(recent) - mean(earlier) if len(rows) >= 10 and earlier else 0.0
        trend = "rising" if trend_change > TREND_POINTS else "falling" if trend_change < -TREND_POINTS else "stable"
        avg_waste = mean(wastes)
        stats.append({
            "category": category,
            "records": len(rows),
            "foods": sorted({r["food_name"] for r in rows}),
            "avg_waste_pct": round(avg_waste, 2),
            "avg_prepared_kg": round(mean(r["quantity_prepared_kg"] for r in rows), 2),
            "avg_leftover_kg": round(mean(r["quantity_wasted_kg"] for r in rows), 2),
            "high_waste_share_pct": round(sum(w > config.HIGH_WASTE_PCT for w in wastes) / len(rows) * 100, 1),
            "sell_out_share_pct": round(sum(w <= SELL_OUT_PCT for w in wastes) / len(rows) * 100, 1),
            "attendance_pct": round(mean(attendance) * 100, 1) if attendance else None,
            "trend": trend,
            "trend_change_pct": round(trend_change, 2),
            "level": "High" if avg_waste > config.HIGH_WASTE_PCT else "Moderate" if avg_waste > config.LOW_WASTE_PCT else "Low",
        })
    return sorted(stats, key=lambda s: s["avg_waste_pct"], reverse=True)


def _rec(severity, rtype, title, message, evidence, category=None, action=None):
    return {
        "severity": severity, "type": rtype, "category": category,
        "title": title, "message": message, "evidence": evidence, "action": action,
    }


def build_recommendations(records, latest_prediction=None):
    """Apply every rule and return the suggestions, most important first."""
    recs = []

    if not records:
        recs.append(_rec(
            "info", "no_data", "Start by recording a few meals",
            "There is no historical data yet. Add food records after each meal so the system can "
            "learn typical consumption and spot waste patterns.",
            ["0 records in the database"], action={"label": "Add a record", "href": "data-entry.html"},
        ))
        return {"recommendations": recs, "category_summary": [], "disclaimer": DISCLAIMER}

    stats = category_statistics(records)

    for s in stats:
        cat = s["category"]
        evidence = [
            f"{s['records']} recent records ({', '.join(s['foods'])})",
            f"Average waste {s['avg_waste_pct']:.1f}%",
            f"Average leftover {s['avg_leftover_kg']:.1f} kg per preparation",
        ]

        # Rule 1 - not enough data -------------------------------------------
        if s["records"] < config.MIN_RECORDS_FOR_CATEGORY:
            recs.append(_rec(
                "info", "more_data", f"Collect more data for {cat}",
                f"Only {s['records']} record(s) exist for {cat}. Until at least {config.MIN_RECORDS_FOR_CATEGORY} "
                "records are available, predictions blend this limited history with a standard portion size "
                "and have low confidence.",
                evidence, cat, {"label": "Add a record", "href": "data-entry.html"},
            ))
            continue

        # Rule 2 - consistently high waste -> reduce ----------------------------
        if s["avg_waste_pct"] > config.HIGH_WASTE_PCT and s["high_waste_share_pct"] >= 50:
            reduce_kg = max(s["avg_leftover_kg"] - 0.05 * s["avg_prepared_kg"], 0)
            reduce_pct = reduce_kg / s["avg_prepared_kg"] * 100 if s["avg_prepared_kg"] else 0
            recs.append(_rec(
                "high", "reduce", f"Consider reducing preparation of {cat}",
                f"Leftovers have been consistently high: {s['high_waste_share_pct']:.0f}% of recent records "
                f"wasted more than {config.HIGH_WASTE_PCT:.0f}%. Testing a reduction of about {reduce_kg:.1f} kg "
                f"(around {reduce_pct:.0f}%) per preparation, while keeping a 5% buffer, may lower waste. "
                "Review the result after a week.",
                evidence + [f"{s['high_waste_share_pct']:.0f}% of records above {config.HIGH_WASTE_PCT:.0f}% waste"],
                cat, {"label": "Run a prediction", "href": f"prediction.html?category={quote(cat)}"},
            ))
        # Rule 3 - high average but not consistent -> monitor -------------------
        elif s["avg_waste_pct"] > config.HIGH_WASTE_PCT:
            recs.append(_rec(
                "medium", "monitor", f"Monitor {cat}: high leftover percentage",
                f"Average waste for {cat} is {s['avg_waste_pct']:.1f}%, but it is not high every day. "
                "Check which days or occasions cause the large leftovers before changing quantities.",
                evidence, cat, {"label": "View records", "href": f"records.html?category={quote(cat)}"},
            ))

        # Rule 4 - food often runs out -> increase --------------------------------
        if s["sell_out_share_pct"] >= 50:
            recs.append(_rec(
                "medium", "increase", f"Demand may exceed supply for {cat}",
                f"In {s['sell_out_share_pct']:.0f}% of recent records almost everything was eaten "
                f"(waste of {SELL_OUT_PCT:.0f}% or less). Some people may have missed out. Consider increasing the "
                "quantity slightly (around 5-10%) and checking whether leftovers stay low.",
                evidence + [f"{s['sell_out_share_pct']:.0f}% of records nearly sold out"],
                cat, {"label": "Run a prediction", "href": f"prediction.html?category={quote(cat)}"},
            ))

        # Rule 5 - waste is trending upwards ---------------------------------------
        if s["trend"] == "rising":
            recs.append(_rec(
                "medium", "trend", f"Waste is rising for {cat}",
                f"The last 7 records average {s['trend_change_pct']:.1f} percentage points more waste than "
                "earlier records. Check for recent changes in recipe, menu pairing or attendance.",
                evidence, cat, {"label": "View records", "href": f"records.html?category={quote(cat)}"},
            ))

        # Rule 6 - doing well -------------------------------------------------------
        if s["avg_waste_pct"] <= config.LOW_WASTE_PCT * 2 and s["sell_out_share_pct"] < 50 \
                and s["high_waste_share_pct"] < 25:
            recs.append(_rec(
                "positive", "good", f"{cat} is well balanced",
                f"Average waste of {s['avg_waste_pct']:.1f}% with few sell-outs suggests current quantities "
                "match demand. Keeping the current practice and continuing to record results is reasonable.",
                evidence, cat,
            ))

    recs += _attendance_recommendations(records)

    # Rule 9 - the latest prediction -------------------------------------------------
    if latest_prediction:
        p = latest_prediction
        diff = p["recommended_quantity_kg"] - p["planned_quantity_kg"]
        if abs(diff) > 0.05 * p["planned_quantity_kg"]:
            direction = "reducing" if diff < 0 else "increasing"
            recs.append(_rec(
                "medium" if diff < 0 else "low", "prediction",
                f"Latest prediction: consider {direction} {p['category']}",
                f"For {p['expected_people']} people the latest plan was {p['planned_quantity_kg']:.1f} kg; the "
                f"estimate suggests about {p['recommended_quantity_kg']:.1f} kg "
                f"(predicted waste {p['waste_percentage']:.1f}%, confidence {p['confidence']}).",
                [f"Expected consumption {p['expected_consumption_kg']:.1f} kg",
                 f"Predicted leftover {p['predicted_leftover_kg']:.1f} kg"],
                p["category"], {"label": "Open prediction", "href": f"prediction.html?category={quote(p['category'])}"},
            ))

    recs.sort(key=lambda r: SEVERITY_ORDER[r["severity"]])
    return {"recommendations": recs, "category_summary": stats, "disclaimer": DISCLAIMER}


def _attendance_recommendations(records):
    """Rules 7 and 8 - attendance and weekend patterns across all categories."""
    recs = []
    ratios = [r["people_served"] / r["people_expected"] for r in records if r["people_expected"]]
    if ratios and mean(ratios) < LOW_ATTENDANCE_RATIO:
        recs.append(_rec(
            "medium", "attendance", "Plan for actual attendance, not registrations",
            f"On average only {mean(ratios) * 100:.0f}% of the expected people were served. "
            "Using a realistic head-count (for example the average of recent days) when planning "
            "may reduce over-preparation.",
            [f"Average attendance {mean(ratios) * 100:.1f}% of expected", f"{len(ratios)} records"],
        ))

    weekend = [r["waste_percentage"] for r in records if _is_weekend(r["preparation_date"])]
    weekday = [r["waste_percentage"] for r in records if not _is_weekend(r["preparation_date"])]
    if len(weekend) >= 3 and len(weekday) >= 3 and mean(weekend) - mean(weekday) > TREND_POINTS:
        recs.append(_rec(
            "medium", "weekend", "Weekend meals produce more waste",
            f"Weekend waste averages {mean(weekend):.1f}% compared with {mean(weekday):.1f}% on weekdays. "
            "Consider a separate, smaller weekend preparation plan.",
            [f"{len(weekend)} weekend records", f"{len(weekday)} weekday records"],
        ))
    return recs
