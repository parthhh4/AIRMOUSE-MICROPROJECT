import { CONFIG } from "./config.js";

const JSON_HEADERS = { "Content-Type": "application/json" };

async function call(path, options) {
  const res = await fetch(CONFIG.API + path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.error || res.statusText);
  return data;
}
const post = (path, body) => call(path, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });

export const api = {
  health: () => call("/health"),
  start: sid => post("/session/start", { session_id: sid }),
  stop: sid => post("/session/stop", { session_id: sid }),
  frame: payload => post("/gesture", payload),
  analytics: sid => call("/analytics?session_id=" + encodeURIComponent(sid)),
  resetAnalytics: sid => post("/analytics/reset", { session_id: sid }),
};

// One session id per browser tab, so a page refresh keeps the analytics.
export function sessionId() {
  let id = sessionStorage.getItem("aircontrol.sid");
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : (Math.random().toString(36).slice(2) + Date.now().toString(36)).padEnd(12, "0");
    sessionStorage.setItem("aircontrol.sid", id);
  }
  return id;
}
