/* ==========================================================================
   entry.js - the "Add food record" form  ->  POST /api/records
   ========================================================================== */

(function () {
  "use strict";
  const { api, fmt, icon, escapeHtml, wasteLevel, wasteBadge, toast, todayISO,
          formToObject, validateRecord, setFieldErrors, clearFieldErrors, setButtonLoading } = FW;

  let form;

  // Live calculation panel ---------------------------------------------------
  function updateCalculation() {
    const d = formToObject(form);
    const prepared = parseFloat(d.quantity_prepared_kg), consumed = parseFloat(d.quantity_consumed_kg);
    const expected = parseInt(d.people_expected, 10), served = parseInt(d.people_served, 10);
    const set = (id, html) => { document.getElementById(id).innerHTML = html; };

    if (prepared > 0 && consumed >= 0 && consumed <= prepared) {
      const wasted = prepared - consumed;
      const pct = (wasted / prepared) * 100;
      const lvl = wasteLevel(pct);
      set("calc-pct", fmt.pct(pct));
      set("calc-wasted", fmt.kg(wasted, 2));
      set("calc-level", wasteBadge(pct, false));
      const meter = document.getElementById("calc-meter");
      meter.style.width = `${Math.min(pct / 30, 1) * 100}%`;
      meter.style.background = lvl.color;
    } else {
      set("calc-pct", prepared > 0 && consumed > prepared ? '<span style="font-size:18px;color:var(--bad)">Consumed &gt; prepared</span>' : "–");
      set("calc-wasted", "–");
      set("calc-level", "–");
      document.getElementById("calc-meter").style.width = "0";
    }
    set("calc-pp", served > 0 && consumed >= 0 ? fmt.kg(consumed / served, 3) : "–");
    set("calc-att", expected > 0 && served >= 0 ? fmt.pct((served / expected) * 100) : "–");
  }

  // Recently saved list --------------------------------------------------------
  async function loadRecent() {
    const el = document.getElementById("recent");
    try {
      const { data } = await api("/api/records?sort=id&order=desc");
      const rows = data.slice(0, 5);
      el.innerHTML = rows.length
        ? `<ul class="recent-list">${rows.map((r) => `
            <li><span><span class="cell-main">${escapeHtml(r.food_name)}</span>
              ${r.is_sample ? '<span class="badge badge-demo">Demo</span>' : ""}
              <div class="cell-sub">${fmt.date(r.preparation_date)} · ${escapeHtml(r.category)}</div></span>
              <span style="text-align:right"><span class="num">${fmt.kg(r.quantity_wasted_kg)}</span><div class="cell-sub">${fmt.pct(r.waste_percentage)} wasted</div></span></li>`).join("")}</ul>`
        : `<p class="muted">No records yet.</p>`;
    } catch (e) {
      el.innerHTML = `<p class="muted">${escapeHtml(e.message)}</p>`;
    }
  }

  // Food name suggestions also pick the matching category ------------------------
  async function loadSuggestions() {
    const { foods } = await FW.getCategories();
    document.getElementById("food-suggestions").innerHTML = foods.map((f) => `<option value="${escapeHtml(f.food_name)}">`).join("");
    document.getElementById("food_name").addEventListener("change", (e) => {
      const match = foods.find((f) => f.food_name.toLowerCase() === e.target.value.trim().toLowerCase());
      const cat = document.getElementById("category");
      if (match && !cat.value) cat.value = match.category;
    });
  }

  function showSuccess(record) {
    document.getElementById("success-area").innerHTML = `
      <div class="success-panel" role="status">${icon("checkCircle")}
        <div><strong>Record saved.</strong> ${escapeHtml(record.food_name)} on ${fmt.date(record.preparation_date)}:
          ${fmt.kg(record.quantity_wasted_kg, 2)} wasted (${fmt.pct(record.waste_percentage)}).</div>
        <div class="alert-actions"><a class="btn btn-secondary btn-sm" href="records.html">View records</a>
          <a class="btn btn-secondary btn-sm" href="dashboard.html">Open dashboard</a></div>
      </div>`;
  }

  async function onSubmit(event) {
    event.preventDefault();
    const data = formToObject(form);
    const errors = validateRecord(data);
    if (Object.keys(errors).length) {
      setFieldErrors(form, errors);
      toast("Please correct the highlighted fields.", "error");
      return;
    }
    clearFieldErrors(form);
    const button = document.getElementById("save-btn");
    setButtonLoading(button, true, "Saving…");
    try {
      const res = await api("/api/records", { method: "POST", body: data });
      toast(res.message);
      showSuccess(res.data);
      // Keep category and date for quick entry of the next dish from the same meal
      const keep = { category: data.category, preparation_date: data.preparation_date, people_expected: data.people_expected, people_served: data.people_served };
      form.reset();
      Object.entries(keep).forEach(([k, v]) => { form.elements[k].value = v; });
      form.elements.food_name.focus();
      updateCalculation();
      loadRecent();
    } catch (error) {
      if (error.details) setFieldErrors(form, error.details);
      toast(error.message, "error");
    } finally {
      setButtonLoading(button, false);
    }
  }

  document.addEventListener("DOMContentLoaded", async () => {
    form = document.getElementById("record-form");
    document.getElementById("save-btn").innerHTML = `${icon("check")}Save record`;
    const dateInput = document.getElementById("preparation_date");
    dateInput.max = todayISO();
    dateInput.value = todayISO();

    form.addEventListener("input", (e) => {
      updateCalculation();
      const field = e.target.closest(".field");
      if (field) field.classList.remove("invalid");
    });
    form.addEventListener("submit", onSubmit);
    form.addEventListener("reset", () => setTimeout(() => {
      clearFieldErrors(form); dateInput.value = todayISO(); updateCalculation();
    }));

    try {
      await FW.fillCategorySelect(document.getElementById("category"));
      await loadSuggestions();
    } catch (e) {
      toast(e.message, "error");
    }
    loadRecent();
  });
})();
