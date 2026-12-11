/* ==========================================================================
   app.js - code shared by every page
   - api()            : calls the Flask backend with fetch() and handles errors
   - renderLayout()   : draws the sidebar and top bar
   - toast()          : small success / error messages
   - helpers for formatting numbers, dates, waste levels, forms and modals
   Everything is attached to one global object called FW ("Food Waste").
   ========================================================================== */

(function () {
  "use strict";

  // If index.html is opened directly from disk (file://), talk to the local Flask server.
  const API_BASE = location.protocol === "file:" ? "http://127.0.0.1:5000" : "";

  // ------------------------------------------------------------------ icons
  // Simple line icons (24x24 SVG paths) so no icon library is needed.
  const ICONS = {
    leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
    home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    plusCircle: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>',
    bulb: '<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    alertCircle: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
    scale: '<path d="M12 3v18M5 21h14"/><path d="m5 7 14-2"/><path d="M2 15l3-8 3 8a3 3 0 0 1-6 0zM16 13l3-8 3 8a3 3 0 0 1-6 0z"/>',
    utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>',
    trashBin: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4h8v2M10 11v6M14 11v6"/>',
    percent: '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z"/>',
    trendUp: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    trendDown: '<path d="m22 17-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/>',
    minus: '<path d="M5 12h14"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    arrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/>',
    refresh: '<path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
    flask: '<path d="M9 3h6M10 3v6L4.5 18.5A2 2 0 0 0 6.2 21.5h11.6a2 2 0 0 0 1.7-3L14 9V3"/><path d="M7 15h10"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  };

  function icon(name, extraClass = "") {
    return `<svg class="icon ${extraClass}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ""}</svg>`;
  }

  // -------------------------------------------------------------- API calls
  class ApiError extends Error {
    constructor(message, status, details) {
      super(message);
      this.status = status;
      this.details = details || {};
    }
  }

  /**
   * Call the backend. Returns the parsed JSON body ({success, data, message}).
   * Throws ApiError with a friendly message if anything goes wrong.
   */
  async function api(path, options = {}) {
    const opts = { method: "GET", ...options, headers: { ...(options.headers || {}) } };
    if (opts.body && !(opts.body instanceof FormData) && typeof opts.body !== "string") {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(opts.body);
    }
    let response;
    try {
      response = await fetch(API_BASE + path, opts);
    } catch (networkError) {
      setApiStatus(false);
      throw new ApiError("Cannot reach the server. Is the Flask backend running (python app.py)?", 0);
    }
    setApiStatus(true);
    let body = null;
    try {
      body = await response.json();
    } catch (e) {
      throw new ApiError(`Unexpected response from the server (HTTP ${response.status}).`, response.status);
    }
    if (!response.ok || body.success === false) {
      throw new ApiError(body.error || `Request failed (HTTP ${response.status}).`, response.status, body.details);
    }
    return body;
  }

  // ------------------------------------------------------------- formatting
  const nf = (digits) => new Intl.NumberFormat("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const fmt = {
    num: (v, d = 0) => (v === null || v === undefined || isNaN(v) ? "–" : nf(d).format(v)),
    kg: (v, d = 1) => (v === null || v === undefined || isNaN(v) ? "–" : `${nf(d).format(v)} kg`),
    pct: (v, d = 1) => (v === null || v === undefined || isNaN(v) ? "–" : `${nf(d).format(v)}%`),
    date: (iso) => {
      if (!iso) return "–";
      const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
      return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    },
    shortDate: (iso) => {
      const d = new Date(iso + "T00:00:00");
      return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
    },
    dateTime: (iso) => {
      if (!iso) return "–";
      const d = new Date(iso);
      return d.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
    },
    weekday: (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short" }),
  };

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // Waste level thresholds - same as config.py on the backend
  const LOW_WASTE = 5, HIGH_WASTE = 15;
  function wasteLevel(pct) {
    if (pct <= LOW_WASTE) return { label: "Low", cls: "badge-good", icon: "checkCircle", color: "#22a55a" };
    if (pct <= HIGH_WASTE) return { label: "Moderate", cls: "badge-warn", icon: "alertCircle", color: "#e29a1a" };
    return { label: "High", cls: "badge-bad", icon: "alert", color: "#d92d20" };
  }
  function wasteBadge(pct, withValue = true) {
    const lvl = wasteLevel(pct);
    return `<span class="badge ${lvl.cls}">${icon(lvl.icon)}${withValue ? fmt.pct(pct) + " · " : ""}${lvl.label}</span>`;
  }

  function todayISO() {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function getQueryParam(name) {
    return new URLSearchParams(location.search).get(name);
  }

  // ------------------------------------------------------------------ layout
  const NAV = [
    { href: "index.html", page: "home", label: "Home", icon: "home" },
    { href: "dashboard.html", page: "dashboard", label: "Dashboard", icon: "dashboard" },
    { href: "data-entry.html", page: "entry", label: "Add Food Record", icon: "plusCircle" },
    { href: "prediction.html", page: "prediction", label: "Waste Prediction", icon: "target" },
    { href: "records.html", page: "records", label: "Historical Records", icon: "table" },
    { href: "recommendations.html", page: "recommendations", label: "Recommendations", icon: "bulb" },
  ];

  function renderLayout() {
    const page = document.body.dataset.page;
    const title = document.body.dataset.title || "";
    const sidebar = document.getElementById("sidebar");
    if (sidebar) {
      sidebar.innerHTML = `
        <a class="brand" href="index.html">
          <span class="brand-logo">${icon("leaf")}</span>
          <span><span class="brand-name">Food Waste</span><br><span class="brand-sub">Prediction System</span></span>
        </a>
        <div class="nav-label">Menu</div>
        <nav class="nav">
          ${NAV.map((n) => `<a href="${n.href}" class="${n.page === page ? "active" : ""}" ${n.page === page ? 'aria-current="page"' : ""}>${icon(n.icon)}<span>${n.label}</span></a>`).join("")}
        </nav>
        <div class="sidebar-footer">
          <strong>Statistical estimates</strong>
          Predictions use averages of your past records. They are estimates, not guarantees.
        </div>`;
    }
    const topbar = document.getElementById("topbar");
    if (topbar) {
      topbar.innerHTML = `
        <button class="icon-btn menu-btn" id="menu-btn" aria-label="Open menu">${icon("menu")}</button>
        <div>
          <div class="topbar-title">${escapeHtml(title)}</div>
        </div>
        <div class="topbar-right">
          <span class="status-pill" id="api-status" title="Connection to the Flask backend"><span class="status-dot"></span><span class="status-text">Connecting…</span></span>
          ${page !== "entry" ? `<a class="btn btn-primary btn-sm" href="data-entry.html">${icon("plus")}<span>New record</span></a>` : ""}
        </div>`;
      document.getElementById("menu-btn").addEventListener("click", () => document.body.classList.toggle("nav-open"));
    }
    const overlay = document.createElement("div");
    overlay.className = "sidebar-overlay";
    overlay.addEventListener("click", () => document.body.classList.remove("nav-open"));
    document.body.appendChild(overlay);

    if (!document.getElementById("toast-root")) {
      const root = document.createElement("div");
      root.id = "toast-root";
      root.setAttribute("aria-live", "polite");
      document.body.appendChild(root);
    }
  }

  function setApiStatus(online) {
    const pill = document.getElementById("api-status");
    if (!pill) return;
    pill.classList.toggle("online", online);
    pill.classList.toggle("offline", !online);
    pill.querySelector(".status-text").textContent = online ? "API connected" : "API offline";
  }

  // ------------------------------------------------------------------ toasts
  function toast(message, type = "success", timeout = 4200) {
    const root = document.getElementById("toast-root");
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.setAttribute("role", type === "error" ? "alert" : "status");
    const ic = type === "error" ? "alertCircle" : type === "info" ? "info" : "checkCircle";
    el.innerHTML = `${icon(ic)}<div>${escapeHtml(message)}</div><button class="toast-close" aria-label="Close">${icon("x")}</button>`;
    const close = () => { el.classList.add("hide"); setTimeout(() => el.remove(), 250); };
    el.querySelector(".toast-close").addEventListener("click", close);
    root.appendChild(el);
    if (timeout) setTimeout(close, timeout);
  }

  // ------------------------------------------------------------------ states
  function stateHtml(kind, title, text, actionHtml = "") {
    const ic = kind === "error" ? "alertCircle" : kind === "empty" ? "database" : "info";
    return `<div class="state ${kind}"><div class="state-icon">${icon(ic)}</div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p>${actionHtml ? `<div style="margin-top:14px">${actionHtml}</div>` : ""}</div>`;
  }
  function errorState(error, retryFnName) {
    const retry = retryFnName ? `<button class="btn btn-secondary btn-sm" onclick="${retryFnName}()">${icon("refresh")}Try again</button>` : "";
    return stateHtml("error", "Could not load data", error.message || String(error), retry);
  }

  function setButtonLoading(button, loading, loadingText) {
    if (loading) {
      button.dataset.originalHtml = button.innerHTML;
      button.disabled = true;
      button.innerHTML = `<span class="spinner"></span>${escapeHtml(loadingText || "Please wait…")}`;
    } else {
      button.disabled = false;
      if (button.dataset.originalHtml) button.innerHTML = button.dataset.originalHtml;
    }
  }

  // ------------------------------------------------------------------ forms
  function clearFieldErrors(form) {
    form.querySelectorAll(".field.invalid").forEach((f) => f.classList.remove("invalid"));
  }
  function setFieldErrors(form, errors) {
    clearFieldErrors(form);
    let first = null;
    Object.entries(errors || {}).forEach(([name, message]) => {
      const input = form.querySelector(`[name="${name}"]`);
      if (!input) return;
      const field = input.closest(".field");
      field.classList.add("invalid");
      const box = field.querySelector(".field-error");
      if (box) box.innerHTML = `${icon("alertCircle")}${escapeHtml(message)}`;
      if (!first) first = input;
    });
    if (first) first.focus();
  }
  function formToObject(form) {
    const data = {};
    new FormData(form).forEach((value, key) => { data[key] = typeof value === "string" ? value.trim() : value; });
    return data;
  }

  /**
   * Client-side validation for a food record (mirrors validation.py on the server).
   * The server checks everything again - never trust the browser alone.
   */
  function validateRecord(d) {
    const e = {};
    const num = (v) => (v === "" || v === undefined || v === null ? NaN : Number(v));
    const prepared = num(d.quantity_prepared_kg), consumed = num(d.quantity_consumed_kg);
    const expected = num(d.people_expected), served = num(d.people_served);

    if (!d.food_name) e.food_name = "Food name is required.";
    else if (d.food_name.length < 2 || d.food_name.length > 60) e.food_name = "Food name must be between 2 and 60 characters.";
    if (!d.category) e.category = "Food category is required.";

    if (isNaN(prepared)) e.quantity_prepared_kg = "Quantity prepared is required.";
    else if (prepared <= 0) e.quantity_prepared_kg = "Quantity prepared must be greater than 0.";
    else if (prepared > 10000) e.quantity_prepared_kg = "Quantity looks too large (maximum 10,000 kg).";

    if (isNaN(consumed)) e.quantity_consumed_kg = "Quantity consumed is required.";
    else if (consumed < 0) e.quantity_consumed_kg = "Quantity consumed cannot be negative.";
    else if (!isNaN(prepared) && consumed > prepared) e.quantity_consumed_kg = "Quantity consumed cannot be more than quantity prepared.";

    if (isNaN(expected)) e.people_expected = "People expected is required.";
    else if (!Number.isInteger(expected) || expected < 1) e.people_expected = "Enter a whole number of at least 1.";

    if (isNaN(served)) e.people_served = "People served is required.";
    else if (!Number.isInteger(served) || served < 0) e.people_served = "Enter a whole number (0 or more).";
    else if (served === 0 && consumed > 0) e.people_served = "People served must be at least 1 when food was consumed.";

    if (!d.preparation_date) e.preparation_date = "Date of preparation is required.";
    else if (d.preparation_date > todayISO()) e.preparation_date = "Date of preparation cannot be in the future.";
    return e;
  }

  // --------------------------------------------------------------- categories
  let categoriesCache = null;
  async function getCategories() {
    if (!categoriesCache) categoriesCache = (await api("/api/categories")).data;
    return categoriesCache;
  }
  async function fillCategorySelect(select, { placeholder = "Select a category", allLabel = null } = {}) {
    const { categories } = await getCategories();
    const first = allLabel ? `<option value="">${escapeHtml(allLabel)}</option>` : `<option value="" disabled selected>${escapeHtml(placeholder)}</option>`;
    select.innerHTML = first + categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  }

  // ------------------------------------------------------------------ modal
  function openModal({ title, bodyHtml, footerHtml = "", size = "" }) {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `
      <div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
        <div class="modal-header"><h3>${escapeHtml(title)}</h3><button class="icon-btn" data-close aria-label="Close">${icon("x")}</button></div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ""}
      </div>`;
    const close = () => { backdrop.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = (ev) => { if (ev.key === "Escape") close(); };
    backdrop.addEventListener("click", (ev) => { if (ev.target === backdrop || ev.target.closest("[data-close]")) close(); });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(backdrop);
    const focusable = backdrop.querySelector("input, select, .modal-footer .btn");
    if (focusable) focusable.focus();
    return { element: backdrop, close };
  }

  function confirmDialog({ title, message, confirmText = "Confirm", danger = false }) {
    return new Promise((resolve) => {
      const m = openModal({
        title, size: "sm",
        bodyHtml: `<p class="muted">${escapeHtml(message)}</p>`,
        footerHtml: `<button class="btn btn-secondary" data-close>Cancel</button><button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-ok>${escapeHtml(confirmText)}</button>`,
      });
      let answered = false;
      m.element.querySelector("[data-ok]").addEventListener("click", () => { answered = true; m.close(); resolve(true); });
      new MutationObserver((_, obs) => { if (!document.body.contains(m.element)) { obs.disconnect(); if (!answered) resolve(false); } })
        .observe(document.body, { childList: true });
    });
  }

  // ------------------------------------------------------------ chart setup
  const COLORS = {
    prepared: "#257de0",
    consumed: "#166534",
    waste: "#e8590c",
    wasteSoft: "rgba(232, 89, 12, .14)",
    grid: "#edf2ef",
    text: "#55665e",
  };
  function setupCharts() {
    if (!window.Chart) return;
    const C = window.Chart;
    C.defaults.font.family = getComputedStyle(document.body).fontFamily;
    C.defaults.font.size = 12;
    C.defaults.color = COLORS.text;
    C.defaults.maintainAspectRatio = false;
    C.defaults.plugins.legend.display = false; // we draw our own HTML legends
    const tt = C.defaults.plugins.tooltip;
    tt.backgroundColor = "#0b3b2c";
    tt.titleFont = { weight: "600", size: 12.5 };
    tt.bodyFont = { size: 12.5 };
    tt.padding = 10;
    tt.cornerRadius = 8;
    tt.boxPadding = 4;
    tt.usePointStyle = true;
    C.defaults.scale.grid.color = COLORS.grid;
    C.defaults.scale.border.display = false;
    C.defaults.elements.line.borderWidth = 2;
    C.defaults.elements.line.tension = 0.3;
    C.defaults.elements.point.radius = 0;
    C.defaults.elements.point.hoverRadius = 5;
    C.defaults.elements.point.hitRadius = 12;
    C.defaults.elements.bar.borderRadius = 4;
  }

  // ------------------------------------------------------------------- init
  document.addEventListener("DOMContentLoaded", () => {
    renderLayout();
    setupCharts();
    // Light-weight health check so the status pill is correct on every page
    api("/api/health").catch(() => {});
  });

  window.FW = {
    api, ApiError, icon, fmt, escapeHtml, wasteLevel, wasteBadge, todayISO, getQueryParam,
    toast, stateHtml, errorState, setButtonLoading,
    clearFieldErrors, setFieldErrors, formToObject, validateRecord,
    getCategories, fillCategorySelect, openModal, confirmDialog, COLORS,
  };
})();
