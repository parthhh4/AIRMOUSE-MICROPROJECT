// Stylised 21-landmark hand skeleton used for every illustration in the site.
// computePoints() is pure (no DOM) so the same geometry also feeds the Python tests.

export const CONNECTIONS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];

// Bend 0 = finger straight, 1 = fully curled. ta = thumb angle (deg from vertical), s = finger spread.
export const POSES = {
  POINT:      { ta: -48, t: 1,    b: [0, 1, 1, 1],       s: 1.0 },
  PINCH:      { ta: -34, t: 0.3,  b: [0.62, 0.1, 0.1, 0.1], s: 1.2 },
  OPEN_PALM:  { ta: -62, t: 0,    b: [0, 0, 0, 0],       s: 2.0 },
  TWO_FINGER: { ta: -48, t: 1,    b: [0, 0, 1, 1],       s: 1.7 },
  THUMBS_UP:  { ta: -8,  t: 0,    b: [1, 1, 1, 1],       s: 1.0 },
  FIST:       { ta: -48, t: 1,    b: [1, 1, 1, 1],       s: 1.0 },
};

const FINGERS = [
  { m: [-26, -96], a: -7, L: [42, 26, 22] },   // index
  { m: [-4, -102], a: 0,  L: [46, 29, 23] },   // middle
  { m: [18, -96],  a: 6,  L: [42, 27, 22] },   // ring
  { m: [38, -84],  a: 13, L: [32, 20, 19] },   // pinky
];
const CURL = [75, 90, 60];                      // flexion per joint at bend = 1
const THUMB = { start: [-22, -18], L: [32, 30, 26], curl: [40, 70, 60] };
const rad = d => d * Math.PI / 180;

export function computePoints(pose) {
  const pts = [[0, 0], THUMB.start];
  // thumb: swings across the palm (in-plane rotation)
  let [x, y] = THUMB.start, a = pose.ta;
  for (let i = 0; i < 3; i++) {
    a += pose.t * THUMB.curl[i];
    x += THUMB.L[i] * Math.sin(rad(a)); y -= THUMB.L[i] * Math.cos(rad(a));
    pts.push([x, y]);
  }
  // fingers: flex toward the viewer, so segments foreshorten and fold back over the palm
  FINGERS.forEach((f, i) => {
    const base = rad(f.a * pose.s), bend = pose.b[i];
    let [px, py] = f.m, flex = 0;
    pts.push([px, py]);
    for (let k = 0; k < 3; k++) {
      flex += rad(bend * CURL[k]);
      const len = f.L[k] * Math.cos(flex);
      px += Math.sin(base) * len; py -= Math.cos(base) * len;
      pts.push([px, py]);
    }
  });
  return pts;
}

export function lerpPose(a, b, k) {
  const m = (u, v) => u + (v - u) * k;
  return { ta: m(a.ta, b.ta), t: m(a.t, b.t), s: m(a.s, b.s), b: a.b.map((v, i) => m(v, b.b[i])) };
}

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };

// Draws the skeleton into an <svg>; call setPose() to update it.
export class HandView {
  constructor(svg, { color = "#22d3ee" } = {}) {
    svg.setAttribute("viewBox", "-108 -215 180 240");
    svg.setAttribute("role", "img");
    this.palm = el("polygon", { fill: color, "fill-opacity": ".09", stroke: color, "stroke-opacity": ".25", "stroke-width": "1.2", "stroke-linejoin": "round" });
    this.lines = CONNECTIONS.map(() => el("line", { stroke: color, "stroke-width": "3", "stroke-linecap": "round", "stroke-opacity": ".85" }));
    this.dots = Array.from({ length: 21 }, (_, i) => el("circle", {
      r: [4, 8, 12, 16, 20].includes(i) ? 4.6 : 3.2, fill: [4, 8, 12, 16, 20].includes(i) ? "#fff" : color,
      stroke: color, "stroke-width": "1.5" }));
    svg.style.filter = `drop-shadow(0 0 6px ${color}88)`;
    [this.palm, ...this.lines, ...this.dots].forEach(n => svg.appendChild(n));
  }
  setPose(pose) {
    const p = computePoints(pose);
    this.palm.setAttribute("points", [0, 1, 5, 9, 13, 17].map(i => p[i].join(",")).concat(["34,-24", "12,6"]).join(" "));
    CONNECTIONS.forEach(([a, b], i) => {
      const l = this.lines[i];
      l.setAttribute("x1", p[a][0]); l.setAttribute("y1", p[a][1]);
      l.setAttribute("x2", p[b][0]); l.setAttribute("y2", p[b][1]);
    });
    this.dots.forEach((d, i) => { d.setAttribute("cx", p[i][0]); d.setAttribute("cy", p[i][1]); });
  }
}
