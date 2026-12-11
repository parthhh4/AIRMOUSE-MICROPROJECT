// Regenerates tests/fixtures/poses.json from the illustration geometry:  node tests/make_fixtures.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { computePoints, POSES } from "../frontend/static/js/handmodel.js";

const out = {};
for (const [name, pose] of Object.entries(POSES)) {
  // map illustration units into normalised camera coordinates (square frame, aspect 1.0)
  out[name] = computePoints(pose).map(([x, y]) => [0.5 + x / 420, 0.75 + y / 420, 0]);
}
mkdirSync(new URL("./fixtures", import.meta.url), { recursive: true });
writeFileSync(new URL("./fixtures/poses.json", import.meta.url), JSON.stringify(out));
console.log("wrote", Object.keys(out).join(", "));
