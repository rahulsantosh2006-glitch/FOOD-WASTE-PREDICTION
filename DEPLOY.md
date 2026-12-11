# Running in Antigravity and putting the app on a website

This guide has two parts:

1. **Open and run the project in Antigravity IDE** on your own computer.
2. **Put it online** so anyone can open it at a web address.

> **Important:** this is a Python (Flask) app with a database. It needs hosting that
> runs Python. Hosting that only serves HTML or PHP files (basic shared hosting,
> GitHub Pages, Netlify static sites) **cannot run it**. If you only upload the
> `frontend` folder, the pages open but show "Cannot reach the server" and no data.
> The options below run Python, and two of them are free.

---

## Part 1: Run it in Antigravity IDE

Antigravity is based on VS Code, so the steps are the same as in VS Code.

1. Install **Python 3.10 or newer** from <https://www.python.org/downloads/>.
   On Windows, tick **"Add Python to PATH"** during setup.
2. Unzip the project. In Antigravity choose **File → Open Folder** and select the
   `food-waste-prediction` folder (the one that contains `wsgi.py` and `README.md`).
3. Open a terminal (**Terminal → New Terminal**) and run:

   **Windows**
   ```
   python -m venv venv
   venv\Scripts\activate
   pip install -r requirements.txt
   cd backend
   python app.py
   ```

   **macOS / Linux**
   ```
   python3 -m venv venv
   source venv/bin/activate
   pip install -r requirements.txt
   cd backend
   python app.py
   ```

4. Open <http://127.0.0.1:5000> in your browser. Press `Ctrl+C` in the terminal to stop.

If PowerShell blocks `activate`, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`
once and try again.

You can also ask Antigravity's agent: *"Create a virtual environment, install
requirements.txt and run backend/app.py"*. It will run the same commands.

---

## Part 2: Put it on a website

### Files that make deployment work (already included)

| File | Purpose |
|------|---------|
| `wsgi.py` | Entry point that web servers use to start the app |
| `requirements.txt` | Packages the server installs: Flask, plus gunicorn, the production server |
| `Procfile` | Start command for Railway and similar hosts |
| `render.yaml` | Ready-made settings for Render |
| `.gitignore` | Stops the virtual environment and database from being uploaded to GitHub |

The database (`backend/food_waste.db`) is **created automatically** the first time
the app starts on the server, and the demo data is loaded.

### Option A: PythonAnywhere (free, recommended, data is kept)

Your records are stored permanently, so this is the best choice for a SQLite app.
Your address will be `https://YOURNAME.pythonanywhere.com`.

1. Create a free account at <https://www.pythonanywhere.com>.
2. Open the **Files** tab and upload the project zip. Then open a **Bash console**
   (Consoles tab) and run:
   ```
   unzip food-waste-prediction-website.zip
   cd food-waste-prediction
   python3.12 -m venv venv
   source venv/bin/activate
   pip install -r requirements.txt
   ```
3. Open the **Web** tab → **Add a new web app** → **Manual configuration** → **Python 3.12**.
4. On the Web tab, set:
   - **Source code:** `/home/YOURNAME/food-waste-prediction`
   - **Virtualenv:** `/home/YOURNAME/food-waste-prediction/venv`
5. Click the **WSGI configuration file** link. Delete everything in it and paste:
   ```python
   import sys
   path = "/home/YOURNAME/food-waste-prediction"
   if path not in sys.path:
       sys.path.insert(0, path)
   from wsgi import application
   ```
   Replace `YOURNAME` with your PythonAnywhere username, then save.
6. Click the green **Reload** button and open your site's address.

### Option B: Render (free, deploys from GitHub)

1. Create a GitHub repository and upload the contents of the `food-waste-prediction`
   folder to it, so that `wsgi.py` sits at the top level of the repository.
2. Sign in at <https://render.com> → **New → Blueprint** → choose your repository.
   Render reads `render.yaml` and sets everything up.
   (Or **New → Web Service**: build command `pip install -r requirements.txt`, start
   command `gunicorn wsgi:app --workers 1 --threads 4 --bind 0.0.0.0:$PORT`.)
3. After a few minutes you get an address like `https://food-waste-prediction.onrender.com`.

**Note:** on Render's free plan the disk is temporary. When the app restarts or is
redeployed, the database is recreated with only the demo data, so records you
added are lost. A free site also "sleeps" when unused, and the first visit takes
about a minute to wake it. Use PythonAnywhere, or add a Render persistent disk
(paid) and set the `FOOD_WASTE_DB` environment variable to a path on that disk,
if you need to keep data.

### Option C: Railway or another host that reads a Procfile

Upload the project (usually through GitHub). The host installs `requirements.txt`
and starts the app with the command in `Procfile`.

### Using your own domain name

PythonAnywhere (paid plans), Render and Railway all let you connect a domain you
own (for example `foodwaste.yourcollege.edu`) in their settings. Each shows the
DNS record to add at your domain registrar.

---

## Settings you can change (environment variables)

| Variable | Default | Meaning |
|----------|---------|---------|
| `PORT` | `5000` | Port the app listens on (hosts set this automatically) |
| `FOOD_WASTE_DB` | `backend/food_waste.db` | Where the SQLite database file is stored |
| `HOST` | `127.0.0.1` | Address for `python app.py`; `0.0.0.0` makes it reachable from other devices on your network |
| `FLASK_DEBUG` | `1` | Debug mode for `python app.py` only. Gunicorn never uses debug mode |

## Before you share the link

- **Anyone with the link can add, edit and delete records.** The app has no login,
  which is fine for a project demo. Add user accounts before using it with real
  kitchen data. This is listed under future work in the README.
- Keep `--workers 1` in the start command. SQLite works best with one process, and
  4 threads are plenty for a demo.
- To remove the demo data on the live site, use the **Remove demo data** button on
  the dashboard.

## Troubleshooting a deployed site

| Problem | Fix |
|---------|-----|
| Pages load but say "Cannot reach the server" | Only the frontend was uploaded, or the host does not run Python. Use one of the options above |
| PythonAnywhere shows "Something went wrong" | Open the **error log** link on the Web tab. Usually the path in the WSGI file has the wrong username |
| `ModuleNotFoundError: No module named 'config'` | The start command must be `gunicorn wsgi:app`, run from the project's top folder, not `gunicorn app:app` |
| Render build fails on Python version | Check the `PYTHON_VERSION` value in `render.yaml` (3.10 or newer) |
| Added records disappeared (Render) | Expected on the free plan, see the note under Option B |
