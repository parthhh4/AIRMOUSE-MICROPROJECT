// Analytics page: renders only what the backend counted for this session.
import { api } from "./api.js";
import { GESTURES } from "./gestures-data.js";

const $ = id => document.getElementById(id);
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
let chart = null, timer = 0;

export function enterAnalytics(sid) {
  clearInterval(timer);
  const load = async () => {
    try { render(await api.analytics(sid)); }
    catch { $("statCards").innerHTML = `<div class="glass pad" style="grid-column:1/-1"><h3>Backend not reachable</h3><p>Start the Flask server with <code>python run.py</code> and reload.</p></div>`; }
  };
  load();
  timer = setInterval(load, 1500);
}
export const leaveAnalytics = () => clearInterval(timer);

function render(d) {
  const cards = [
    ["Total gestures", d.total_gestures, d.camera_active ? "Camera is on" : "Camera is off"],
    ["Session duration", mmss(d.duration_s), "Time with the camera on"],
    ["Most used gesture", d.most_frequent ? d.most_frequent.label : "—", d.most_frequent ? `${d.most_frequent.count} times` : "Nothing detected yet"],
    ["Frames analysed", d.frames_processed, d.avg_confidence == null ? "No hand seen yet" : `Average confidence ${(d.avg_confidence * 100).toFixed(0)}%`],
  ];
  $("statCards").innerHTML = cards.map(([k, v, sub]) => `<div class="glass pad stat"><span>${k}</span><b>${v}</b><span>${sub}</span></div>`).join("");

  const max = Math.max(1, ...Object.values(d.by_gesture));
  const actions = Object.entries(d.actions).filter(([k]) => k !== "suppressed").map(([k, v]) => `${k} ${v}`).join(" · ");
  $("usageBars").innerHTML = GESTURES.map(g => {
    const n = d.by_gesture[g.id];
    return `<div class="u-row"><div><span>${g.name}</span><b>${n}</b></div><div class="bar"><i style="width:${(n / max) * 100}%;background:${g.color}"></i></div></div>`;
  }).join("") + `<p class="fine">Actions triggered: ${actions || "none yet"}${d.actions.suppressed ? ` · repeats blocked by cooldown ${d.actions.suppressed}` : ""}</p>`;

  $("chartEmpty").hidden = d.total_gestures > 0;
  if (!window.Chart) { $("chartEmpty").hidden = false; $("chartEmpty").textContent = "Chart.js could not load (it needs an internet connection)."; return; }
  const datasets = GESTURES.map(g => ({ label: g.name, data: d.timeline.series[g.id], backgroundColor: g.color, borderRadius: 4 }));
  if (!chart) {
    Chart.defaults.color = "#8b97b8"; Chart.defaults.font.family = "Manrope, system-ui, sans-serif";
    chart = new Chart($("activityChart"), {
      type: "bar", data: { labels: d.timeline.labels, datasets },
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 250 },
        scales: { x: { stacked: true, grid: { display: false }, title: { display: true, text: "Camera time (m:ss)" } },
                  y: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, grid: { color: "rgba(255,255,255,.07)" }, title: { display: true, text: "Gestures" } } },
        plugins: { legend: { labels: { boxWidth: 12, usePointStyle: true } } } },
    });
  } else {
    chart.data.labels = d.timeline.labels; chart.data.datasets.forEach((ds, i) => { ds.data = datasets[i].data; }); chart.update();
  }
}
