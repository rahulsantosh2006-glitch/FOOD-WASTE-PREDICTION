"""
prediction.py
-------------
A simple STATISTICAL estimate of food waste. No machine learning is used.

The idea (all quantities in kg of cooked food):

    1. Average consumption per person
           = total consumed  /  total people served        (from past records)
    2. Expected consumption
           = average consumption per person  x  expected number of people
    3. Predicted leftover
           = planned quantity  -  expected consumption      (never below 0)
    4. Waste percentage
           = predicted leftover / planned quantity  x  100
    5. Recommended quantity
           = expected consumption  x  (1 + safety margin)

Where does the "average consumption per person" come from?  (fallback order)
    a. The chosen category's own recent history     (3 or more records)
    b. 1-2 records: their average blended 50/50 with a standard portion size
    c. No records: a standard portion size for the category (from config.py)

The functions in this file do NOT touch the database. They receive lists of
records, which makes them easy to test and to understand.
"""

from statistics import mean, pstdev

import config

DISCLAIMER = (
    "These figures are statistical estimates based on past records, not guaranteed outcomes. "
    "Real consumption can change with weather, menu combinations, events and attendance."
)

METHOD_LABELS = {
    "category_history": "Category history",
    "limited_history": "Limited history + standard portion (fallback)",
    "default_portion": "Standard portion size (fallback)",
}


def _usable(records):
    """Only records where somebody was actually served can tell us consumption per person."""
    return [r for r in records if r.get("people_served", 0) > 0]


def average_consumption_per_person(records):
    """Weighted average: total kg consumed divided by total people served.

    Weighting by people means a day with 220 diners counts more than a day with 20,
    which is fairer than averaging each day's ratio equally.
    """
    usable = _usable(records)
    total_people = sum(r["people_served"] for r in usable)
    if total_people == 0:
        return None
    return sum(r["quantity_consumed_kg"] for r in usable) / total_people


def safety_margin_from_history(records):
    """How much does consumption per person vary from day to day?

    We use the coefficient of variation (standard deviation / mean) of the daily
    per-person consumption, limited to between 5% and 15%. Steady demand -> small
    margin; unpredictable demand -> bigger margin.
    """
    ratios = [r["quantity_consumed_kg"] / r["people_served"] for r in _usable(records)]
    if len(ratios) < 2 or mean(ratios) == 0:
        return config.DEFAULT_SAFETY_MARGIN
    variation = pstdev(ratios) / mean(ratios)
    return min(max(variation, config.MIN_SAFETY_MARGIN), config.MAX_SAFETY_MARGIN)


def choose_baseline(category, category_records):
    """Decide which data to trust, following the fallback order described at the top."""
    usable = _usable(category_records)
    standard = config.DEFAULT_PORTION_KG.get(category, config.DEFAULT_PORTION_KG["Other"])

    if len(usable) >= config.MIN_RECORDS_FOR_CATEGORY:
        confidence = "High" if len(usable) >= config.HIGH_CONFIDENCE_RECORDS else "Medium"
        return {
            "method": "category_history",
            "avg_per_person": average_consumption_per_person(usable),
            "safety_margin": safety_margin_from_history(usable),
            "records_used": len(usable),
            "confidence": confidence,
            "formula": "Total consumed ÷ total people served",
            "note": f"Based on the {len(usable)} most recent '{category}' records.",
        }

    if usable:  # 1 or 2 records: blend them with the standard portion
        history_avg = average_consumption_per_person(usable)
        return {
            "method": "limited_history",
            "avg_per_person": (history_avg + standard) / 2,
            "safety_margin": config.DEFAULT_SAFETY_MARGIN,
            "records_used": len(usable),
            "confidence": "Low",
            "formula": f"({history_avg:.3f} kg from history + {standard:.3f} kg standard portion) ÷ 2",
            "note": (
                f"'{category}' has only {len(usable)} record(s), fewer than the "
                f"{config.MIN_RECORDS_FOR_CATEGORY} needed, so history is blended 50/50 with a standard portion."
            ),
        }

    return {
        "method": "default_portion",
        "avg_per_person": standard,
        "safety_margin": config.DEFAULT_SAFETY_MARGIN,
        "records_used": 0,
        "confidence": "Low",
        "formula": f"Standard portion for {category}",
        "note": "No historical records for this category yet, so a standard portion size is used.",
    }


def waste_level(percentage):
    if percentage <= config.LOW_WASTE_PCT:
        return "Low"
    if percentage <= config.HIGH_WASTE_PCT:
        return "Moderate"
    return "High"


