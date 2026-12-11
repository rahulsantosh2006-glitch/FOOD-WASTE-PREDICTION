/* ==========================================================================
   prediction.js - sends the plan to POST /api/predict and shows the result.
   All the maths happens in the Python backend (prediction.py).
   ========================================================================== */

(function () {
  "use strict";
  const { api, fmt, icon, escapeHtml, wasteBadge, toast, formToObject, setFieldErrors,
          clearFieldErrors, setButtonLoading, confirmDialog, COLORS } = FW;
  let comparisonChart = null;
  let categoryCounts = {};

  function validate(d) {
    const e = {};
    if (!d.category) e.category = "Select a food category.";
    const q = Number(d.planned_quantity_kg);
    if (d.planned_quantity_kg === "" || isNaN(q)) e.planned_quantity_kg = "Planned quantity is required.";
    else if (q <= 0) e.planned_quantity_kg = "Planned quantity must be greater than 0.";
    else if (q > 10000) e.planned_quantity_kg = "Quantity looks too large (maximum 10,000 kg).";
    const p = Number(d.expected_people);
    if (d.expected_people === "" || isNaN(p)) e.expected_people = "Expected number of people is required.";
    else if (!Number.isInteger(p) || p < 1) e.expected_people = "Enter a whole number of at least 1.";
    return e;
  }

  function confidenceBadge(conf) {
    const cls = conf === "High" ? "badge-good" : conf === "Medium" ? "badge-info" : "badge-warn";
    return `<span class="badge ${cls}">${icon(conf === "Low" ? "alertCircle" : "checkCircle")}${conf} confidence</span>`;
  }

  function renderResult(r) {
    const diff = r.difference_kg;
    const diffText = Math.abs(diff) < 0.05
      ? "Same as your plan"
      : `${diff > 0 ? "+" : "−"}${fmt.kg(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than your plan`;
    const shortage = r.predicted_shortage_kg > 0
      ? `<div class="alert alert-warn" style="margin:18px 22px 0">${icon("alert")}<div><strong>Possible shortage.</strong> Expected consumption is ${fmt.kg(r.predicted_shortage_kg, 2)} more than the planned quantity, so the leftover is shown as 0 kg.</div></div>`
      : "";

    document.getElementById("result").innerHTML = `
      <div class="card result-card" aria-live="polite">
        <div class="result-head">
          <div>
            <h2>${escapeHtml(r.category)} · ${fmt.num(r.expected_people)} people</h2>
            <p>Plan: ${fmt.kg(r.planned_quantity_kg, 2)} · Method: ${escapeHtml(r.method_label)} · ${r.records_used} record(s) used</p>
          </div>
          ${confidenceBadge(r.confidence).replace("badge ", "badge badge-on-dark ")}
        </div>

        <div class="result-metrics">
          <div class="metric">
            <div class="l">Predicted leftover</div>
            <div class="v">${fmt.num(r.predicted_leftover_kg, 1)}<span class="unit">kg</span></div>
            <div class="small muted">Expected consumption ${fmt.kg(r.expected_consumption_kg)}</div>
          </div>
          <div class="metric">
            <div class="l">Predicted waste</div>
            <div class="v">${fmt.num(r.waste_percentage, 1)}<span class="unit">%</span></div>
            <div>${wasteBadge(r.waste_percentage, false)}${r.historical_avg_waste_pct !== null ? ` <span class="small muted">history ${fmt.pct(r.historical_avg_waste_pct)}</span>` : ""}</div>
          </div>
          <div class="metric accent">
            <div class="l">Recommended quantity</div>
            <div class="v">${fmt.num(r.recommended_quantity_kg, 1)}<span class="unit">kg</span></div>
            <div class="small muted">${diffText} · includes ${fmt.pct(r.safety_margin_pct)} margin</div>
          </div>
        </div>
        ${shortage}

        <div class="card-body" style="padding-top:20px">
          <div class="grid grid-2" style="gap:26px">
            <div>
              <h3 class="card-title" style="margin-bottom:14px">How this was calculated</h3>
              <ol class="calc-steps">${r.steps.map((s) => `
                <li><div class="t"><span>${escapeHtml(s.title)}</span><span class="res">${escapeHtml(s.result)}</span></div>
                    <code>${escapeHtml(s.formula)}</code><div class="n">${escapeHtml(s.note)}</div></li>`).join("")}
              </ol>
            </div>
            <div>
              <h3 class="card-title" style="margin-bottom:6px">Plan compared with the estimate</h3>
              <div class="legend" style="margin-bottom:6px">
                <span class="legend-item"><span class="legend-swatch box" style="background:${COLORS.prepared}"></span>Planned</span>
                <span class="legend-item"><span class="legend-swatch box" style="background:${COLORS.consumed}"></span>Expected consumption</span>
                <span class="legend-item"><span class="legend-swatch box" style="background:#5f6f68"></span>Recommended</span>
              </div>
              <div class="chart-box short"><canvas id="chart-compare" role="img" aria-label="Bar chart comparing planned, expected and recommended quantities"></canvas></div>
              <h3 class="card-title" style="margin:18px 0 10px">Suggestions for this plan</h3>
              <ul class="advice-list">${r.advice.map((a) => `<li>${icon("bulb")}<span>${escapeHtml(a)}</span></li>`).join("")}</ul>
            </div>
          </div>
        </div>
        <div class="disclaimer">${icon("info")}<span><strong>Estimate, not a guarantee.</strong> ${escapeHtml(r.disclaimer)}</span></div>
      </div>`;

    if (comparisonChart) comparisonChart.destroy();
    const values = [r.planned_quantity_kg, r.expected_consumption_kg, r.recommended_quantity_kg];
    comparisonChart = new Chart(document.getElementById("chart-compare"), {
      type: "bar",
      data: {
        labels: ["Planned", "Expected consumption", "Recommended"],
        datasets: [{ data: values, backgroundColor: [COLORS.prepared, COLORS.consumed, "#5f6f68"], maxBarThickness: 26, borderSkipped: "start" }],
      },
      options: {
        indexAxis: "y",
        scales: { x: { beginAtZero: true, title: { display: true, text: "kg" }, ticks: { maxTicksLimit: 5 } }, y: { grid: { display: false } } },
        plugins: { tooltip: { callbacks: { label: (ctx) => ` ${fmt.kg(ctx.parsed.x, 2)}` } } },
      },
    });
  }

  async function loadHistory() {
    const el = document.getElementById("history");
    try {
      const { data } = await api("/api/predictions?limit=8");
      if (!data.length) {
        el.innerHTML = `<p class="muted" style="padding:0 22px 22px">No predictions yet. Your predictions will be listed here.</p>`;
        return;
      }
      el.innerHTML = `<table class="table"><thead><tr>
          <th>When</th><th>Category</th><th class="r">Planned</th><th class="r">People</th><th class="r">Expected</th>
          <th class="r">Leftover</th><th>Waste</th><th class="r">Recommended</th><th>Confidence</th></tr></thead>
        <tbody>${data.map((p) => `<tr>
          <td>${fmt.dateTime(p.created_at)}</td><td class="cell-main">${escapeHtml(p.category)}</td>
          <td class="r num">${fmt.kg(p.planned_quantity_kg)}</td><td class="r num">${fmt.num(p.expected_people)}</td>
          <td class="r num">${fmt.kg(p.expected_consumption_kg)}</td><td class="r num">${fmt.kg(p.predicted_leftover_kg)}</td>
          <td>${wasteBadge(p.waste_percentage)}</td><td class="r num" style="font-weight:600">${fmt.kg(p.recommended_quantity_kg)}</td>
          <td>${confidenceBadge(p.confidence)}</td></tr>`).join("")}</tbody></table>`;
    } catch (e) {
      el.innerHTML = `<p class="muted" style="padding:0 22px 22px">${escapeHtml(e.message)}</p>`;
    }
  }

  async function onSubmit(event) {
    event.preventDefault();
    const form = event.target;
    const data = formToObject(form);
    const errors = validate(data);
    if (Object.keys(errors).length) { setFieldErrors(form, errors); return; }
    clearFieldErrors(form);

    const button = document.getElementById("predict-btn");
    setButtonLoading(button, true, "Calculating…");
    document.getElementById("result").style.opacity = ".55";
    try {
      const res = await api("/api/predict", { method: "POST", body: data });
      renderResult(res.data);
      toast("Prediction generated and saved.");
      loadHistory();
      if (window.innerWidth < 1100) document.getElementById("result").scrollIntoView({ behavior: "smooth" });
    } catch (error) {
      if (error.details) setFieldErrors(form, error.details);
      toast(error.message, "error");
    } finally {
      setButtonLoading(button, false);
      document.getElementById("result").style.opacity = "";
    }
  }

  function updateCategoryHint() {
    const cat = document.getElementById("category").value;
    const hint = document.getElementById("category-hint");
    if (!cat) { hint.innerHTML = "&nbsp;"; return; }
    const n = categoryCounts[cat] || 0;
    hint.textContent = n >= 3 ? `${n} historical records available for this category.`
      : n > 0 ? `Only ${n} record(s) - the estimate will use a fallback and have low confidence.`
      : "No history yet - a standard portion size will be used.";
  }

  document.addEventListener("DOMContentLoaded", async () => {
    document.getElementById("predict-btn").innerHTML = `${icon("sparkles")}Generate prediction`;
    document.querySelector("#result .state-icon").innerHTML = icon("target");
    document.getElementById("clear-history").innerHTML = `${icon("trash")}Clear history`;
    const form = document.getElementById("predict-form");
    form.addEventListener("submit", onSubmit);
    form.addEventListener("input", (e) => { const f = e.target.closest(".field"); if (f) f.classList.remove("invalid"); });
    document.getElementById("category").addEventListener("change", updateCategoryHint);

    document.getElementById("clear-history").addEventListener("click", async () => {
      if (!(await confirmDialog({ title: "Clear prediction history?", message: "This removes all saved predictions. Food records are not affected.", confirmText: "Clear", danger: true }))) return;
      try { const res = await api("/api/predictions", { method: "DELETE" }); toast(res.message); loadHistory(); }
      catch (e) { toast(e.message, "error"); }
    });

    try {
      await FW.fillCategorySelect(document.getElementById("category"));
      const { data } = await api("/api/dashboard");
      data.by_category.forEach((c) => { categoryCounts[c.category] = c.records; });
      const pre = FW.getQueryParam("category");
      if (pre) { document.getElementById("category").value = pre; updateCategoryHint(); }
    } catch (e) {
      toast(e.message, "error");
    }
    loadHistory();
  });
})();
