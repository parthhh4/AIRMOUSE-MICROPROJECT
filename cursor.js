// The on-page "air cursor": movement, hover, click, scroll and visual feedback. Stays inside this page.
const cursorEl = document.getElementById("air-cursor");
const CLICKABLE = "button, a[href], [data-air], input, select, summary";
let hovered = null;

export const AirCursor = {
  x: innerWidth / 2, y: innerHeight / 2,

  show() { cursorEl.hidden = false; this.place(0.5, 0.5); },
  hide() { cursorEl.hidden = true; this._hover(null); },

  place(nx, ny) {
    this.x = nx * (innerWidth - 1); this.y = ny * (innerHeight - 1);
    cursorEl.style.transform = `translate(${this.x}px, ${this.y}px)`;
    this._hover(this._target(this.x, this.y));
  },

  setState(state, handVisible = true) {
    cursorEl.classList.toggle("paused", state === "paused");
    cursorEl.classList.toggle("scrolling", state === "scrolling");
    cursorEl.classList.toggle("click", state === "click");
    cursorEl.classList.toggle("dim", !handVisible);
  },

  scrollBy(fraction) { window.scrollBy(0, fraction * innerHeight); },

  click(nx, ny) {
    const x = nx * (innerWidth - 1), y = ny * (innerHeight - 1);
    const ripple = document.createElement("div");
    ripple.className = "ripple"; ripple.style.left = x + "px"; ripple.style.top = y + "px";
    document.body.appendChild(ripple);
    setTimeout(() => ripple.remove(), 650);
    const target = this._target(x, y);
    if (!target) return null;
    if (target.matches("input, select")) target.focus(); else target.click();
    return target;
  },

  _target(x, y) { return document.elementFromPoint(x, y)?.closest(CLICKABLE) ?? null; },
  _hover(el) {
    if (el === hovered) return;
    hovered?.classList.remove("air-hover");
    hovered = el; hovered?.classList.add("air-hover");
  },
};

export function toast(text, kind = "") {
  const el = document.createElement("div");
  el.className = "toast " + kind; el.textContent = text;
  document.getElementById("toasts").appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

export function celebrate() {
  const box = document.getElementById("burst");
  const colors = ["#22d3ee", "#3b82f6", "#a78bfa", "#34d399", "#fbbf24"];
  for (let i = 0; i < 36; i++) {
    const p = document.createElement("i"), angle = Math.random() * Math.PI * 2, dist = 120 + Math.random() * 280;
    p.style.background = colors[i % colors.length];
    p.style.setProperty("--dx", Math.cos(angle) * dist + "px");
    p.style.setProperty("--dy", Math.sin(angle) * dist + "px");
    p.style.setProperty("--r", Math.random() * 540 + "deg");
    box.appendChild(p); setTimeout(() => p.remove(), 1050);
  }
}
