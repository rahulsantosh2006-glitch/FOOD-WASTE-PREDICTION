# Food Waste Prediction System

A web application that records how much food a kitchen prepares and how much is eaten,
shows the waste on a dashboard, and **estimates leftovers before cooking** using a simple
statistical model built on past records.

- **Frontend:** HTML5, CSS3, JavaScript, Chart.js (stored locally, so no internet is needed)
- **Backend:** Python 3, Flask, REST API, JSON
- **Database:** SQLite (`backend/food_waste.db`), with CSV import and export

> **Important:** The predictions are statistical estimates based on averages of past records.
> They are not guaranteed outcomes, and the basic version does **not** use machine learning.

---

## 1. Features

| Section | What it does |
|---|---|
| **Home** | Overview, live totals, links to every module |
| **Dashboard** | Total prepared, consumed and wasted food, average waste %, latest prediction, three interactive charts (prepared vs consumed, daily waste trend, waste by category), date filter |
| **Add Food Record** | Validated form with a live waste calculation; saves to SQLite |
| **Waste Prediction** | Category + planned kg + expected people → predicted leftover, waste %, recommended quantity, step-by-step explanation, confidence level |
| **Historical Records** | Search, category / source / date filters, sorting, pagination, edit, delete, CSV export, CSV import |
| **Recommendations** | Rule-based suggestions (reduce, increase, monitor, attendance, weekend pattern), each with its evidence |

---

## 2. Project structure

```
food-waste-prediction/
├── backend/
│   ├── app.py               # Flask app: routes only (REST API + serves the frontend)
│   ├── config.py            # Settings: categories, portion sizes, thresholds, paths
│   ├── database.py          # All SQLite code: tables, CRUD, dashboard statistics
│   ├── validation.py        # Input validation for records and predictions
│   ├── prediction.py        # The statistical prediction model (no database code)
│   ├── recommendations.py   # Rule-based recommendations
│   ├── csv_tools.py         # CSV import / export
│   ├── requirements.txt     # Python packages (only Flask)
│   └── food_waste.db        # SQLite database (created automatically on first run)
├── frontend/
│   ├── index.html           # Home
│   ├── dashboard.html
│   ├── data-entry.html      # Food data entry form
│   ├── prediction.html
│   ├── records.html
│   ├── recommendations.html
│   ├── css/style.css
│   └── js/
│       ├── app.js           # Shared: fetch() wrapper, sidebar, toasts, modals, validation
│       ├── dashboard.js  entry.js  prediction.js  records.js  recommendations.js
│       └── vendor/chart.umd.min.js   # Chart.js 4 (MIT licence)
├── data/
│   ├── sample_food_data.csv       # 120 DEMONSTRATION records (Nov 2026)
│   └── generate_sample_data.py    # Script that created the demo CSV
├── tests/test_app.py        # 12 automated tests (CRUD, validation, prediction, CSV)
├── docs/
│   ├── screenshots/         # Screenshots of every page
│   └── diagrams/            # Architecture, algorithm and database diagrams
├── wsgi.py                  # Entry point for web servers (gunicorn, PythonAnywhere)
├── requirements.txt         # Packages for hosting (Flask + gunicorn)
├── Procfile, render.yaml    # Ready-made start settings for Railway / Render
├── DEPLOY.md                # How to run in Antigravity and put the app online
└── README.md
```

---

> **Using Antigravity IDE or putting the app on a website?** See **[DEPLOY.md](DEPLOY.md)**.

## 3. Run it on Windows with VS Code (step by step)

### 3.1 Install the tools (once)

1. **Python 3.10 or newer**: download from <https://www.python.org/downloads/>.
   In the installer, **tick “Add python.exe to PATH”**, then click *Install Now*.
2. **VS Code**: download from <https://code.visualstudio.com/>.
3. Open VS Code, go to the Extensions view (`Ctrl+Shift+X`) and install the **Python** extension (by Microsoft).

### 3.2 Open the project

