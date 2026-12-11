"""
database.py
-----------
Everything that talks to the SQLite database lives in this file.
The routes in app.py never write SQL themselves; they call these functions.

Tables
  food_records  - one row per food item prepared on a given date
  predictions   - every prediction made on the Prediction page (for history)
  app_settings  - small key/value store (e.g. "has the demo data been loaded?")
"""

import csv
import sqlite3
from contextlib import contextmanager
from datetime import datetime

import config

# ---------------------------------------------------------------------------
# Connection helpers
# ---------------------------------------------------------------------------


def get_connection():
    """Open a connection. Rows behave like dictionaries: row["food_name"]."""
    conn = sqlite3.connect(config.DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def db_session():
    """Use as `with db_session() as conn:` - commits on success, rolls back on error,
    and always closes the connection (important on Windows, where open files are locked)."""
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _now():
    return datetime.now().isoformat(timespec="seconds")


def _record_to_dict(row):
    """Convert a database row into a plain dict that can be sent as JSON."""
    if row is None:
        return None
    record = dict(row)
    record["is_sample"] = bool(record.get("is_sample"))
    record["data_source"] = "demo" if record["is_sample"] else "user"
    return record


# ---------------------------------------------------------------------------
# Database initialisation
# ---------------------------------------------------------------------------

SCHEMA = """
CREATE TABLE IF NOT EXISTS food_records (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    food_name             TEXT    NOT NULL,
    category              TEXT    NOT NULL,
    quantity_prepared_kg  REAL    NOT NULL CHECK (quantity_prepared_kg > 0),
    people_expected       INTEGER NOT NULL CHECK (people_expected > 0),
    people_served         INTEGER NOT NULL CHECK (people_served >= 0),
    quantity_consumed_kg  REAL    NOT NULL CHECK (quantity_consumed_kg >= 0),
    quantity_wasted_kg    REAL    NOT NULL,
    waste_percentage      REAL    NOT NULL,
    preparation_date      TEXT    NOT NULL,          -- YYYY-MM-DD
    is_sample             INTEGER NOT NULL DEFAULT 0, -- 1 = demonstration data
    created_at            TEXT    NOT NULL,
    updated_at            TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_records_category ON food_records(category);
CREATE INDEX IF NOT EXISTS idx_records_date     ON food_records(preparation_date);

CREATE TABLE IF NOT EXISTS predictions (
    id                         INTEGER PRIMARY KEY AUTOINCREMENT,
    category                   TEXT NOT NULL,
    planned_quantity_kg        REAL NOT NULL,
    expected_people            INTEGER NOT NULL,
    avg_consumption_per_person REAL NOT NULL,
    expected_consumption_kg    REAL NOT NULL,
    predicted_leftover_kg      REAL NOT NULL,
    predicted_shortage_kg      REAL NOT NULL,
    waste_percentage           REAL NOT NULL,
    recommended_quantity_kg    REAL NOT NULL,
    method                     TEXT NOT NULL,
    confidence                 TEXT NOT NULL,
    records_used               INTEGER NOT NULL,
    created_at                 TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
    key   TEXT PRIMARY KEY,
    value TEXT
);
"""


def init_db(load_sample=True):
    """Create the tables (if missing). On the very first run, load the demo data."""
    with db_session() as conn:
        conn.executescript(SCHEMA)
        already_initialised = conn.execute(
            "SELECT value FROM app_settings WHERE key = 'initialised'"
        ).fetchone()
        if not already_initialised:
            conn.execute("INSERT INTO app_settings (key, value) VALUES ('initialised', ?)", (_now(),))

    if load_sample and not already_initialised:
        count = load_sample_data()
        print(f"[database] First run: loaded {count} demonstration records.")


# ---------------------------------------------------------------------------
# Food records: Create, Read, Update, Delete
# ---------------------------------------------------------------------------


def _calculate_waste(prepared, consumed):
    """Waste = prepared - consumed, and the percentage of prepared food that was wasted."""
    wasted = round(max(prepared - consumed, 0.0), 2)
    percentage = round((wasted / prepared) * 100, 2) if prepared > 0 else 0.0
    return wasted, percentage


def add_record(data, is_sample=False, conn=None):
    """Insert one validated record and return it (with its new id)."""
    wasted, waste_pct = _calculate_waste(data["quantity_prepared_kg"], data["quantity_consumed_kg"])
    now = _now()
    own_connection = conn is None
    conn = conn or get_connection()
    try:
        cursor = conn.execute(
            """
            INSERT INTO food_records (food_name, category, quantity_prepared_kg, people_expected,
                people_served, quantity_consumed_kg, quantity_wasted_kg, waste_percentage,
                preparation_date, is_sample, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["food_name"], data["category"], data["quantity_prepared_kg"],
                data["people_expected"], data["people_served"], data["quantity_consumed_kg"],
                wasted, waste_pct, data["preparation_date"], 1 if is_sample else 0, now, now,
            ),
        )
        new_id = cursor.lastrowid
        if own_connection:
            conn.commit()
            return get_record(new_id)
        return new_id
    finally:
        if own_connection:
            conn.close()


def get_record(record_id):
    with db_session() as conn:
        row = conn.execute("SELECT * FROM food_records WHERE id = ?", (record_id,)).fetchone()
    return _record_to_dict(row)


# Columns the records table may be sorted by (whitelist protects against SQL injection).
SORTABLE_COLUMNS = {
    "preparation_date", "food_name", "category", "quantity_prepared_kg",
    "quantity_consumed_kg", "quantity_wasted_kg", "waste_percentage",
    "people_expected", "people_served", "id",
}


def get_records(search=None, category=None, start_date=None, end_date=None,
                source=None, sort="preparation_date", order="desc", limit=None):
    """Return records matching the optional filters, newest first by default."""
    query = "SELECT * FROM food_records WHERE 1 = 1"
    params = []

    if search:
        query += " AND (food_name LIKE ? OR category LIKE ?)"
        params += [f"%{search}%", f"%{search}%"]
    if category:
        query += " AND category = ?"
        params.append(category)
    if start_date:
        query += " AND preparation_date >= ?"
        params.append(start_date)
    if end_date:
        query += " AND preparation_date <= ?"
        params.append(end_date)
    if source == "demo":
        query += " AND is_sample = 1"
    elif source == "user":
        query += " AND is_sample = 0"

    sort = sort if sort in SORTABLE_COLUMNS else "preparation_date"
    order = "ASC" if str(order).lower() == "asc" else "DESC"
    query += f" ORDER BY {sort} {order}, id {order}"

    if limit:
        query += " LIMIT ?"
        params.append(int(limit))

    with db_session() as conn:
        rows = conn.execute(query, params).fetchall()
    return [_record_to_dict(r) for r in rows]


def update_record(record_id, data):
    """Update a record. Returns the updated record, or None if the id does not exist."""
    if get_record(record_id) is None:
        return None
    wasted, waste_pct = _calculate_waste(data["quantity_prepared_kg"], data["quantity_consumed_kg"])
    with db_session() as conn:
        conn.execute(
            """
            UPDATE food_records
               SET food_name = ?, category = ?, quantity_prepared_kg = ?, people_expected = ?,
                   people_served = ?, quantity_consumed_kg = ?, quantity_wasted_kg = ?,
                   waste_percentage = ?, preparation_date = ?, updated_at = ?
             WHERE id = ?
            """,
            (
                data["food_name"], data["category"], data["quantity_prepared_kg"],
                data["people_expected"], data["people_served"], data["quantity_consumed_kg"],
                wasted, waste_pct, data["preparation_date"], _now(), record_id,
            ),
        )
    return get_record(record_id)


def delete_record(record_id):
    """Delete a record. Returns True if something was deleted."""
    with db_session() as conn:
        cursor = conn.execute("DELETE FROM food_records WHERE id = ?", (record_id,))
    return cursor.rowcount > 0


def get_category_history(category, limit=config.HISTORY_WINDOW):
    """Most recent records for one category - the input for the prediction model."""
    return get_records(category=category, sort="preparation_date", order="desc", limit=limit)


def get_food_names():
    """Distinct food names, used for auto-complete on the data entry form."""
    with db_session() as conn:
        rows = conn.execute(
            "SELECT food_name, category, COUNT(*) AS n FROM food_records "
            "GROUP BY food_name, category ORDER BY n DESC"
        ).fetchall()
    return [dict(r) for r in rows]


# ---------------------------------------------------------------------------
# Demonstration data and CSV import
# ---------------------------------------------------------------------------


def insert_many(records, is_sample=False):
    """Insert a list of validated records in a single transaction. Returns the count."""
    with db_session() as conn:
        for record in records:
            add_record(record, is_sample=is_sample, conn=conn)
    return len(records)


def load_sample_data():
    """(Re)load the demonstration CSV. Old demo rows are replaced, user rows are kept."""
    from validation import validate_record  # local import avoids a circular import

    delete_sample_data()
    valid = []
    with open(config.SAMPLE_CSV_PATH, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            clean, errors = validate_record(row)
            if not errors:
                valid.append(clean)
    return insert_many(valid, is_sample=True)


def delete_sample_data():
    with db_session() as conn:
        cursor = conn.execute("DELETE FROM food_records WHERE is_sample = 1")
    return cursor.rowcount


def count_records():
    with db_session() as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS total, COALESCE(SUM(is_sample), 0) AS demo FROM food_records"
        ).fetchone()
    return {"total": row["total"], "demo": row["demo"], "user": row["total"] - row["demo"]}


# ---------------------------------------------------------------------------
# Dashboard statistics
# ---------------------------------------------------------------------------


def _date_filter(start_date, end_date):
    clause, params = " WHERE 1 = 1", []
    if start_date:
        clause += " AND preparation_date >= ?"
        params.append(start_date)
    if end_date:
        clause += " AND preparation_date <= ?"
        params.append(end_date)
    return clause, params


def get_dashboard_stats(start_date=None, end_date=None):
    """Totals, daily series and category breakdown - all computed with SQL."""
    where, params = _date_filter(start_date, end_date)
    with db_session() as conn:
        totals = conn.execute(
            f"""
            SELECT COUNT(*)                               AS total_records,
                   COALESCE(SUM(quantity_prepared_kg), 0) AS total_prepared,
                   COALESCE(SUM(quantity_consumed_kg), 0) AS total_consumed,
                   COALESCE(SUM(quantity_wasted_kg), 0)   AS total_wasted,
                   COALESCE(AVG(waste_percentage), 0)     AS avg_waste_pct,
                   COALESCE(SUM(people_served), 0)        AS total_people_served,
                   COALESCE(SUM(is_sample), 0)            AS demo_records,
                   MIN(preparation_date)                  AS first_date,
                   MAX(preparation_date)                  AS last_date
              FROM food_records {where}
            """,
            params,
        ).fetchone()

        daily = conn.execute(
            f"""
            SELECT preparation_date AS date,
                   SUM(quantity_prepared_kg) AS prepared,
                   SUM(quantity_consumed_kg) AS consumed,
                   SUM(quantity_wasted_kg)   AS wasted
              FROM food_records {where}
             GROUP BY preparation_date
             ORDER BY preparation_date
            """,
            params,
        ).fetchall()

        by_category = conn.execute(
            f"""
            SELECT category,
                   COUNT(*)                  AS records,
                   SUM(quantity_prepared_kg) AS prepared,
                   SUM(quantity_consumed_kg) AS consumed,
                   SUM(quantity_wasted_kg)   AS wasted,
                   AVG(waste_percentage)     AS avg_waste_pct
              FROM food_records {where}
             GROUP BY category
             ORDER BY wasted DESC
            """,
            params,
        ).fetchall()

        top_foods = conn.execute(
            f"""
            SELECT food_name, category,
                   COUNT(*)              AS records,
                   SUM(quantity_wasted_kg) AS wasted,
                   AVG(waste_percentage)   AS avg_waste_pct
              FROM food_records {where}
             GROUP BY food_name, category
             ORDER BY wasted DESC
             LIMIT 5
            """,
            params,
        ).fetchall()

    total_prepared = totals["total_prepared"]
    summary = {
        "total_records": totals["total_records"],
        "total_prepared_kg": round(total_prepared, 2),
        "total_consumed_kg": round(totals["total_consumed"], 2),
        "total_wasted_kg": round(totals["total_wasted"], 2),
        "avg_waste_pct": round(totals["avg_waste_pct"], 2),
        "overall_waste_rate_pct": round(totals["total_wasted"] / total_prepared * 100, 2) if total_prepared else 0,
        "total_people_served": totals["total_people_served"],
        "demo_records": totals["demo_records"],
        "first_date": totals["first_date"],
        "last_date": totals["last_date"],
    }

    def rounded(rows):
        out = []
        for r in rows:
            item = dict(r)
            for key, value in item.items():
                if isinstance(value, float):
                    item[key] = round(value, 2)
            out.append(item)
        return out

    daily_list = rounded(daily)
    for day in daily_list:
        day["waste_pct"] = round(day["wasted"] / day["prepared"] * 100, 2) if day["prepared"] else 0

    return {
        "summary": summary,
        "daily": daily_list,
        "by_category": rounded(by_category),
        "top_foods": rounded(top_foods),
    }


# ---------------------------------------------------------------------------
# Predictions history
# ---------------------------------------------------------------------------

PREDICTION_FIELDS = [
    "category", "planned_quantity_kg", "expected_people", "avg_consumption_per_person",
    "expected_consumption_kg", "predicted_leftover_kg", "predicted_shortage_kg",
    "waste_percentage", "recommended_quantity_kg", "method", "confidence", "records_used",
]


def save_prediction(result):
    """Store the key numbers of a prediction so the dashboard can show the latest one."""
    values = [result[f] for f in PREDICTION_FIELDS] + [_now()]
    placeholders = ", ".join("?" for _ in values)
    columns = ", ".join(PREDICTION_FIELDS + ["created_at"])
    with db_session() as conn:
        cursor = conn.execute(f"INSERT INTO predictions ({columns}) VALUES ({placeholders})", values)
        new_id = cursor.lastrowid
    return new_id


def get_predictions(limit=10):
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM predictions ORDER BY id DESC LIMIT ?", (int(limit),)
        ).fetchall()
    return [dict(r) for r in rows]


def get_latest_prediction():
    rows = get_predictions(limit=1)
    return rows[0] if rows else None


def clear_predictions():
    with db_session() as conn:
        cursor = conn.execute("DELETE FROM predictions")
    return cursor.rowcount
