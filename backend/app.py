"""
app.py
------
The Flask web server. It does two jobs:
  1. Serves the frontend (the HTML, CSS and JavaScript files in /frontend)
  2. Provides a REST API under /api that the frontend calls with fetch()

Each route is short: read the request -> validate -> call database / prediction
functions -> return JSON. The real work happens in the other modules.

Run it with:   python app.py      then open  http://127.0.0.1:5000
"""

import os
from datetime import datetime

from flask import Flask, Response, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException

import config
import database
from csv_tools import parse_import_csv, records_to_csv
from prediction import predict_waste
from recommendations import build_recommendations
from validation import validate_date_param, validate_prediction_input, validate_record

app = Flask(__name__, static_folder=config.FRONTEND_DIR, static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = 2 * 1024 * 1024  # CSV uploads up to 2 MB
app.json.sort_keys = False  # keep keys in the order we wrote them


# ---------------------------------------------------------------------------
# Small helpers so every response has the same shape
# ---------------------------------------------------------------------------


def ok(data=None, message=None, status=200, **extra):
    body = {"success": True, "data": data}
    if message:
        body["message"] = message
    body.update(extra)
    return jsonify(body), status


def fail(message, status=400, details=None):
    body = {"success": False, "error": message}
    if details:
        body["details"] = details
    return jsonify(body), status


def read_filters():
    """Read the optional filters used by /api/records and /api/export."""
    start, start_err = validate_date_param(request.args.get("start_date"), "start_date")
    end, end_err = validate_date_param(request.args.get("end_date"), "end_date")
    errors = {k: v for k, v in (("start_date", start_err), ("end_date", end_err)) if v}
    category = request.args.get("category") or None
    if category and category not in config.CATEGORIES:
        errors["category"] = "Unknown category."
    filters = {
        "search": (request.args.get("search") or "").strip() or None,
        "category": category,
        "start_date": start,
        "end_date": end,
        "source": request.args.get("source") or None,
    }
    return filters, errors


# Allow the frontend to call the API even if index.html is opened straight from disk.
@app.after_request
def add_cors_headers(response):
    if request.path.startswith("/api/"):
        response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
    return response


# ---------------------------------------------------------------------------
# Frontend pages
# ---------------------------------------------------------------------------


@app.route("/")
def home():
    return send_from_directory(config.FRONTEND_DIR, "index.html")


# ---------------------------------------------------------------------------
# General information
# ---------------------------------------------------------------------------


@app.get("/api/health")
def health():
    return ok({"status": "running", "time": datetime.now().isoformat(timespec="seconds"),
               "records": database.count_records()})


@app.get("/api/categories")
def categories():
    return ok({"categories": config.CATEGORIES, "default_portions_kg": config.DEFAULT_PORTION_KG,
               "foods": database.get_food_names()})


# ---------------------------------------------------------------------------
# Food records (CRUD)
# ---------------------------------------------------------------------------


@app.get("/api/records")
def list_records():
    filters, errors = read_filters()
    if errors:
        return fail("Invalid filter.", 400, errors)
    records = database.get_records(
        **filters,
        sort=request.args.get("sort", "preparation_date"),
        order=request.args.get("order", "desc"),
    )
    return ok(records, count=len(records))


@app.post("/api/records")
def create_record():
    clean, errors = validate_record(request.get_json(silent=True))
    if errors:
        return fail("Please correct the highlighted fields.", 400, errors)
    record = database.add_record(clean)
    return ok(record, "Record saved successfully.", 201)


@app.get("/api/records/<int:record_id>")
def get_record(record_id):
    record = database.get_record(record_id)
    if record is None:
        return fail(f"Record {record_id} was not found.", 404)
    return ok(record)


@app.put("/api/records/<int:record_id>")
def update_record(record_id):
    if database.get_record(record_id) is None:
        return fail(f"Record {record_id} was not found.", 404)
    clean, errors = validate_record(request.get_json(silent=True))
    if errors:
        return fail("Please correct the highlighted fields.", 400, errors)
    return ok(database.update_record(record_id, clean), "Record updated successfully.")


@app.delete("/api/records/<int:record_id>")
def delete_record(record_id):
    if not database.delete_record(record_id):
        return fail(f"Record {record_id} was not found.", 404)
    return ok({"id": record_id}, "Record deleted.")


# ---------------------------------------------------------------------------
# Prediction
# ---------------------------------------------------------------------------


@app.post("/api/predict")
def predict():
    clean, errors = validate_prediction_input(request.get_json(silent=True))
    if errors:
        return fail("Please correct the highlighted fields.", 400, errors)
    history = database.get_category_history(clean["category"])
    result = predict_waste(clean["category"], clean["planned_quantity_kg"],
                           clean["expected_people"], history)
    result["id"] = database.save_prediction(result)
    return ok(result, "Prediction generated.")


@app.get("/api/predictions")
def prediction_history():
    limit = request.args.get("limit", "10")
    if not limit.isdigit() or not 1 <= int(limit) <= 100:
        return fail("limit must be a number between 1 and 100.")
    return ok(database.get_predictions(int(limit)))


@app.delete("/api/predictions")
def clear_prediction_history():
    return ok({"deleted": database.clear_predictions()}, "Prediction history cleared.")


# ---------------------------------------------------------------------------
# Dashboard and recommendations
# ---------------------------------------------------------------------------


@app.get("/api/dashboard")
def dashboard():
    filters, errors = read_filters()
    if errors:
        return fail("Invalid filter.", 400, errors)
    stats = database.get_dashboard_stats(filters["start_date"], filters["end_date"])
    stats["latest_prediction"] = database.get_latest_prediction()
    stats["record_counts"] = database.count_records()
    return ok(stats)


@app.get("/api/recommendations")
def recommendations():
    records = database.get_records()
    result = build_recommendations(records, database.get_latest_prediction())
    return ok(result)


# ---------------------------------------------------------------------------
# CSV export / import and demonstration data
# ---------------------------------------------------------------------------


@app.get("/api/export")
def export_csv():
    filters, errors = read_filters()
    if errors:
        return fail("Invalid filter.", 400, errors)
    records = database.get_records(**filters, order="asc")
    filename = f"food_records_{datetime.now():%Y%m%d_%H%M}.csv"
    return Response(
        "﻿" + records_to_csv(records),  # the BOM helps Excel show the file correctly
        mimetype="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/api/import")
def import_csv():
    upload = request.files.get("file")
    if upload is None or not upload.filename:
        return fail("Choose a CSV file to import.")
    if not upload.filename.lower().endswith(".csv"):
        return fail("Only .csv files can be imported.")

    raw = upload.read()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")

    try:
        result = parse_import_csv(text, database.get_records())
    except ValueError as error:
        return fail(str(error))

    user_rows = [r for r, demo in result["valid"] if not demo]
    demo_rows = [r for r, demo in result["valid"] if demo]
    database.insert_many(user_rows, is_sample=False)
    database.insert_many(demo_rows, is_sample=True)

    imported = len(result["valid"])
    message = f"Imported {imported} record(s)."
    if result["duplicates"]:
        message += f" Skipped {result['duplicates']} duplicate(s)."
    if result["error_count"]:
        message += f" {result['error_count']} row(s) had errors."
    return ok({"imported": imported, "duplicates": result["duplicates"],
               "error_count": result["error_count"], "errors": result["errors"]}, message)


@app.post("/api/sample-data")
def reload_sample_data():
    count = database.load_sample_data()
    return ok({"loaded": count}, f"Loaded {count} demonstration records.")


@app.delete("/api/sample-data")
def remove_sample_data():
    count = database.delete_sample_data()
    return ok({"deleted": count}, f"Removed {count} demonstration records.")


# ---------------------------------------------------------------------------
# Error handling: the API always answers with JSON, never an HTML error page
# ---------------------------------------------------------------------------


@app.errorhandler(HTTPException)
def handle_http_error(error):
    if request.path.startswith("/api/"):
        messages = {404: "API endpoint not found.", 405: "Method not allowed for this endpoint.",
                    413: "The uploaded file is too large (maximum 2 MB)."}
        return fail(messages.get(error.code, error.description), error.code)
    return error


@app.errorhandler(Exception)
def handle_unexpected_error(error):
    app.logger.exception(error)
    return fail("Something went wrong on the server. Please try again.", 500)


# Create the database tables when the module is loaded (also when tests import it).
database.init_db()

if __name__ == "__main__":
    # Local development server. On a live website the app is started by
    # gunicorn through wsgi.py instead (see DEPLOY.md), so this block is not used there.
    port = int(os.environ.get("PORT", 5000))
    host = os.environ.get("HOST", "127.0.0.1")
    debug = os.environ.get("FLASK_DEBUG", "1") == "1"
    print(f"\n  Food Waste Prediction System running at http://127.0.0.1:{port}\n")
    app.run(host=host, port=port, debug=debug)