def predict_waste(category, planned_quantity_kg, expected_people, category_records):
    """Main prediction function. Returns a dictionary with every number and an explanation."""
    baseline = choose_baseline(category, category_records)
    per_person = baseline["avg_per_person"]
    margin = baseline["safety_margin"]

    expected_consumption = per_person * expected_people
    raw_leftover = planned_quantity_kg - expected_consumption
    predicted_leftover = max(raw_leftover, 0.0)          # leftovers can never be negative
    predicted_shortage = max(-raw_leftover, 0.0)          # food may run short instead
    waste_pct = predicted_leftover / planned_quantity_kg * 100
    recommended = expected_consumption * (1 + margin)
    difference = recommended - planned_quantity_kg

    # Historical average waste for context (only when the category has its own data)
    usable_category = _usable(category_records)
    historical_waste = (
        mean(r["waste_percentage"] for r in usable_category) if usable_category else None
    )

    steps = [
        {
            "title": "Average consumption per person",
            "formula": baseline["formula"],
            "result": f"{per_person:.3f} kg per person",
            "note": baseline["note"],
        },
        {
            "title": "Expected consumption",
            "formula": f"{per_person:.3f} kg × {expected_people} people",
            "result": f"{expected_consumption:.2f} kg",
            "note": "How much food the expected crowd is likely to eat.",
        },
        {
            "title": "Predicted leftover",
            "formula": f"{planned_quantity_kg:.2f} kg − {expected_consumption:.2f} kg",
            "result": f"{predicted_leftover:.2f} kg",
            "note": (
                "Negative results are set to 0 kg: the plan may fall short by "
                f"{predicted_shortage:.2f} kg instead." if predicted_shortage > 0
                else "Food that is likely to remain uneaten."
            ),
        },
        {
            "title": "Predicted waste percentage",
            "formula": f"{predicted_leftover:.2f} kg ÷ {planned_quantity_kg:.2f} kg × 100",
            "result": f"{waste_pct:.1f}%",
            "note": f"Waste level: {waste_level(waste_pct)}.",
        },
        {
            "title": "Recommended preparation quantity",
            "formula": f"{expected_consumption:.2f} kg × (1 + {margin * 100:.0f}% safety margin)",
            "result": f"{recommended:.2f} kg",
            "note": (
                "The margin reflects how much consumption has varied in the past (kept between "
                f"{config.MIN_SAFETY_MARGIN * 100:.0f}% and {config.MAX_SAFETY_MARGIN * 100:.0f}%)."
                if baseline["method"] == "category_history"
                else f"A default {config.DEFAULT_SAFETY_MARGIN * 100:.0f}% margin is used because category history is limited."
            ),
        },
    ]

    return {
        "category": category,
        "planned_quantity_kg": round(planned_quantity_kg, 2),
        "expected_people": expected_people,
        "avg_consumption_per_person": round(per_person, 4),
        "expected_consumption_kg": round(expected_consumption, 2),
        "predicted_leftover_kg": round(predicted_leftover, 2),
        "predicted_shortage_kg": round(predicted_shortage, 2),
        "waste_percentage": round(waste_pct, 2),
        "waste_level": waste_level(waste_pct),
        "safety_margin_pct": round(margin * 100, 1),
        "recommended_quantity_kg": round(recommended, 2),
        "difference_kg": round(difference, 2),
        "historical_avg_waste_pct": round(historical_waste, 2) if historical_waste is not None else None,
        "method": baseline["method"],
        "method_label": METHOD_LABELS[baseline["method"]],
        "confidence": baseline["confidence"],
        "records_used": baseline["records_used"],
        "steps": steps,
        "advice": prediction_advice(planned_quantity_kg, recommended, predicted_shortage, waste_pct,
                                    baseline["confidence"]),
        "disclaimer": DISCLAIMER,
    }


def prediction_advice(planned, recommended, shortage, waste_pct, confidence):
    """Short, cautious suggestions about this one plan."""
    advice = []
    difference = recommended - planned
    if shortage > 0:
        advice.append(
            f"The planned quantity may not be enough. Consider preparing about {recommended:.1f} kg "
            f"(roughly {difference:.1f} kg more) or having a quick back-up dish ready."
        )
    elif difference < -0.05 * planned:
        advice.append(
            f"The plan is about {-difference:.1f} kg above the recommended quantity. "
            f"Reducing towards {recommended:.1f} kg could lower leftovers while keeping a safety margin."
        )
    else:
        advice.append("The planned quantity is close to the recommended quantity. The plan looks reasonable.")

    if waste_pct > config.HIGH_WASTE_PCT:
        advice.append("Predicted waste is high. Consider cooking in batches and preparing the last batch only if needed.")
    if confidence == "Low":
        advice.append("Confidence is low because there is little history. Record actual results after the meal to improve future estimates.")
    return advice
