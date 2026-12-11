/* ==========================================================================
   dashboard.js - loads GET /api/dashboard and draws KPI cards + charts
   ========================================================================== */

(function () {
  "use strict";
  const { api, fmt, icon, escapeHtml, wasteBadge, toast, errorState, COLORS } = FW;
  const charts = {}; // keep references so charts can be destroyed and redrawn

  function kpiCard({ label, value, unit, sub, iconName, iconClass = "" }) {
    return `
      <div class="card kpi">
        <div class="kpi-top"><span class="kpi-label">${label}</span><span class="kpi-icon ${iconClass}">${icon(iconName)}</span></div>
        <div class="kpi-value">${value}${unit ? `<span class="unit">${unit}</span>` : ""}</div>
        <div class="kpi-sub">${sub}</div>
      </div>`;
  }

  function renderKpis(summary, latest) {
    const consumedShare = summary.total_prepared_kg ? (summary.total_consumed_kg / summary.total_prepared_kg) * 100 : 0;
    const latestHtml = latest
      ? `<div class="card kpi highlight">
           <div class="kpi-top"><span class="kpi-label">Latest waste prediction</span><span class="kpi-icon">${icon("target")}</span></div>
           <div class="kpi-value">${fmt.pct(latest.waste_percentage)}<span class="unit">waste</span></div>
           <div class="kpi-sub">${escapeHtml(latest.category)} · ${fmt.kg(latest.predicted_leftover_kg)} leftover ·
             recommend ${fmt.kg(latest.recommended_quantity_kg)}</div>
           <div class="kpi-sub">${fmt.dateTime(latest.created_at)} · <a href="prediction.html">New prediction →</a></div>
         </div>`
      : `<div class="card kpi highlight">
           <div class="kpi-top"><span class="kpi-label">Latest waste prediction</span><span class="kpi-icon">${icon("target")}</span></div>
           <div class="kpi-value" style="font-size:20px">No prediction yet</div>
           <div class="kpi-sub"><a href="prediction.html">Run your first prediction →</a></div>
         </div>`;

    document.getElementById("kpis").innerHTML =
      kpiCard({ label: "Total food prepared", value: fmt.num(summary.total_prepared_kg, 1), unit: "kg", iconName: "utensils", iconClass: "blue",
        sub: `${fmt.num(summary.total_records)} records` }) +
      kpiCard({ label: "Total food consumed", value: fmt.num(summary.total_consumed_kg, 1), unit: "kg", iconName: "users",
        sub: `${fmt.pct(consumedShare)} of prepared · ${fmt.num(summary.total_people_served)} servings` }) +
      kpiCard({ label: "Total food wasted", value: fmt.num(summary.total_wasted_kg, 1), unit: "kg", iconName: "trashBin", iconClass: "orange",
        sub: `${fmt.pct(summary.overall_waste_rate_pct)} of all food prepared` }) +
      kpiCard({ label: "Average waste percentage", value: fmt.num(summary.avg_waste_pct, 1), unit: "%", iconName: "percent",
        sub: `${wasteBadge(summary.avg_waste_pct, false)} per-record average` }) +
      latestHtml;
  }

  function destroyCharts() {
    Object.values(charts).forEach((c) => c.destroy());
  }

  function renderPreparedChart(daily) {
    const labels = daily.map((d) => fmt.shortDate(d.date));
    charts.prepared = new Chart(document.getElementById("chart-prepared"), {
      type: "line",
      data: {
        labels,
        datasets: [
          { label: "Prepared", data: daily.map((d) => d.prepared), borderColor: COLORS.prepared, backgroundColor: COLORS.prepared, pointBackgroundColor: COLORS.prepared },
          { label: "Consumed", data: daily.map((d) => d.consumed), borderColor: COLORS.consumed, backgroundColor: "rgba(22, 101, 52, .07)", pointBackgroundColor: COLORS.consumed, fill: false },
        ],
      },
      options: {
        interaction: { mode: "index", intersect: false },
        scales: {
          y: { beginAtZero: true, title: { display: true, text: "kg" }, ticks: { maxTicksLimit: 6 } },
          x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 14 } },
        },
        plugins: {
          tooltip: {
            callbacks: {
              title: (items) => `${fmt.weekday(daily[items[0].dataIndex].date)}, ${fmt.date(daily[items[0].dataIndex].date)}`,
              label: (ctx) => ` ${ctx.dataset.label}: ${fmt.kg(ctx.parsed.y)}`,
              footer: (items) => `Left over: ${fmt.kg(daily[items[0].dataIndex].wasted)}`,
            },
          },
        },
      },
    });
  }

  function renderWasteChart(daily) {
    charts.waste = new Chart(document.getElementById("chart-waste"), {
      type: "bar",
      data: {
        labels: daily.map((d) => fmt.shortDate(d.date)),
        datasets: [{ label: "Wasted", data: daily.map((d) => d.wasted), backgroundColor: COLORS.waste, hoverBackgroundColor: "#c2410c", maxBarThickness: 22, borderSkipped: "start" }],
      },
      options: {
        scales: {
          y: { beginAtZero: true, title: { display: true, text: "kg wasted" }, ticks: { maxTicksLimit: 6 } },
          x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 14 } },
        },
        plugins: {
          tooltip: {
            callbacks: {
              title: (items) => `${fmt.weekday(daily[items[0].dataIndex].date)}, ${fmt.date(daily[items[0].dataIndex].date)}`,
              label: (ctx) => ` Wasted: ${fmt.kg(ctx.parsed.y)} (${fmt.pct(daily[ctx.dataIndex].waste_pct)} of prepared)`,
            },
          },
        },
      },
    });
  }

  function renderCategoryChart(byCategory) {
    const total = byCategory.reduce((sum, c) => sum + c.wasted, 0);
    charts.category = new Chart(document.getElementById("chart-category"), {
      type: "bar",
      data: {
        labels: byCategory.map((c) => c.category),
        datasets: [{ label: "Wasted", data: byCategory.map((c) => c.wasted), backgroundColor: COLORS.waste, hoverBackgroundColor: "#c2410c", maxBarThickness: 26, borderSkipped: "start" }],
      },
      options: {
        indexAxis: "y",
        scales: {
          x: { beginAtZero: true, title: { display: true, text: "kg wasted" }, ticks: { maxTicksLimit: 5 } },
          y: { grid: { display: false } },
        },
        plugins: {
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const c = byCategory[ctx.dataIndex];
                return [` Wasted: ${fmt.kg(c.wasted)} (${fmt.pct(total ? (c.wasted / total) * 100 : 0)} of all waste)`,
                        ` Average waste: ${fmt.pct(c.avg_waste_pct)} · ${c.records} records`];
              },
            },
          },
        },
      },
    });
  }

  function renderTopFoods(foods) {
    const el = document.getElementById("top-foods");
    if (!foods.length) { el.innerHTML = `<p class="muted">No records yet.</p>`; return; }
    const max = Math.max(...foods.map((f) => f.wasted)) || 1;
    el.innerHTML = `<ul class="recent-list">${foods.map((f) => `
      <li style="display:block">
        <div style="display:flex;justify-content:space-between;gap:8px">
          <span><span class="cell-main">${escapeHtml(f.food_name)}</span> <span class="cell-sub">· ${escapeHtml(f.category)}</span></span>
          <span class="num" style="font-weight:600">${fmt.kg(f.wasted)}</span>
        </div>
        <div class="meter" style="height:6px"><span style="width:${(f.wasted / max) * 100}%;background:${COLORS.waste}"></span></div>
        <div class="cell-sub">${f.records} records · average waste ${fmt.pct(f.avg_waste_pct)}</div>
      </li>`).join("")}</ul>`;
  }

  function renderCategoryTable(rows) {
    const el = document.getElementById("category-table");
    if (!rows.length) { el.innerHTML = `<p class="muted" style="padding:0 22px 22px">No records for this period.</p>`; return; }
    el.innerHTML = `<table class="table">
      <thead><tr><th>Category</th><th class="r">Records</th><th class="r">Prepared</th><th class="r">Consumed</th><th class="r">Wasted</th><th>Average waste</th></tr></thead>
      <tbody>${rows.map((c) => `<tr>
        <td class="cell-main">${escapeHtml(c.category)}</td>
        <td class="r num">${c.records}</td>
        <td class="r num">${fmt.kg(c.prepared)}</td>
        <td class="r num">${fmt.kg(c.consumed)}</td>
        <td class="r num">${fmt.kg(c.wasted)}</td>
        <td>${wasteBadge(c.avg_waste_pct)}</td></tr>`).join("")}</tbody></table>`;
  }

  function renderDemoBanner(counts) {
    const el = document.getElementById("demo-banner");
    if (!counts.demo) { el.innerHTML = ""; return; }
    el.innerHTML = `<div class="alert alert-demo" style="margin-bottom:18px">${icon("flask")}
      <div><strong>Includes demonstration data.</strong> ${counts.demo} of ${counts.total} records are sample data for the first demonstration.</div>
      <div class="alert-actions"><button class="btn btn-secondary btn-sm" id="remove-demo">${icon("trash")}Remove demo data</button></div></div>`;
    document.getElementById("remove-demo").addEventListener("click", async () => {
      const yes = await FW.confirmDialog({ title: "Remove demonstration data?", message: `This deletes the ${counts.demo} sample records. Your own records are kept. You can reload the demo data from the Records page.`, confirmText: "Remove", danger: true });
      if (!yes) return;
      try {
        const res = await api("/api/sample-data", { method: "DELETE" });
        toast(res.message);
        loadDashboard();
      } catch (e) { toast(e.message, "error"); }
    });
  }

  async function loadDashboard() {
    const start = document.getElementById("start-date").value;
    const end = document.getElementById("end-date").value;
    const params = new URLSearchParams();
    if (start) params.set("start_date", start);
    if (end) params.set("end_date", end);

    document.getElementById("kpis").innerHTML = Array(5).fill('<div class="card kpi"><div class="skeleton" style="height:14px;width:60%"></div><div class="skeleton" style="height:30px;width:70%;margin-top:18px"></div><div class="skeleton" style="height:12px;width:50%;margin-top:12px"></div></div>').join("");
    try {
      const { data } = await api(`/api/dashboard?${params}`);
      const s = data.summary;
      destroyCharts();
      renderDemoBanner(data.record_counts);
      renderKpis(s, data.latest_prediction);
      document.getElementById("period-text").textContent = s.total_records
        ? `Showing ${fmt.num(s.total_records)} records from ${fmt.date(s.first_date)} to ${fmt.date(s.last_date)}.`
        : "No records in this period.";
      renderPreparedChart(data.daily);
      renderWasteChart(data.daily);
      renderCategoryChart(data.by_category);
      renderTopFoods(data.top_foods);
      renderCategoryTable(data.by_category);
    } catch (error) {
      document.getElementById("kpis").innerHTML = `<div class="card" style="grid-column:1/-1">${errorState(error, "reloadDashboard")}</div>`;
      toast(error.message, "error");
    }
  }
  window.reloadDashboard = loadDashboard;

  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("to-recs").innerHTML = `${icon("bulb")}View recommendations`;
    const form = document.getElementById("filter-form");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const s = document.getElementById("start-date").value, en = document.getElementById("end-date").value;
      if (s && en && s > en) { toast("The start date must be before the end date.", "error"); return; }
      loadDashboard();
    });
    document.getElementById("reset-filter").addEventListener("click", () => { form.reset(); loadDashboard(); });
    loadDashboard();
  });
})();
