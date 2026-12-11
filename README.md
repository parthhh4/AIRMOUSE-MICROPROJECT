# AirControl: AI-powered touchless computer interaction

## Abstract
AirControl is a real-time, webcam-based hand-gesture interface for the web. A pretrained MediaPipe hand landmark model extracts 21 key points from each video frame. A Python/NumPy engine measures finger extension, pinch distance and thumb direction, classifies six gestures, and stabilises them with majority voting, hold times and cooldowns. The recognised gestures drive an on-page cursor that can move, click, scroll, pause, confirm and reset a futuristic dashboard, with no mouse or keyboard. Session analytics are counted from real detections. No model is trained from scratch; the contribution is the landmark-geometry classifier, the temporal-stability logic and the full-stack integration.

## Architecture
```
 Browser                                                     Flask (Python)
 ┌──────────────────────────────────────────┐   21 landmarks   ┌────────────────────────────────────┐
 │ getUserMedia (webcam, permission prompt) │  (~600 bytes,    │ POST /api/gesture                  │
 │      │                                   │   JSON, 1 in     │   gesture_engine.py (NumPy)        │
 │ MediaPipe HandLandmarker (WASM)          │ ───────────────► │   features → classify → vote →     │
 │      │ 21 landmarks per frame            │    flight)       │   cursor smoothing → cooldowns     │
 │      ▼                                   │ ◄─────────────── │ analytics.py  (per-session counts) │
 │ cursor.js / app.js: move, click, scroll, │  gesture, cursor,│ GET /api/analytics, /api/health    │
 │ animations, dashboard, Chart.js          │  scroll, events  └────────────────────────────────────┘
 └──────────────────────────────────────────┘
```
The camera is processed once, in the browser. Video never leaves the page. Only landmarks are sent to Flask, and the frontend never has more than one request in flight, so it always acts on the newest frame.

## AI/ML workflow
1. **Capture** frames with `getUserMedia`.
2. **Detect** the hand and extract 21 landmarks with MediaPipe's pretrained hand landmarker.
3. **Normalise.** Undo the aspect-ratio skew and divide every distance by hand size (wrist to middle knuckle), so results do not depend on camera distance.
4. **Features.** Per-finger extension is `|tip−wrist| / |pip−wrist|`. Pinch is `|thumb tip − index tip|`. Thumb-up is the angle of the thumb to vertical.
5. **Classify** by rules, with a confidence score. Pinch has hysteresis (0.30 to enter, 0.45 to leave).
6. **Temporal consistency.** The gesture changes only when 4 of the last 6 frames agree. Weak detections (low score or low confidence) become "unrecognised".
7. **Map to actions.** Cursor: mirrored fingertip position, mapped from the central region of the image, with speed-adaptive smoothing, frozen while pinching. Click: fires on pinch start, 0.7 s cooldown. Thumbs up and fist: fire once after a hold time, then a 1.5 s cooldown.
8. **Feedback.** Gesture label, confidence, banners, cursor states, ripples and the event log update in real time.

## Gestures
| Gesture | Action | Rule |
|---|---|---|
| Air Mouse | Move cursor | Only the index finger extended |
| Air Click | Click | Thumb–index tip distance < 0.30 hand sizes |
| Open Palm | Pause | All four fingers extended |
| Two-Finger Scroll | Scroll (hand up = up) | Index and middle extended, others curled |
| Thumbs Up | Confirmation animation | Fingers curled, thumb pointing up, 0.35 s hold |
| Closed Fist | Reset to dashboard | All fingers curled, 0.6 s hold |

## Installation
Requirements: Python 3.10+, a webcam, a modern browser (Chrome or Edge recommended), and an internet connection on first load (see Limitations).
```bash
cd aircontrol
# optional: a venv keeps things tidy but uses extra space; you can skip it
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python run.py
```
Open **http://127.0.0.1:5000** (the camera only works on `localhost` / `127.0.0.1` or HTTPS), click **Start experience**, and allow camera access.

Optional tests: `pip install pytest` then `python -m pytest -q tests`

## API
| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Status, version, uptime, active sessions |
| `POST /api/session/start` · `/stop` | Begin or end a camera session (`session_id`) |
| `POST /api/gesture` | Send one frame's landmarks, get gesture, cursor, scroll and events |
| `GET /api/analytics?session_id=` | Totals, per-gesture counts, duration, timeline |
| `POST /api/analytics/reset` | Clear session statistics |

Errors return JSON `{ "ok": false, "error": "…" }` with a 4xx/5xx status.

## Project structure
`backend/` Flask app, gesture engine, analytics, thresholds · `frontend/templates/index.html` the single-page site · `frontend/static/` CSS and JS modules · `tests/` classifier and API tests.

## Technologies and their purpose
| Technology | Purpose |
|---|---|
| MediaPipe Hand Landmarker | Pretrained hand detection and 21-point landmarks (in-browser, WASM) |
| Python · Flask | Gesture API, session state, analytics, serving the site |
| NumPy | Landmark geometry and feature computation |
| HTML · CSS · JavaScript (ES modules) | Dashboard, air cursor, illustrations, animations |
| Chart.js | Recognition activity chart |
| pytest | Tests on fixture landmarks |

OpenCV is not used. Capture happens in the browser, so no Python-side image processing is needed, and this avoids a second camera pipeline.

## Safety and fallback
The cursor lives only inside this web page. AirControl never moves the system mouse or controls other applications. The whole site works with a normal mouse and keyboard, and the dashboard has **C** (camera), **P** (pause) and **Esc** (stop) shortcuts.

## Limitations
- MediaPipe's WASM, the model file, Chart.js and fonts load from CDNs, so first use needs internet. For offline use, download them into `frontend/static/vendor/` and change the URLs in `static/js/config.js`.
- Thresholds come from hand geometry, not a large dataset. Lighting, camera angle and hand size vary, so expect to adjust `backend/config.py`. Accuracy is best with one hand, the palm facing the camera, and good front lighting.
- Only one hand is tracked. Analytics live in server memory and reset when the server restarts.
- Pinch versus fist is the hardest pair to separate; the guards for it are in `config.py`.

## Future enhancements
Train a small classifier (MLP or LSTM) on recorded landmarks for personalised gestures; a per-user calibration step; dynamic gestures such as swipes and circles; two-hand gestures (zoom); a browser extension to control other pages; persistent analytics in SQLite; WebSocket transport; an offline bundle; accessibility profiles (dwell click, larger targets).
