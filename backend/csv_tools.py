"""
csv_tools.py
------------
Import and export of food records as CSV (opens directly in Excel / Google Sheets).
"""

import csv
import io

from validation import validate_record

EXPORT_COLUMNS = [
    "id", "food_name", "category", "quantity_prepared_kg", "people_expected", "people_served",
    "quantity_consumed_kg", "quantity_wasted_kg", "waste_percentage", "preparation_date", "data_source",
]

REQUIRED_IMPORT_COLUMNS = [
    "food_name", "category", "quantity_prepared_kg", "people_expected",
    "people_served", "quantity_consumed_kg", "preparation_date",
]

MAX_IMPORT_ERRORS_SHOWN = 20


def _safe_cell(value):
    """Stop spreadsheet programs from treating text like '=SUM(...)' as a formula."""
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@"):
        return "'" + value
    return value


def records_to_csv(records):
    """Return the CSV text for a list of record dictionaries."""
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=EXPORT_COLUMNS, extrasaction="ignore")
    writer.writeheader()
    for record in records:
        writer.writerow({k: _safe_cell(record.get(k)) for k in EXPORT_COLUMNS})
    return output.getvalue()


def parse_import_csv(text, existing_records):
    """Validate every row of an uploaded CSV file.

    Returns a dict with:
        valid       - list of (clean_record, is_demo) ready to insert
        errors      - list of {"row": n, "errors": {...}} for rows that were rejected
        duplicates  - number of rows skipped because the same record already exists
    """
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))  # ﻿ = Excel's BOM marker
    if not reader.fieldnames:
        raise ValueError("The file is empty.")

    reader.fieldnames = [name.strip().lower() for name in reader.fieldnames]
    missing = [c for c in REQUIRED_IMPORT_COLUMNS if c not in reader.fieldnames]
    if missing:
        raise ValueError("Missing column(s): " + ", ".join(missing))

    def key(r):
        return (r["food_name"].lower(), r["category"], r["preparation_date"],
                round(float(r["quantity_prepared_kg"]), 2), round(float(r["quantity_consumed_kg"]), 2))

    seen = {key(r) for r in existing_records}
    valid, errors, duplicates = [], [], 0

    for row_number, row in enumerate(reader, start=2):  # row 1 is the header
        if not any((value or "").strip() for value in row.values() if isinstance(value, str)):
            continue  # skip blank lines
        clean, row_errors = validate_record(row)
        if row_errors:
            errors.append({"row": row_number, "errors": row_errors})
            continue
        if key(clean) in seen:
            duplicates += 1
            continue
        seen.add(key(clean))
        is_demo = (row.get("data_source") or "").strip().lower() == "demo"
        valid.append((clean, is_demo))

    return {"valid": valid, "errors": errors[:MAX_IMPORT_ERRORS_SHOWN],
            "error_count": len(errors), "duplicates": duplicates}
