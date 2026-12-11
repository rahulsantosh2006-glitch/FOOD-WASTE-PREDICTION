"""
validation.py
-------------
Checks user input BEFORE it reaches the database or the prediction model.

Every function returns a pair:  (clean_data, errors)
  * clean_data - values converted to the right type (float, int, date string)
  * errors     - dict of {field_name: "human friendly message"}; empty means valid
"""

from datetime import date, datetime

import config


def _to_float(value):
    try:
        if isinstance(value, bool):
            raise ValueError
        return float(str(value).strip())
    except (TypeError, ValueError):
        return None


def _to_int(value):
    number = _to_float(value)
    if number is None or number != int(number):
        return None
    return int(number)


def _check_number(data, field, label, errors, *, integer=False, minimum=0.0,
                  allow_equal_min=False, maximum=None):
    """Read a numeric field, add an error message if it is missing or out of range."""
    raw = data.get(field)
    if raw is None or str(raw).strip() == "":
        errors[field] = f"{label} is required."
        return None

    value = _to_int(raw) if integer else _to_float(raw)
    if value is None:
        errors[field] = f"{label} must be a {'whole number' if integer else 'number'}."
        return None
    if value != value or value in (float("inf"), float("-inf")):  # NaN / infinity
        errors[field] = f"{label} must be a real number."
        return None
    if allow_equal_min and value < minimum:
        errors[field] = f"{label} cannot be less than {minimum:g}."
        return None
    if not allow_equal_min and value <= minimum:
        errors[field] = f"{label} must be greater than {minimum:g}."
        return None
    if maximum is not None and value > maximum:
        errors[field] = f"{label} looks too large (maximum {maximum:,})."
        return None
    return value


def _check_category(data, errors):
    category = str(data.get("category") or "").strip()
    if not category:
        errors["category"] = "Food category is required."
    elif category not in config.CATEGORIES:
        errors["category"] = "Choose one of: " + ", ".join(config.CATEGORIES) + "."
    return category


def validate_record(data):
    """Validate a food record coming from the form, the API or a CSV row."""
    if not isinstance(data, dict):
        return None, {"_form": "Request body must be a JSON object."}

    errors = {}
    clean = {}

    # Food name ---------------------------------------------------------------
    name = " ".join(str(data.get("food_name") or "").split())  # trim + collapse spaces
    if not name:
        errors["food_name"] = "Food name is required."
    elif len(name) < 2 or len(name) > 60:
        errors["food_name"] = "Food name must be between 2 and 60 characters."
    clean["food_name"] = name

    clean["category"] = _check_category(data, errors)

    # Quantities and people ----------------------------------------------------
    clean["quantity_prepared_kg"] = _check_number(
        data, "quantity_prepared_kg", "Quantity prepared", errors, maximum=config.MAX_QUANTITY_KG)
    clean["quantity_consumed_kg"] = _check_number(
        data, "quantity_consumed_kg", "Quantity consumed", errors,
        allow_equal_min=True, maximum=config.MAX_QUANTITY_KG)
    clean["people_expected"] = _check_number(
        data, "people_expected", "People expected", errors, integer=True,
        minimum=1, allow_equal_min=True, maximum=config.MAX_PEOPLE)
    clean["people_served"] = _check_number(
        data, "people_served", "People served", errors, integer=True,
        allow_equal_min=True, maximum=config.MAX_PEOPLE)

    # Cross-field rules ---------------------------------------------------------
    prepared, consumed = clean["quantity_prepared_kg"], clean["quantity_consumed_kg"]
    if prepared is not None and consumed is not None and consumed > prepared:
        errors["quantity_consumed_kg"] = "Quantity consumed cannot be more than quantity prepared."
    if clean["people_served"] == 0 and consumed:
        errors["people_served"] = "People served must be at least 1 when food was consumed."

    # Date ----------------------------------------------------------------------
    raw_date = str(data.get("preparation_date") or "").strip()
    if not raw_date:
        errors["preparation_date"] = "Date of preparation is required."
    else:
        try:
            parsed = datetime.strptime(raw_date, "%Y-%m-%d").date()
            if parsed > date.today():
                errors["preparation_date"] = "Date of preparation cannot be in the future."
            elif parsed.year < 2000:
                errors["preparation_date"] = "Date of preparation looks too old."
            clean["preparation_date"] = parsed.isoformat()
        except ValueError:
            errors["preparation_date"] = "Use the date format YYYY-MM-DD."

    # Round numbers for tidy storage
    for key in ("quantity_prepared_kg", "quantity_consumed_kg"):
        if clean.get(key) is not None:
            clean[key] = round(clean[key], 2)

    return clean, errors


def validate_prediction_input(data):
    """Validate the three inputs of the Prediction page."""
    if not isinstance(data, dict):
        return None, {"_form": "Request body must be a JSON object."}
    errors = {}
    clean = {
        "category": _check_category(data, errors),
        "planned_quantity_kg": _check_number(
            data, "planned_quantity_kg", "Planned quantity", errors, maximum=config.MAX_QUANTITY_KG),
        "expected_people": _check_number(
            data, "expected_people", "Expected number of people", errors, integer=True,
            minimum=1, allow_equal_min=True, maximum=config.MAX_PEOPLE),
    }
    return clean, errors


def validate_date_param(value, name):
    """Validate an optional ?start_date= / ?end_date= query parameter."""
    if not value:
        return None, None
    try:
        return datetime.strptime(value, "%Y-%m-%d").date().isoformat(), None
    except ValueError:
        return None, f"{name} must use the format YYYY-MM-DD."
