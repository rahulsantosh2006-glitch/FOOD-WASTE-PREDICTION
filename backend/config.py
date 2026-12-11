"""
config.py
---------
Central place for settings used by the whole backend.
Changing a value here changes it everywhere (no "magic numbers" in the code).
"""

import os

# ---------------------------------------------------------------------------
# File locations
# ---------------------------------------------------------------------------
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(BACKEND_DIR)
FRONTEND_DIR = os.path.join(PROJECT_DIR, "frontend")
DATA_DIR = os.path.join(PROJECT_DIR, "data")

# The SQLite database file. You can override it with an environment variable
# (the automated tests do this so they never touch your real data).
DATABASE_PATH = os.environ.get("FOOD_WASTE_DB", os.path.join(BACKEND_DIR, "food_waste.db"))

# Demonstration data that is loaded the first time the app starts.
SAMPLE_CSV_PATH = os.path.join(DATA_DIR, "sample_food_data.csv")

# ---------------------------------------------------------------------------
# Food categories
# ---------------------------------------------------------------------------
CATEGORIES = [
    "Rice & Grains",
    "Breads",
    "Curries",
    "Lentils & Dal",
    "Rice Dishes",
    "Snacks",
    "Desserts",
    "Beverages",
    "Other",
]

# Typical cooked quantity eaten by ONE person, in kg.
# Used only as a fallback when there is not enough historical data.
DEFAULT_PORTION_KG = {
    "Rice & Grains": 0.20,
    "Breads": 0.14,
    "Curries": 0.15,
    "Lentils & Dal": 0.15,
    "Rice Dishes": 0.32,
    "Snacks": 0.10,
    "Desserts": 0.10,
    "Beverages": 0.25,
    "Other": 0.20,
}

# ---------------------------------------------------------------------------
# Prediction settings
# ---------------------------------------------------------------------------
# A category needs at least this many past records before we trust its own history.
MIN_RECORDS_FOR_CATEGORY = 3

# Only the most recent N records of a category are used (recent behaviour matters most).
HISTORY_WINDOW = 30

# Safety margin added on top of expected consumption for the recommended quantity.
# With history, the margin follows how much consumption varies, kept inside these limits.
DEFAULT_SAFETY_MARGIN = 0.10
MIN_SAFETY_MARGIN = 0.05
MAX_SAFETY_MARGIN = 0.15

# Confidence labels depend on how many records were used.
HIGH_CONFIDENCE_RECORDS = 10

# ---------------------------------------------------------------------------
# Waste level thresholds (percent of prepared food that was left over)
# ---------------------------------------------------------------------------
LOW_WASTE_PCT = 5.0       # up to 5%  -> Low
HIGH_WASTE_PCT = 15.0     # above 15% -> High (in between -> Moderate)

# ---------------------------------------------------------------------------
# Validation limits (protect against typing mistakes such as 5000 kg)
# ---------------------------------------------------------------------------
MAX_QUANTITY_KG = 10000
MAX_PEOPLE = 100000
