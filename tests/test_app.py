"""
Automated tests for the Food Waste Prediction System.

Run from the project folder:
    python -m unittest discover -s tests -v

The tests use a temporary database, so your real data is never touched.
"""

import io
import os
import sys
import tempfile
import unittest
from datetime import date, timedelta

# Use a throw-away database BEFORE the app is imported
TEMP_DIR = tempfile.mkdtemp()
os.environ["FOOD_WASTE_DB"] = os.path.join(TEMP_DIR, "test.db")
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "backend"))

import database  # noqa: E402
from app import app  # noqa: E402
from prediction import predict_waste  # noqa: E402

VALID = {
    "food_name": "Jeera Rice",
    "category": "Rice & Grains",
    "quantity_prepared_kg": 40,
    "people_expected": 200,
    "people_served": 180,
    "quantity_consumed_kg": 34.5,
    "preparation_date": (date.today() - timedelta(days=1)).isoformat(),
}


def record(consumed, served, prepared=40.0, category="Rice & Grains"):
    return {"quantity_consumed_kg": consumed, "people_served": served, "quantity_prepared_kg": prepared,
            "waste_percentage": (prepared - consumed) / prepared * 100, "category": category}


class PredictionLogicTests(unittest.TestCase):
    """Test the maths directly, without the web server."""

    def test_formula_with_history(self):
        history = [record(36, 180), record(38, 190), record(40, 200)]  # exactly 0.2 kg/person
        r = predict_waste("Rice & Grains", 50, 200, history)
        self.assertEqual(r["method"], "category_history")
        self.assertAlmostEqual(r["avg_consumption_per_person"], 0.2)
        self.assertAlmostEqual(r["expected_consumption_kg"], 40.0)
        self.assertAlmostEqual(r["predicted_leftover_kg"], 10.0)
        self.assertAlmostEqual(r["waste_percentage"], 20.0)
        # identical ratios -> no variation -> minimum 5% margin
        self.assertAlmostEqual(r["recommended_quantity_kg"], 42.0)

    def test_leftover_is_never_negative(self):
        history = [record(40, 200)] * 3
        r = predict_waste("Rice & Grains", 30, 200, history)
        self.assertEqual(r["predicted_leftover_kg"], 0)
        self.assertEqual(r["waste_percentage"], 0)
        self.assertAlmostEqual(r["predicted_shortage_kg"], 10.0)

    def test_fallback_without_history(self):
        r = predict_waste("Breads", 30, 100, [])
        self.assertEqual(r["method"], "default_portion")
        self.assertEqual(r["confidence"], "Low")
        self.assertAlmostEqual(r["expected_consumption_kg"], 14.0)  # 0.14 kg x 100

    def test_fallback_with_limited_history(self):
        r = predict_waste("Breads", 30, 100, [record(16, 100, 20, "Breads")])  # 0.16 kg/person
        self.assertEqual(r["method"], "limited_history")
        self.assertAlmostEqual(r["avg_consumption_per_person"], 0.15)  # (0.16 + 0.14) / 2


