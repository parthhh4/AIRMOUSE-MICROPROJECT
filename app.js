import { api, sessionId } from "./api.js";
import { openCamera, loadModel, modelLoaded, startLoop, stopTracking, CameraError, CONNECTIONS } from "./tracker.js";
import { AirCursor, toast, celebrate } from "./cursor.js";
import { GESTURES } from "./gestures-data.js";
import { HandView, POSES, lerpPose } from "./handmodel.js";
import { enterAnalytics, leaveAnalytics } from "./analytics-view.js";

const $ = id => document.getElementById(id);
const sid = sessionId();
const video = $("video"), overlay = $("overlay"), octx = overlay.getContext("2d");
const S = { running: false, starting: false, manualPause: false, inflight: false, lastSend: 0, last: null,
            lat: 0, frames: 0, fpsT: performance.now(), confirms: 0, trail: [] };
const STATUS = { searching: "Looking for a hand", unrecognised: "Pose not recognised", tracking: "Tracking cursor",
  click: "Click registered", paused: "Paused by open palm", scrolling: "Scrolling", confirm: "Confirmed", reset: "Reset" };

/* ------------------------------------------------------------ router */
const ROUTES = { "/": "home", "/dashboard": "dashboard", "/gestures": "gestures", "/analytics": "analytics" };
let current = "home";
function route() {
  const path = location.hash.replace(/^#/, "") || "/";
  current = ROUTES[path] || "home";
  document.querySelectorAll(".view").forEach(v => { v.hidden = v.id !== "view-" + current; });
  document.querySelectorAll("[data-route]").forEach(a => a.classList.toggle("active", a.dataset.route === (path in ROUTES ? path : "/")));
  window.scrollTo(0, 0);
  current === "analytics" ? enterAnalytics(sid) : leaveAnalytics();
  updateHud();
}
addEventListener("hashchange", route);

/* ------------------------------------------------------------ hero + library illustrations */
const heroView = new HandView($("heroHand"));
const order = GESTURES.map(g => g.id), nameOf = Object.fromEntries(GESTURES.map(g => [g.id, g.name]));
const ease = k => k * k * (3 - 2 * k), HOLD = 1500, MORPH = 650, t0 = performance.now();
let heroShown = "";
function heroTick(now) {
  if (!$("view-home").hidden) {
    const cycle = HOLD + MORPH, e = now - t0, i = Math.floor(e / cycle) % order.length, local = e % cycle;
    const k = local < HOLD ? 0 : ease((local - HOLD) / MORPH);
    heroView.setPose(lerpPose(POSES[order[i]], POSES[order[(i + 1) % order.length]], k));
    const label = nameOf[order[k < 0.5 ? i : (i + 1) % order.length]];
    if (label !== heroShown) { $("heroLabel").textContent = label; heroShown = label; }
  }
  requestAnimationFrame(heroTick);
}
requestAnimationFrame(heroTick);

$("gestureGrid").innerHTML = GESTURES.map(g => `
  <article class="glass pad g-card"><div class="g-art"><svg data-g="${g.id}"></svg></div>
    <h3>${g.name}</h3><span class="act">${g.action}</span>
    <dl><dt>How to do it</dt><dd>${g.how}</dd><dt>How it is detected</dt><dd>${g.rule}</dd></dl></article>`).join("");
GESTURES.forEach(g => new HandView(document.querySelector(`svg[data-g="${g.id}"]`), { color: g.color }).setPose(POSES[g.id]));

/* ------------------------------------------------------------ dashboard helpers */
function setApi(ok) {
  const el = $("sApi"); el.textContent = ok ? "Online" : "Offline"; el.className = ok ? "ok" : "bad";
  if (!ok && S.running) banner("Flask backend is not responding. Is python run.py still running?", "warn");
}
function banner(text, kind = "info") {
  const b = $("camBanner"); b.hidden = !text; if (text) { b.textContent = text; b.className = "cam-banner " + kind; }
}
function setStat(id, text, cls = "") { const el = $(id); el.textContent = text; el.className = cls; }
function logLine(text) {
  const list = $("log"); list.querySelector(".muted")?.remove();
  const li = document.createElement("li");
  li.innerHTML = `<time>${new Date().toLocaleTimeString([], { hour12: false })}</time><span></span>`;
  li.lastChild.textContent = text; list.prepend(li);
  while (list.children.length > 40) list.lastChild.remove();
}
function updateHud() {
  const show = S.running && current !== "dashboard";
  $("hud").hidden = !show;
  if (show) $("hudText").textContent = S.manualPause ? "Controls paused" : (S.last ? `${S.last.label} · ${STATUS[S.last.state]}` : "Starting…");
}

function updateDash(r) {
  $("gName").textContent = r.label;
  $("gConf").style.width = (r.gesture === "NO_HAND" ? 0 : r.confidence * 100) + "%";
  $("gStatus").textContent = S.manualPause ? "Controls paused manually" : STATUS[r.state];
  $("gPinch").textContent = r.pinch_ratio == null ? "—" : r.pinch_ratio.toFixed(2);
  $("gFingers").textContent = r.fingers ? (["Index", "Middle", "Ring", "Pinky"].filter((_, i) => r.fingers[i]).join(", ") || "None") : "—";
  $("camChip").hidden = false;
  $("chipText").textContent = r.gesture === "NO_HAND" ? "No hand" : `${r.label} · ${(r.confidence * 100).toFixed(0)}%`;
  if (S.manualPause) banner("Controls paused. Gestures are recognised but do nothing.", "warn");
  else if (r.gesture === "NO_HAND") banner("No hand detected. Raise your hand in front of the camera.");
  else if (r.gesture === "OPEN_PALM") banner("Paused. Point with one finger to resume.", "warn");
  else banner("");
  updateHud();
}

const map = $("miniMap"), mctx = map.getContext("2d");
function drawMap(r) {
  const w = map.width, h = map.height;
  mctx.clearRect(0, 0, w, h);
  mctx.strokeStyle = "rgba(255,255,255,.07)"; mctx.lineWidth = 1;
  for (let i = 1; i < 8; i++) { mctx.beginPath(); mctx.moveTo(w * i / 8, 0); mctx.lineTo(w * i / 8, h); mctx.stroke(); }
  for (let i = 1; i < 5; i++) { mctx.beginPath(); mctx.moveTo(0, h * i / 5); mctx.lineTo(w, h * i / 5); mctx.stroke(); }
  if (r?.cursor && r.state === "tracking") { S.trail.push(r.cursor); if (S.trail.length > 45) S.trail.shift(); }
  S.trail.forEach((p, i) => {
    mctx.fillStyle = `rgba(34,211,238,${(i + 1) / S.trail.length * 0.6})`;
    mctx.beginPath(); mctx.arc(p.x * w, p.y * h, 2 + i / 15, 0, 7); mctx.fill();
  });
  if (r?.cursor) {
    mctx.fillStyle = r.state === "paused" ? "#fbbf24" : r.state === "click" ? "#34d399" : "#a78bfa";
    mctx.shadowColor = mctx.fillStyle; mctx.shadowBlur = 14;
    mctx.beginPath(); mctx.arc(r.cursor.x * w, r.cursor.y * h, 7, 0, 7); mctx.fill(); mctx.shadowBlur = 0;
  }
}
drawMap();

function drawOverlay(lm) {
  if ($("view-dashboard").hidden) return;
  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (!lm) return;
  const W = overlay.width, H = overlay.height, g = octx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#22d3ee"); g.addColorStop(1, "#a78bfa");
  octx.lineWidth = Math.max(2, W / 320); octx.strokeStyle = g; octx.lineCap = "round";
  for (const [a, b] of CONNECTIONS) { octx.beginPath(); octx.moveTo(lm[a][0] * W, lm[a][1] * H); octx.lineTo(lm[b][0] * W, lm[b][1] * H); octx.stroke(); }
  lm.forEach((p, i) => {
    const tip = [4, 8, 12, 16, 20].includes(i);
    octx.fillStyle = i === 8 ? "#fff" : tip ? "#a78bfa" : "#22d3ee";
    octx.shadowColor = octx.fillStyle; octx.shadowBlur = i === 8 ? 16 : 6;
    octx.beginPath(); octx.arc(p[0] * W, p[1] * H, i === 8 ? W / 90 : W / 150, 0, 7); octx.fill();
  });
  octx.shadowBlur = 0;
}

/* ------------------------------------------------------------ gesture results -> page actions */
function handleResult(r) {
  S.last = r; updateDash(r); drawMap(r);
  for (const e of r.events) {
    if (e.type === "pause") logLine("Open palm: paused");
    else if (e.type === "resume") logLine("Resumed");
    else if (e.type === "suppressed") logLine(`Repeated ${e.action} ignored (cooldown)`);
  }
  if (S.manualPause) { AirCursor.setState("paused", r.hand); return; }
  if (r.cursor) AirCursor.place(r.cursor.x, r.cursor.y);
  AirCursor.setState(r.state, r.hand);
  if (r.scroll) AirCursor.scrollBy(r.scroll);
  for (const e of r.events) {
    if (e.type === "click") {
      const el = AirCursor.click(e.x, e.y);
      logLine(el ? `Air click on "${(el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 28)}"` : "Air click (nothing under the cursor)");
    } else if (e.type === "confirm") {
      celebrate(); toast("Confirmed", "ok"); S.confirms++;
      $("pConfirm").textContent = `Confirmed ${S.confirms} time${S.confirms > 1 ? "s" : ""}`;
      $("pConfirm").classList.add("hit"); setTimeout(() => $("pConfirm").classList.remove("hit"), 1200);
      logLine("Thumbs up: confirmed");
    } else if (e.type === "reset") {
      AirCursor.place(0.5, 0.5); location.hash = "#/dashboard"; window.scrollTo(0, 0);
      toast("Reset to dashboard"); logLine("Closed fist: reset");
    }
  }
}

function onFrame(lm, score) {
  drawOverlay(lm);
  const now = performance.now();
  S.frames++;
  if (now - S.fpsT >= 1000) {
    setStat("sFps", `${(S.frames * 1000 / (now - S.fpsT)).toFixed(0)} fps`);
    setStat("sLat", `${S.lat.toFixed(0)} ms`);
    S.frames = 0; S.fpsT = now;
  }
  if (S.inflight) return;                                   // never queue frames: always act on the newest
  if (!lm && !S.last?.hand && now - S.lastSend < 100) return;
  S.inflight = true; S.lastSend = now;
  api.frame({ session_id: sid, hand: !!lm, landmarks: lm, aspect: video.videoWidth / video.videoHeight, score })
    .then(r => { S.lat = S.lat * 0.8 + (performance.now() - now) * 0.2; setApi(true); if (S.running) handleResult(r); })
    .catch(() => setApi(false))
    .finally(() => { S.inflight = false; });
}

/* ------------------------------------------------------------ camera lifecycle */
function setCamUi(state) {                                   // "off" | "starting" | "on"
  const on = state === "on", off = state === "off";
  $("camIdle").hidden = !off;
  $("btnStart").disabled = !off; $("btnStop").disabled = off; $("btnPause").disabled = !on;
  $("navCam").textContent = off ? "Start camera" : "Stop camera";
  setStat("sCam", { off: "Off", starting: "Starting…", on: "On" }[state], on ? "ok" : "");
  setStat("sModel", modelLoaded() ? "Ready" : state === "starting" ? "Loading…" : "Not loaded", modelLoaded() ? "ok" : "");
  if (off) { $("camChip").hidden = true; banner(""); }
  updateHud();
}

async function startCamera() {
  if (S.running || S.starting) return;
  S.starting = true; $("camError").hidden = true; setCamUi("starting"); banner("Waiting for camera permission…");
  try {
    await api.health();
    await openCamera(video);
    banner("Loading hand-tracking model…"); setCamUi("starting");
    await loadModel();
    await api.start(sid);
    overlay.width = video.videoWidth; overlay.height = video.videoHeight;
    S.running = true; S.last = null; S.trail = [];
    AirCursor.show(); setCamUi("on"); banner("No hand detected. Raise your hand in front of the camera.");
    logLine("Camera started");
    startLoop(video, onFrame);
  } catch (e) {
    stopTracking(video);
    const msg = e instanceof CameraError ? e.message : e.message === "Failed to fetch" || e.name === "TypeError"
      ? "Cannot reach the Flask backend. Start it with python run.py." : e.message;
    $("camError").textContent = msg; $("camError").hidden = false;
    if (current !== "dashboard") location.hash = "#/dashboard";
    setCamUi("off");
  } finally { S.starting = false; }
}

function stopCamera() {
  stopTracking(video);
  if (S.running) { S.running = false; logLine("Camera stopped"); }
  api.stop(sid).catch(() => {});
  AirCursor.hide(); octx.clearRect(0, 0, overlay.width, overlay.height);
  S.last = null; S.trail = []; S.manualPause = false; $("btnPause").textContent = "Pause controls";
  $("gName").textContent = "No hand"; $("gConf").style.width = "0%"; $("gStatus").textContent = "Camera off";
  $("gPinch").textContent = "—"; $("gFingers").textContent = "—"; setStat("sFps", "—"); setStat("sLat", "—");
  drawMap(); setCamUi("off");
}

function togglePause() {
  if (!S.running) return;
  S.manualPause = !S.manualPause;
  $("btnPause").textContent = S.manualPause ? "Resume controls" : "Pause controls";
  if (S.manualPause) AirCursor.setState("paused", true); else banner("");
  logLine(S.manualPause ? "Controls paused" : "Controls resumed"); updateHud();
}
const toggleCamera = () => (S.running || S.starting ? stopCamera() : startCamera());

/* ------------------------------------------------------------ wiring */
["btnStart", "idleStart"].forEach(id => $(id).addEventListener("click", startCamera));
$("btnStop").addEventListener("click", stopCamera);
$("btnPause").addEventListener("click", togglePause);
$("navCam").addEventListener("click", toggleCamera);
$("startExperience").addEventListener("click", () => { location.hash = "#/dashboard"; startCamera(); });
$("resetStats").addEventListener("click", () => api.resetAnalytics(sid).then(() => enterAnalytics(sid)).catch(() => toast("Could not reset: backend offline")));

let clicks = 0;
$("pCount").addEventListener("click", () => { $("pCount").textContent = `Clicks: ${++clicks}`; });
$("pToggle").addEventListener("click", () => {
  const on = document.body.classList.toggle("lights");
  $("pToggle").setAttribute("aria-pressed", on); $("pToggle").textContent = `Lights: ${on ? "on" : "off"}`;
});

addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input, textarea, select")) return;
  const k = e.key.toLowerCase();
  if (k === "c") toggleCamera(); else if (k === "p") togglePause(); else if (e.key === "Escape" && S.running) stopCamera();
});
addEventListener("pagehide", () => { navigator.sendBeacon?.("/api/session/stop", new Blob([JSON.stringify({ session_id: sid })], { type: "application/json" })); });

setInterval(() => api.health().then(() => setApi(true)).catch(() => setApi(false)), 5000);
api.health().then(() => setApi(true)).catch(() => setApi(false));
setCamUi("off"); route();
