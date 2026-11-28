import { derive, bodyProfile, lidProfile, lidProfileClosed, polygonArea, markedLines } from "./geometry.js";
import { buildTin } from "./cad.js";

function segmentsCross(pts) {
  const n = pts.length;
  const seg = (i) => [pts[i], pts[(i + 1) % n]];
  const cross = (a, b, c, d) => {
    const d1 = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const d2 = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    const d3 = (d[0] - c[0]) * (a[1] - c[1]) - (d[1] - c[1]) * (a[0] - c[0]);
    const d4 = (d[0] - c[0]) * (b[1] - c[1]) - (d[1] - c[1]) * (b[0] - c[0]);
    return d1 * d2 < 0 && d3 * d4 < 0;
  };
  let hits = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b] = seg(i);
      const [c, d] = seg(j);
      if (cross(a, b, c, d)) hits++;
    }
  }
  return hits;
}

const d = derive();
const body = bodyProfile(d);
const lid = lidProfile(d);
const closed = lidProfileClosed(d);
console.log("body area", polygonArea(body).toFixed(2), "cross", segmentsCross(body));
console.log("lid area", polygonArea(lid).toFixed(2), "cross", segmentsCross(lid));
console.log("marked", markedLines(d.p).join(" | "));
console.log("nose print z", d.nosePrintZ.toFixed(2), "closed z", d.noseClosedZ.toFixed(2), "r", d.noseRrad.toFixed(2));
console.log("lidCx", d.lidCx.toFixed(2), "Tl", d.Tl.toFixed(2), "Rb", d.rb.toFixed(2));

const minX = Math.min(...body.map((p) => p[0]), ...closed.map((p) => p[0]));
if (minX < -1e-4) throw new Error("profile crossed the axis");

const result = await buildTin(undefined, "preview");
const { min, max } = result.box;
console.log("status ok volume", result.volume.toFixed(1), "genus", result.genus, "tris", result.tris);
console.log(
  "bbox",
  [min[0], min[1], min[2]].map((n) => n.toFixed(1)).join(","),
  "→",
  [max[0], max[1], max[2]].map((n) => n.toFixed(1)).join(",")
);
if (result.volume < 1000) throw new Error("volume too small");
if (min[2] < -0.05) throw new Error("mesh went below the bed");
const noseTop = d.noseClosedZ + d.noseR;
const flangeBot = d.H - d.p.thick;
if (noseTop > flangeBot - d.dist + 0.02) throw new Error("hook does not sit under the lip");
if (d.noseRrad + d.noseR < d.Ro) throw new Error("hook bead does not reach the lip");
if (!markedLines(d.p).join(" ").includes("1.5")) throw new Error("lip number missing from the floor marks");
if (!markedLines(d.p).join(" ").includes("0.08")) throw new Error("distance missing from the floor marks");
if (!markedLines(d.p).join(" ").includes("3.40")) throw new Error("back number missing from the floor marks");
console.log("ok");
