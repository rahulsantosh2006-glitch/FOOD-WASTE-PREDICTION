"""
generate_sample_data.py
-----------------------
Creates data/sample_food_data.csv: 30 days of DEMONSTRATION records for a
hostel / canteen kitchen serving about 200 people.

The numbers are invented but realistic. They are only meant to fill the
dashboard during a first demonstration. Every row is marked data_source=demo.

Patterns built into the demo data (so the recommendations have something to find):
  * Rice is usually over-prepared        -> high leftovers
  * Chapati often runs out               -> demand exceeds supply
  * Dal and Vegetable Curry are moderate
  * Biryani (Wednesdays and Sundays) is well planned
  * Weekends have lower attendance

Run it again any time:   python data/generate_sample_data.py
"""

import csv
import os
import random
from datetime import date, timedelta

random.seed(42)  # same "random" numbers every run -> reproducible file

OUTPUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sample_food_data.csv")
START = date(2026, 11, 1)
DAYS = 30

# name, category, kg eaten per person served (mean, spread), kg the kitchen plans per expected person
FOODS = [
    ("Steamed Rice", "Rice & Grains", (0.190, 0.015), 0.215),
    ("Chapati", "Breads", (0.140, 0.010), 0.120),
    ("Vegetable Curry", "Curries", (0.130, 0.012), 0.140),
    ("Dal Tadka", "Lentils & Dal", (0.150, 0.012), 0.150),
    ("Chicken Biryani", "Rice Dishes", (0.330, 0.020), 0.335),
]


def build_rows():
    rows = []
    for offset in range(DAYS):
        day = START + timedelta(days=offset)
        weekend = day.weekday() >= 5
        biryani_day = day.weekday() in (2, 6)  # Wednesday, Sunday

        expected = random.randint(180, 200) if weekend else random.randint(200, 230)
        attendance = random.uniform(0.74, 0.86) if weekend else random.uniform(0.86, 0.97)
        if biryani_day:
            attendance = min(1.0, attendance + 0.08)  # popular dish brings people in

        for name, category, (eat_mean, eat_sd), plan_per_person in FOODS:
            if name == "Chicken Biryani" and not biryani_day:
                continue
            if name == "Steamed Rice" and biryani_day:
                continue  # biryani replaces plain rice on those days

            served = max(1, round(expected * attendance + random.randint(-4, 4)))
            prepared = round(expected * plan_per_person * random.uniform(0.97, 1.04), 1)
            demand = served * random.gauss(eat_mean, eat_sd)
            # People cannot eat more than was cooked; a little always sticks to the pot.
            consumed = round(min(demand, prepared * random.uniform(0.975, 0.99)), 1)

            rows.append({
                "food_name": name,
                "category": category,
                "quantity_prepared_kg": prepared,
                "people_expected": expected,
                "people_served": served,
                "quantity_consumed_kg": consumed,
                "preparation_date": day.isoformat(),
                "data_source": "demo",
            })
    return rows


def main():
    rows = build_rows()
    with open(OUTPUT, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    print(f"Wrote {len(rows)} demonstration records to {OUTPUT}")


if __name__ == "__main__":
    main()
