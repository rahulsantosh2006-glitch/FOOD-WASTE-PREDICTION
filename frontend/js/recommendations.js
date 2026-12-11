/* ==========================================================================
   recommendations.js - shows GET /api/recommendations
   ========================================================================== */

(function () {
  "use strict";
  const { api, fmt, icon, escapeHtml, wasteBadge, errorState } = FW;

  const SEVERITY = {
    high: { label: "High priority", icon: "alert", badge: "badge-bad", group: "action" },
    medium: { label: "Medium priority", icon: "alertCircle", badge: "badge-warn", group: "monitor" },
    low: { label: "Suggestion", icon: "info", badge: "badge-info", group: "monitor" },
    info: { label: "Information", icon: "info", badge: "badge-info", group: "monitor" },
    positive: { label: "Working well", icon: "checkCircle", badge: "badge-good", group: "positive" },
  };
  // "increase" and "reduce" suggestions are concrete actions even at medium priority
  const ACTION_TYPES = ["reduce", "increase", "prediction", "attendance", "weekend"];
  let allRecs = [];
  let activeFilter = "all";

  function groupOf(rec) {
    if (rec.severity === "positive") return "positive";
    if (rec.severity === "high" || ACTION_TYPES.includes(rec.type)) return "action";
    return "monitor";
  }

  function renderList() {
    const list = document.getElementById("rec-list");
    const recs = activeFilter === "all" ? allRecs : allRecs.filter((r) => groupOf(r) === activeFilter);
    if (!recs.length) {
      list.innerHTML = `<div class="card">${FW.stateHtml("empty", "Nothing in this group", "No recommendations match this filter.")}</div>`;
      return;
    }
    list.innerHTML = recs.map((r) => {
      const s = SEVERITY[r.severity];
      return `<article class="card rec ${r.severity}">
        <div class="rec-icon">${icon(s.icon)}</div>
        <div>
          <div class="rec-meta"><span class="badge ${s.badge}">${s.label}</span>${r.category ? `<span class="badge">${escapeHtml(r.category)}</span>` : ""}</div>
          <h3>${escapeHtml(r.title)}</h3>
          <p>${escapeHtml(r.message)}</p>
          <div class="evidence">${r.evidence.map((e) => `<span>${escapeHtml(e)}</span>`).join("")}</div>
        </div>
        <div>${r.action ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(r.action.href)}">${escapeHtml(r.action.label)}${icon("arrowRight")}</a>` : ""}</div>
      </article>`;
    }).join("");
  }

  function renderChips() {
    const count = (fn) => allRecs.filter(fn).length;
    const chip = (cls, ic, value, label) => `<div class="card chip-card"><span class="chip-icon ${cls}">${icon(ic)}</span><div><div class="v">${value}</div><div class="l">${label}</div></div></div>`;
    document.getElementById("chips").innerHTML =
      chip("bad", "alert", count((r) => r.severity === "high"), "High priority") +
      chip("warn", "alertCircle", count((r) => r.severity === "medium"), "Medium priority") +
      chip("info", "info", count((r) => r.severity === "low" || r.severity === "info"), "Suggestions & info") +
      chip("good", "checkCircle", count((r) => r.severity === "positive"), "Working well");
  }

  function trendHtml(t, change) {
    const ic = t === "rising" ? "trendUp" : t === "falling" ? "trendDown" : "minus";
    const label = t === "stable" ? "Stable" : `${t === "rising" ? "Rising" : "Falling"} (${change > 0 ? "+" : ""}${fmt.num(change, 1)} pts)`;
    return `<span class="trend ${t}">${icon(ic)}${label}</span>`;
  }

  function renderHealth(rows) {
    const el = document.getElementById("health");
    if (!rows.length) { el.innerHTML = `<p class="muted" style="padding:0 22px 22px">No records yet.</p>`; return; }
    el.innerHTML = `<table class="table"><thead><tr>
        <th>Category</th><th class="r">Records</th><th>Average waste</th><th class="r">Avg leftover</th>
        <th class="r">Records &gt;15% waste</th><th class="r">Nearly sold out</th><th class="r">Attendance</th><th>Waste trend</th></tr></thead>
      <tbody>${rows.map((c) => `<tr>
        <td><div class="cell-main">${escapeHtml(c.category)}</div><div class="cell-sub">${escapeHtml(c.foods.join(", "))}</div></td>
        <td class="r num">${c.records}</td>
        <td>${wasteBadge(c.avg_waste_pct)}</td>
        <td class="r num">${fmt.kg(c.avg_leftover_kg)}</td>
        <td class="r num">${fmt.pct(c.high_waste_share_pct, 0)}</td>
        <td class="r num">${fmt.pct(c.sell_out_share_pct, 0)}</td>
        <td class="r num">${c.attendance_pct === null ? "–" : fmt.pct(c.attendance_pct)}</td>
        <td>${trendHtml(c.trend, c.trend_change_pct)}</td></tr>`).join("")}</tbody></table>`;
  }

  async function load() {
    const list = document.getElementById("rec-list");
    list.innerHTML = Array(3).fill('<div class="card card-pad"><div class="skeleton" style="height:16px;width:30%"></div><div class="skeleton" style="height:14px;width:80%;margin-top:14px"></div><div class="skeleton" style="height:14px;width:60%;margin-top:8px"></div></div>').join("");
    try {
      const { data } = await api("/api/recommendations");
      allRecs = data.recommendations;
      document.getElementById("disclaimer").innerHTML = `<div class="alert alert-info">${icon("info")}<div><strong>Suggestions, not guarantees.</strong> ${escapeHtml(data.disclaimer)}</div></div>`;
      renderChips();
      renderList();
      renderHealth(data.category_summary);
    } catch (error) {
      list.innerHTML = `<div class="card">${errorState(error, "reloadRecommendations")}</div>`;
    }
  }
  window.reloadRecommendations = load;

  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("tabs").addEventListener("click", (e) => {
      const tab = e.target.closest(".tab");
      if (!tab) return;
      document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
      activeFilter = tab.dataset.filter;
      renderList();
    });
    load();
  });
})();
