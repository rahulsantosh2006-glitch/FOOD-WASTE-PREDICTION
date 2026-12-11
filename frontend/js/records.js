/* ==========================================================================
   records.js - table of records with search, filters, sorting, pagination,
   edit (PUT), delete (DELETE), CSV export (GET /api/export) and import.
   ========================================================================== */

(function () {
  "use strict";
  const { api, fmt, icon, escapeHtml, wasteBadge, toast, errorState, stateHtml, openModal, confirmDialog,
          formToObject, validateRecord, setFieldErrors, setButtonLoading, todayISO } = FW;

  const PAGE_SIZE = 15;
  const state = { records: [], page: 1, sort: "preparation_date", order: "desc" };
  let categories = [];
  let searchTimer = null;

  const COLUMNS = [
    { key: "preparation_date", label: "Date" },
    { key: "food_name", label: "Food" },
    { key: "quantity_prepared_kg", label: "Prepared", right: true },
    { key: "quantity_consumed_kg", label: "Consumed", right: true },
    { key: "quantity_wasted_kg", label: "Wasted", right: true },
    { key: "waste_percentage", label: "Waste %" },
    { key: "people_served", label: "Served / Expected", right: true },
  ];

  function currentFilters() {
    const params = new URLSearchParams();
    const f = formToObject(document.getElementById("filters"));
    Object.entries(f).forEach(([k, v]) => { if (v) params.set(k, v); });
    return params;
  }

  async function loadRecords() {
    const area = document.getElementById("table-area");
    const params = currentFilters();
    if (params.get("start_date") && params.get("end_date") && params.get("start_date") > params.get("end_date")) {
      toast("The start date must be before the end date.", "error");
      return;
    }
    params.set("sort", state.sort);
    params.set("order", state.order);
    area.innerHTML = `<table class="table"><tbody>${Array(6).fill(`<tr class="loading-row"><td><div class="skeleton" style="height:16px"></div></td></tr>`).join("")}</tbody></table>`;
    try {
      const res = await api(`/api/records?${params}`);
      state.records = res.data;
      state.page = 1;
      renderTable();
    } catch (error) {
      area.innerHTML = errorState(error, "reloadRecords");
      document.getElementById("count-text").textContent = "";
      document.getElementById("pagination").innerHTML = "";
    }
  }
  window.reloadRecords = loadRecords;

  function renderTable() {
    const area = document.getElementById("table-area");
    const total = state.records.length;
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    state.page = Math.min(state.page, pages);
    const start = (state.page - 1) * PAGE_SIZE;
    const rows = state.records.slice(start, start + PAGE_SIZE);

    if (!total) {
      const filtered = [...currentFilters().keys()].length > 0;
      area.innerHTML = stateHtml("empty", filtered ? "No matching records" : "No records yet",
        filtered ? "Try a different search or clear the filters." : "Add your first food record to get started.",
        filtered ? "" : `<a class="btn btn-primary btn-sm" href="data-entry.html">${icon("plus")}Add record</a>`);
      document.getElementById("count-text").textContent = "0 records";
      document.getElementById("pagination").innerHTML = "";
      return;
    }

    const header = COLUMNS.map((c) => {
      const sorted = state.sort === c.key;
      const arrow = sorted ? (state.order === "asc" ? "▲" : "▼") : "↕";
      return `<th class="sortable ${c.right ? "r" : ""} ${sorted ? "sorted" : ""}" data-sort="${c.key}" aria-sort="${sorted ? (state.order === "asc" ? "ascending" : "descending") : "none"}">${c.label}<span class="sort-arrow">${arrow}</span></th>`;
    }).join("");

    area.innerHTML = `<table class="table">
      <thead><tr>${header}<th>Source</th><th class="r">Actions</th></tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td><div class="cell-main" style="font-weight:500">${fmt.date(r.preparation_date)}</div><div class="cell-sub">${fmt.weekday(r.preparation_date)}</div></td>
        <td><div class="cell-main">${escapeHtml(r.food_name)}</div><div class="cell-sub">${escapeHtml(r.category)}</div></td>
        <td class="r num">${fmt.kg(r.quantity_prepared_kg)}</td>
        <td class="r num">${fmt.kg(r.quantity_consumed_kg)}</td>
        <td class="r num" style="font-weight:600">${fmt.kg(r.quantity_wasted_kg)}</td>
        <td>${wasteBadge(r.waste_percentage)}</td>
        <td class="r num">${fmt.num(r.people_served)} / ${fmt.num(r.people_expected)}</td>
        <td>${r.is_sample ? '<span class="badge badge-demo">Demo</span>' : '<span class="badge">User</span>'}</td>
        <td><div class="row-actions">
          <button class="icon-btn" data-edit="${r.id}" title="Edit record" aria-label="Edit ${escapeHtml(r.food_name)}">${icon("edit")}</button>
          <button class="icon-btn danger" data-delete="${r.id}" title="Delete record" aria-label="Delete ${escapeHtml(r.food_name)}">${icon("trash")}</button>
        </div></td></tr>`).join("")}</tbody></table>`;

    const wasted = state.records.reduce((s, r) => s + r.quantity_wasted_kg, 0);
    document.getElementById("count-text").innerHTML =
      `Showing <strong>${start + 1}–${start + rows.length}</strong> of <strong>${total}</strong> records · ${fmt.kg(wasted)} wasted in total`;
    document.getElementById("pagination").innerHTML = `
      <button class="btn btn-secondary btn-sm" data-page="${state.page - 1}" ${state.page === 1 ? "disabled" : ""}>Previous</button>
      <span class="small">Page ${state.page} of ${pages}</span>
      <button class="btn btn-secondary btn-sm" data-page="${state.page + 1}" ${state.page === pages ? "disabled" : ""}>Next</button>`;
  }

  // ---------------------------------------------------------------- edit
  function recordFormHtml(r) {
    const opt = categories.map((c) => `<option ${c === r.category ? "selected" : ""}>${escapeHtml(c)}</option>`).join("");
    const field = (name, label, input) => `<div class="field"><label for="edit-${name}">${label}<span class="req">*</span></label>${input}<div class="field-error"></div></div>`;
    const num = (name, value, suffix, step, min) => `<div class="input-group"><input class="input" id="edit-${name}" name="${name}" type="number" step="${step}" min="${min}" value="${value}"><span class="suffix">${suffix}</span></div>`;
    return `<form id="edit-form" novalidate><div class="form-grid">
      ${field("food_name", "Food name", `<input class="input" id="edit-food_name" name="food_name" maxlength="60" value="${escapeHtml(r.food_name)}">`)}
      ${field("category", "Food category", `<select class="select" id="edit-category" name="category">${opt}</select>`)}
      ${field("quantity_prepared_kg", "Quantity prepared", num("quantity_prepared_kg", r.quantity_prepared_kg, "kg", "0.01", "0.01"))}
      ${field("quantity_consumed_kg", "Quantity consumed", num("quantity_consumed_kg", r.quantity_consumed_kg, "kg", "0.01", "0"))}
      ${field("people_expected", "People expected", num("people_expected", r.people_expected, "people", "1", "1"))}
      ${field("people_served", "People served", num("people_served", r.people_served, "people", "1", "0"))}
      ${field("preparation_date", "Date of preparation", `<input class="input" id="edit-preparation_date" name="preparation_date" type="date" max="${todayISO()}" value="${r.preparation_date}">`)}
    </div>${r.is_sample ? `<div class="alert alert-demo" style="margin-top:16px">${icon("flask")}<div>This is a demonstration record. It stays marked as demo data after editing.</div></div>` : ""}</form>`;
  }

  function openEdit(id) {
    const record = state.records.find((r) => r.id === id);
    if (!record) return;
    const modal = openModal({
      title: `Edit record #${id}`,
      bodyHtml: recordFormHtml(record),
      footerHtml: `<button class="btn btn-secondary" data-close>Cancel</button><button class="btn btn-primary" id="edit-save">${icon("check")}Save changes</button>`,
    });
    const form = modal.element.querySelector("#edit-form");
    form.addEventListener("input", (e) => { const f = e.target.closest(".field"); if (f) f.classList.remove("invalid"); });
    const save = async (event) => {
      if (event) event.preventDefault();
      const data = formToObject(form);
      const errors = validateRecord(data);
      if (Object.keys(errors).length) { setFieldErrors(form, errors); return; }
      const button = modal.element.querySelector("#edit-save");
      setButtonLoading(button, true, "Saving…");
      try {
        const res = await api(`/api/records/${id}`, { method: "PUT", body: data });
        toast(res.message);
        modal.close();
        const keepPage = state.page;
        await loadRecords();
        state.page = keepPage;
        renderTable();
      } catch (error) {
        if (error.details) setFieldErrors(form, error.details);
        toast(error.message, "error");
        setButtonLoading(button, false);
      }
    };
    form.addEventListener("submit", save);
    modal.element.querySelector("#edit-save").addEventListener("click", save);
  }

  async function deleteRecord(id) {
    const r = state.records.find((x) => x.id === id);
    const ok = await confirmDialog({
      title: "Delete this record?",
      message: `${r.food_name} on ${fmt.date(r.preparation_date)} will be permanently removed from the database.`,
      confirmText: "Delete", danger: true,
    });
    if (!ok) return;
    try {
      const res = await api(`/api/records/${id}`, { method: "DELETE" });
      toast(res.message);
      state.records = state.records.filter((x) => x.id !== id);
      renderTable();
    } catch (error) {
      toast(error.message, "error");
    }
  }

  // ------------------------------------------------------- import / export
  function exportCsv() {
    const base = location.protocol === "file:" ? "http://127.0.0.1:5000" : "";
    const link = document.createElement("a");
    link.href = `${base}/api/export?${currentFilters()}`;
    link.download = "";
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast("CSV export started (uses the current filters).", "info");
  }

  async function importCsv(file) {
    const body = new FormData();
    body.append("file", file);
    const button = document.getElementById("import-btn");
    setButtonLoading(button, true, "Importing…");
    try {
      const res = await api("/api/import", { method: "POST", body });
      const d = res.data;
      if (d.error_count) {
        const list = d.errors.map((e) => `<li><strong>Row ${e.row}:</strong> ${escapeHtml(Object.values(e.errors).join(" "))}</li>`).join("");
        openModal({
          title: "Import finished with some problems",
          bodyHtml: `<p>${escapeHtml(res.message)}</p><ul class="method-list" style="margin-top:12px;max-height:260px;overflow:auto">${list}</ul>
            ${d.error_count > d.errors.length ? `<p class="small muted">Only the first ${d.errors.length} problems are shown.</p>` : ""}`,
          footerHtml: `<button class="btn btn-primary" data-close>OK</button>`,
        });
      } else {
        toast(res.message);
      }
      loadRecords();
    } catch (error) {
      toast(error.message, "error");
    } finally {
      setButtonLoading(button, false);
      document.getElementById("import-file").value = "";
    }
  }

  async function reloadDemo() {
    const ok = await confirmDialog({
      title: "Reload demonstration data?",
      message: "The sample records are deleted and loaded again from data/sample_food_data.csv. Your own records are not changed.",
      confirmText: "Reload demo data",
    });
    if (!ok) return;
    try { const res = await api("/api/sample-data", { method: "POST" }); toast(res.message); loadRecords(); }
    catch (e) { toast(e.message, "error"); }
  }

  // ------------------------------------------------------------------- init
  document.addEventListener("DOMContentLoaded", async () => {
    document.getElementById("search-icon").outerHTML = icon("search");
    document.getElementById("import-btn").innerHTML = `${icon("upload")}Import CSV`;
    document.getElementById("export-btn").innerHTML = `${icon("download")}Export CSV`;
    document.getElementById("demo-btn").innerHTML = `${icon("refresh")}Reload demo data`;

    const filters = document.getElementById("filters");
    filters.addEventListener("submit", (e) => { e.preventDefault(); loadRecords(); });
    filters.addEventListener("change", (e) => { if (e.target.id !== "search") loadRecords(); });
    document.getElementById("search").addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadRecords, 300); // wait until the user stops typing
    });
    filters.addEventListener("reset", () => setTimeout(loadRecords));

    document.getElementById("table-area").addEventListener("click", (e) => {
      const th = e.target.closest("th[data-sort]");
      if (th) {
        const key = th.dataset.sort;
        state.order = state.sort === key && state.order === "desc" ? "asc" : "desc";
        state.sort = key;
        loadRecords();
        return;
      }
      const edit = e.target.closest("[data-edit]");
      if (edit) return openEdit(Number(edit.dataset.edit));
      const del = e.target.closest("[data-delete]");
      if (del) return deleteRecord(Number(del.dataset.delete));
    });
    document.getElementById("pagination").addEventListener("click", (e) => {
      const b = e.target.closest("[data-page]");
      if (b && !b.disabled) { state.page = Number(b.dataset.page); renderTable(); window.scrollTo({ top: 0, behavior: "smooth" }); }
    });

    document.getElementById("export-btn").addEventListener("click", exportCsv);
    document.getElementById("import-btn").addEventListener("click", () => document.getElementById("import-file").click());
    document.getElementById("import-file").addEventListener("change", (e) => { if (e.target.files[0]) importCsv(e.target.files[0]); });
    document.getElementById("demo-btn").addEventListener("click", reloadDemo);

    try {
      await FW.fillCategorySelect(document.getElementById("filter-category"), { allLabel: "All categories" });
      categories = (await FW.getCategories()).categories;
      const pre = FW.getQueryParam("category");
      if (pre) document.getElementById("filter-category").value = pre;
    } catch (e) {
      toast(e.message, "error");
    }
    loadRecords();
  });
})();