1. Unzip `food-waste-prediction.zip`, for example to `C:\Projects\food-waste-prediction`.
2. In VS Code: **File → Open Folder…** and choose the `food-waste-prediction` folder.
3. Open a terminal: **Terminal → New Terminal** (or press ``Ctrl+` ``). It opens in the project folder.

### 3.3 Create a virtual environment and install Flask

Type these commands in the VS Code terminal (PowerShell):

```bash
python -m venv venv
```

```bash
venv\Scripts\activate
```

You should now see `(venv)` at the start of the prompt.

> If PowerShell says *“running scripts is disabled on this system”*, run this once and then try again:
> ```bash
> Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
> ```
> Or switch the terminal to **Command Prompt** (the `˅` arrow next to `+` in the terminal panel).

```bash
pip install -r backend\requirements.txt
```

VS Code may ask *“Select the newly created environment as the workspace interpreter?”* Click **Yes**.

### 3.4 Start the application

```bash
cd backend
```

```bash
python app.py
```

You will see:

```
[database] First run: loaded 120 demonstration records.
  Food Waste Prediction System running at http://127.0.0.1:5000
```

Open **<http://127.0.0.1:5000>** in your browser (Chrome, Edge or Firefox).
Keep the terminal open while you use the app. Press `Ctrl+C` in the terminal to stop the server.

Next time you only need:

```bash
venv\Scripts\activate
```

```bash
cd backend
```

```bash
python app.py
```

### 3.5 Run the automated tests (optional)

From the project folder (not `backend`), with the virtual environment active:

```bash
python -m unittest discover -s tests -v
```

The tests use a temporary database, so your real data is not changed. Expected result: `Ran 12 tests ... OK`.

### 3.6 macOS / Linux

Use the same steps, but run `python3 -m venv venv`, then `source venv/bin/activate` to activate it, and write paths with `/` instead of `\`.

---

## 4. Using the application

1. **Dashboard:** the 120 demo records fill the charts straight away. Hover over the charts to see exact values. Use *From / To* to filter by date.
2. **Add Food Record:** fill in all fields. The panel on the right shows the waste as you type. Invalid input (for example, consumed more than prepared, or a future date) is highlighted and is never saved.
3. **Waste Prediction:** choose *Rice & Grains*, enter `48` kg and `210` people, then select **Generate prediction**. The result card explains each step of the calculation.
4. **Historical Records:** search, filter, sort by clicking column headers, edit (pencil icon), delete (bin icon), **Export CSV** (uses the current filters) or **Import CSV**.
5. **Recommendations:** suggestions such as *“Consider reducing preparation of Rice & Grains”*, with the evidence each one is based on.

### Demonstration data

`data/sample_food_data.csv` contains **invented demonstration records** for a kitchen serving about 200 people
(Steamed Rice, Chapati, Vegetable Curry, Dal Tadka, Chicken Biryani, 1–30 November 2026).
Demo rows are marked with a purple **Demo** badge. You can remove them from the dashboard banner
(**Remove demo data**) and reload them on the Records page (**Reload demo data**). Your own records are never affected.

To start again with a completely empty database, stop the server, delete `backend/food_waste.db`
and start the server again. The demo data is loaded again on that first run.

### CSV format for import

The first row must contain these column names (in any order):

```
food_name,category,quantity_prepared_kg,people_expected,people_served,quantity_consumed_kg,preparation_date
Poha,Snacks,12,90,80,10.4,2026-12-01
```

- `category` must be one of: Rice & Grains, Breads, Curries, Lentils & Dal, Rice Dishes, Snacks, Desserts, Beverages, Other
- `preparation_date` uses the format `YYYY-MM-DD`
- Every row is validated. Invalid rows are reported with their row number, and duplicates are skipped.

---

## 5. How the prediction works

All calculations happen in Python (`backend/prediction.py`):

```
Average consumption per person = total kg consumed ÷ total people served   (30 most recent records of the category)
Expected consumption           = average per person × expected people
Predicted leftover             = planned quantity − expected consumption   (never below 0)
Waste percentage               = predicted leftover ÷ planned quantity × 100
Recommended quantity           = expected consumption × (1 + safety margin)
```

- **Safety margin:** how much daily consumption per person has varied (coefficient of variation), kept between 5% and 15%.
- **Shortage:** if the plan is smaller than the expected consumption, the leftover is 0 and a possible shortage is shown instead.
- **Fallbacks for missing history:**
  - 3 or more records: use the category's own history (confidence *High* with 10+ records, otherwise *Medium*)
  - 1–2 records: blend their average 50/50 with a standard portion size (confidence *Low*)
  - no records: use the standard portion size from `config.py` (confidence *Low*)

**Known limitation:** when a dish runs out, the record shows what was available, not the full demand.
History can therefore under-estimate demand for dishes that often sell out (Chapati in the demo data).
The recommendations page flags these dishes separately.

---

## 6. REST API reference

All endpoints return JSON shaped as `{"success": true, "data": ...}` or `{"success": false, "error": "...", "details": {field: message}}`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Server status and record counts |
| GET | `/api/categories` | Categories, standard portions, known food names |
| GET | `/api/records` | List records. Optional query: `search`, `category`, `start_date`, `end_date`, `source` (`demo`/`user`), `sort`, `order` |
| POST | `/api/records` | Add a record (JSON body) → `201 Created` |
| GET | `/api/records/<id>` | One record |
| PUT | `/api/records/<id>` | Update a record |
| DELETE | `/api/records/<id>` | Delete a record |
| POST | `/api/predict` | `{"category", "planned_quantity_kg", "expected_people"}` → prediction (also saved) |
| GET | `/api/predictions?limit=10` | Recent predictions |
| DELETE | `/api/predictions` | Clear prediction history |
| GET | `/api/dashboard` | Summary, daily series, category breakdown, top foods, latest prediction (`start_date`, `end_date` optional) |
| GET | `/api/recommendations` | Recommendations + category statistics |
| GET | `/api/export` | Download records as CSV (same filters as `/api/records`) |
| POST | `/api/import` | Upload a CSV file (form field `file`) |
| POST / DELETE | `/api/sample-data` | Reload / remove demonstration data |

Example with `curl`:

```bash
curl -X POST http://127.0.0.1:5000/api/predict -H "Content-Type: application/json" -d "{\"category\": \"Rice & Grains\", \"planned_quantity_kg\": 48, \"expected_people\": 210}"
```

Validation errors return status `400` with a message per field, unknown ids return `404`, and unexpected
server errors return `500` with a friendly message. The API never returns an HTML error page.

---

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| `'python' is not recognized` | Reinstall Python and tick **Add python.exe to PATH**, or use `py` instead of `python` |
| `No module named flask` | Activate the virtual environment (`venv\Scripts\activate`), then `pip install -r backend\requirements.txt` |
| Pages show “API offline” | The Flask server is not running. Start it with `python app.py` inside `backend` |
| `Address already in use` / port 5000 busy | Run `set PORT=5050` (Command Prompt) or `$env:PORT=5050` (PowerShell), then `python app.py`, and open `http://127.0.0.1:5050` |
| Want to reset everything | Stop the server, delete `backend\food_waste.db`, start again |

---

## 8. Possible future improvements

- Use day of the week, weather and menu combinations as extra inputs (for example with linear regression)
- Separate weekday and weekend averages in the prediction
- User accounts and multiple kitchens
- Record the number of people turned away, so demand for dishes that sell out can be measured
