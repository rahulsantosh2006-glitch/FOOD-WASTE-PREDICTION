"""
Entry point for running the app on a web server (gunicorn, PythonAnywhere, etc.).

Run locally with:     cd backend  then  python app.py
Run in production:    gunicorn wsgi:app
"""
import os
import sys

# The backend modules import each other by name (import config, import database),
# so the backend folder must be on Python's search path.
BACKEND_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "backend")
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app import app  # noqa: E402

application = app  # some hosts (PythonAnywhere, cPanel) look for the name "application"