class ApiTests(unittest.TestCase):
    """Test the REST API end to end through Flask's test client."""

    @classmethod
    def setUpClass(cls):
        cls.client = app.test_client()

    def test_demo_data_loaded_and_dashboard(self):
        res = self.client.get("/api/dashboard")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()["data"]
        self.assertGreater(data["summary"]["total_records"], 100)
        self.assertGreater(len(data["daily"]), 20)
        self.assertEqual(len(data["by_category"]), 5)
        s = data["summary"]
        self.assertAlmostEqual(s["total_prepared_kg"] - s["total_consumed_kg"], s["total_wasted_kg"], delta=0.5)

    def test_crud_cycle(self):
        # Create
        res = self.client.post("/api/records", json=VALID)
        self.assertEqual(res.status_code, 201)
        rec = res.get_json()["data"]
        self.assertAlmostEqual(rec["quantity_wasted_kg"], 5.5)
        self.assertAlmostEqual(rec["waste_percentage"], 13.75)
        self.assertEqual(rec["data_source"], "user")
        # Read
        res = self.client.get(f"/api/records?search=Jeera")
        self.assertEqual(res.get_json()["count"], 1)
        # Update
        res = self.client.put(f"/api/records/{rec['id']}", json={**VALID, "quantity_consumed_kg": 38})
        self.assertEqual(res.status_code, 200)
        self.assertAlmostEqual(res.get_json()["data"]["quantity_wasted_kg"], 2.0)
        # Delete
        self.assertEqual(self.client.delete(f"/api/records/{rec['id']}").status_code, 200)
        self.assertEqual(self.client.get(f"/api/records/{rec['id']}").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/records/{rec['id']}").status_code, 404)

    def test_validation_errors(self):
        bad = {**VALID, "quantity_consumed_kg": 50, "people_expected": "abc", "category": "Pizza",
               "preparation_date": (date.today() + timedelta(days=3)).isoformat(), "food_name": ""}
        res = self.client.post("/api/records", json=bad)
        self.assertEqual(res.status_code, 400)
        details = res.get_json()["details"]
        for field in ("quantity_consumed_kg", "people_expected", "category", "preparation_date", "food_name"):
            self.assertIn(field, details)
        self.assertEqual(self.client.post("/api/records", data="not json").status_code, 400)

    def test_filters(self):
        res = self.client.get("/api/records?category=Breads&start_date=2026-11-10&end_date=2026-11-12")
        rows = res.get_json()["data"]
        self.assertEqual(len(rows), 3)
        self.assertTrue(all(r["category"] == "Breads" for r in rows))
        self.assertEqual(self.client.get("/api/records?start_date=11/10/2026").status_code, 400)

    def test_predict_endpoint(self):
        res = self.client.post("/api/predict", json={"category": "Rice & Grains",
                                                     "planned_quantity_kg": 48, "expected_people": 210})
        self.assertEqual(res.status_code, 200)
        p = res.get_json()["data"]
        self.assertEqual(p["method"], "category_history")
        self.assertEqual(p["confidence"], "High")
        self.assertGreaterEqual(p["predicted_leftover_kg"], 0)
        self.assertAlmostEqual(p["expected_consumption_kg"],
                               p["avg_consumption_per_person"] * 210, delta=0.05)
        latest = self.client.get("/api/dashboard").get_json()["data"]["latest_prediction"]
        self.assertEqual(latest["id"], p["id"])
        res = self.client.post("/api/predict", json={"category": "Breads", "planned_quantity_kg": -1,
                                                     "expected_people": 0})
        self.assertEqual(res.status_code, 400)

    def test_recommendations(self):
        data = self.client.get("/api/recommendations").get_json()["data"]
        types = {r["type"] for r in data["recommendations"]}
        self.assertIn("reduce", types)     # rice is over-prepared in the demo data
        self.assertIn("increase", types)   # chapati often runs out
        self.assertTrue(data["disclaimer"])

    def test_export_and_import(self):
        res = self.client.get("/api/export?category=Breads")
        self.assertEqual(res.status_code, 200)
        self.assertIn("text/csv", res.content_type)
        text = res.get_data(as_text=True)
        self.assertIn("food_name,category", text)
        # Re-importing the same rows is detected as duplicates
        upload = {"file": (io.BytesIO(text.encode("utf-8")), "breads.csv")}
        res = self.client.post("/api/import", data=upload, content_type="multipart/form-data")
        body = res.get_json()["data"]
        self.assertEqual(body["imported"], 0)
        self.assertGreater(body["duplicates"], 0)
        # A new valid row and an invalid row
        csv_text = ("food_name,category,quantity_prepared_kg,people_expected,people_served,"
                    "quantity_consumed_kg,preparation_date\n"
                    f"Poha,Snacks,10,80,70,8.5,{VALID['preparation_date']}\n"
                    f"Bad Row,Snacks,10,80,70,12,{VALID['preparation_date']}\n")
        upload = {"file": (io.BytesIO(csv_text.encode()), "new.csv")}
        body = self.client.post("/api/import", data=upload, content_type="multipart/form-data").get_json()["data"]
        self.assertEqual(body["imported"], 1)
        self.assertEqual(body["error_count"], 1)

    def test_unknown_endpoint_returns_json(self):
        res = self.client.get("/api/nothing-here")
        self.assertEqual(res.status_code, 404)
        self.assertFalse(res.get_json()["success"])


if __name__ == "__main__":
    unittest.main()
