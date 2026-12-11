// Webcam capture + MediaPipe hand landmarks, all in the browser. Landmarks go to Flask for classification.
import { CONFIG } from "./config.js";

export const CONNECTIONS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];

export class CameraError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

let landmarker = null, stream = null, raf = 0, running = false;

export async function openCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia)
    throw new CameraError("insecure", "This browser cannot access the camera here. Open the app at http://127.0.0.1:5000 or http://localhost:5000.");
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 960 }, height: { ideal: 540 }, facingMode: "user" }, audio: false });
  } catch (e) {
    const messages = {
      NotAllowedError: "Camera permission was denied. Click the camera icon in the address bar, allow access, then press Start camera again.",
      PermissionDeniedError: "Camera permission was denied. Click the camera icon in the address bar, allow access, then press Start camera again.",
      NotFoundError: "No camera was found. Connect a webcam and try again.",
      NotReadableError: "The camera is busy. Close other apps using it (Zoom, Teams, another tab) and try again.",
      OverconstrainedError: "The camera does not support the requested video mode.",
    };
    throw new CameraError(e.name, messages[e.name] || `Could not start the camera (${e.name}).`);
  }
  video.srcObject = stream;
  await video.play();
}

export async function loadModel() {
  if (landmarker) return;
  try {
    const vision = await import(`${CONFIG.TASKS_VISION}/vision_bundle.mjs`);
    const files = await vision.FilesetResolver.forVisionTasks(`${CONFIG.TASKS_VISION}/wasm`);
    const make = delegate => vision.HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: CONFIG.MODEL, delegate }, runningMode: "VIDEO", numHands: 1,
      minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { landmarker = await make("GPU"); } catch { landmarker = await make("CPU"); }
  } catch (e) {
    throw new CameraError("model", `Could not load the hand-tracking model (${e.message}). It is downloaded from a CDN, so check your internet connection.`);
  }
}

export const modelLoaded = () => !!landmarker;

export function startLoop(video, onFrame) {
  running = true;
  let lastTime = -1;
  const tick = () => {
    if (!running) return;
    if (video.readyState >= 2 && video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      const out = landmarker.detectForVideo(video, performance.now());
      const hand = out.landmarks?.[0];
      const score = out.handedness?.[0]?.[0]?.score ?? 0;
      onFrame(hand ? hand.map(p => [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]) : null, score);
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

export function stopTracking(video) {
  running = false;
  cancelAnimationFrame(raf);
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  video.srcObject = null;
}
