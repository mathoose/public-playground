/** Snap-tin tester — round body, living-hinge lid, numbers from the reel marked on the floor. */

export const APP_VERSION = "1 · Nov 27, 2026";
export const APP_VERSION_TAG = "v1";
export const APP_NAME = "Snap tin tester";
export const REEL_URL = "https://www.instagram.com/reel/DgOS-DpRwKB/";

export const PROMPT = [
  "Snap clips, done easy. (zaky.labs)",
  "1. Tolerances. A round body and a lid joined by a thin living-hinge strap. The lid has a hooked bead that snaps over a rounded lip on the body.",
  "2. Sweep the lip as a single path, perpendicular, join. The handwritten callout on the lip is 1.5 mm. The dialog shows distance 0.08 and taper 0.",
  "3. Fillets on the lip so it snaps on instead of catching a sharp edge.",
  "4. Mirror, so the hinge tab is symmetric.",
  "5. Sketch the back of the lip: 3.40 mm back and 1 mm thick.",
  "7. An arch (D-shaped) cut through the body wall, a finger pull.",
  "Print as one piece, lid open, living hinge flat, no supports.",
].join("\n");

export const DEFAULT_PARAMS = Object.freeze({
  diameter: 52.25,
  lip: 1.5,
  distance: 0.08,
  taper: 0,
  back: 3.4,
  thick: 1,
  cupH: 16,
  hingeT: 0.6,
  hingeL: 5,
  hingeW: 14,
  pullW: 14,
  pullH: 8,
});

export const SLIDERS = [
  { key: "diameter", group: "size", label: "Diameter", min: 36, max: 80, step: 0.05, unit: "mm" },
  { key: "cupH", group: "size", label: "Cup height", min: 12, max: 32, step: 0.5, unit: "mm" },
  { key: "lip", group: "lip", label: "Lip", min: 0.8, max: 2.4, step: 0.05, unit: "mm" },
  { key: "distance", group: "lip", label: "Distance", min: 0, max: 0.6, step: 0.01, unit: "mm" },
  { key: "taper", group: "lip", label: "Taper", min: 0, max: 12, step: 0.5, unit: "°" },
  { key: "back", group: "lip", label: "Back of lip", min: 2.4, max: 6, step: 0.05, unit: "mm" },
  { key: "thick", group: "lip", label: "Thickness", min: 0.8, max: 2.2, step: 0.05, unit: "mm" },
  { key: "hingeT", group: "hinge", label: "Hinge thickness", min: 0.4, max: 1.2, step: 0.05, unit: "mm" },
  { key: "hingeL", group: "hinge", label: "Hinge length", min: 3, max: 10, step: 0.5, unit: "mm" },
  { key: "hingeW", group: "hinge", label: "Hinge width", min: 8, max: 22, step: 0.5, unit: "mm" },
  { key: "pullW", group: "pull", label: "Finger pull width", min: 8, max: 22, step: 0.5, unit: "mm" },
  { key: "pullH", group: "pull", label: "Finger pull height", min: 4, max: 14, step: 0.5, unit: "mm" },
];

const SLIDER_KEYS = SLIDERS.map((s) => s.key);

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

export function mergeParams(overrides = {}) {
  const p = { ...DEFAULT_PARAMS, ...overrides };
  for (const s of SLIDERS) {
    let v = Number(p[s.key]);
    if (!Number.isFinite(v)) v = DEFAULT_PARAMS[s.key];
    v = clamp(v, s.min, s.max);
    const decimals = s.step >= 1 ? 0 : (String(s.step).split(".")[1] || "").length;
    p[s.key] = Number(v.toFixed(decimals));
  }
  return p;
}

function trimNum(n, digits) {
  return String(Number(n.toFixed(digits)));
}

/** The reel numbers, written on the floor of the test piece. */
export function markedLines(raw) {
  const p = mergeParams(raw);
  return [
    p.diameter.toFixed(2),
    `${trimNum(p.lip, 2)} ${p.distance.toFixed(2)} ${trimNum(p.taper, 1)}`,
    `${p.back.toFixed(2)} ${trimNum(p.thick, 2)}`,
  ];
}

export function markedRecord(raw) {
  const p = mergeParams(raw);
  return {
    diameter: p.diameter,
    lip: p.lip,
    distance: p.distance,
    taper: p.taper,
    back: p.back,
    thick: p.thick,
    lines: markedLines(p),
  };
}

/**
 * Derived snap geometry, millimetres.
 * Body sits on z = 0, opening up. Lid sits beside it, opening up.
 * The hinge strap is flat at the rim. Folding the lid 180° over the strap
 * centers it on the body and drops the hook under the lip.
 */
export function derive(raw) {
  const p = mergeParams(raw);
  const Ro = p.diameter / 2;
  const floor = Math.max(1.2, p.thick);
  const back = clamp(p.back, p.thick + 1.4, Ro - 10);
  const Ri = Ro - back;
  const wallOuter = Ri + p.thick;
  const overhang = Math.max(0.4, back - p.thick);
  let rb = Math.min(p.lip / 2, p.thick - 0.2, overhang * 0.55);
  rb = Math.max(0.25, rb);
  let rt = Math.min(0.35, Math.max(0.12, p.thick - rb - 0.08));
  if (rb + rt > p.thick - 0.05) {
    const scale = (p.thick - 0.05) / (rb + rt);
    rb *= scale;
    rt *= scale;
  }
  const H = Math.max(p.cupH, floor + p.thick + 8);
  const dist = p.distance;
  const Rli = Ro + dist;
  const Rlo = Rli + p.thick;
  const Tb = Math.max(3.2, p.thick + dist + 1.4);
  const Tl = Tb - dist - p.thick;
  const hingeL = p.hingeL;
  const axisX = Ro + Tb + hingeL / 2;
  const lidCx = axisX * 2;
  const noseR = clamp(Math.min(0.5, rb * 0.68), 0.32, 0.55);
  const noseRrad = Ro - Math.min(0.4, rb * 0.55);
  const noseClosedZ = H - p.thick - dist - noseR;
  const nosePrintZ = 2 * H - noseClosedZ;
  const tuck = Ro - noseRrad;
  const zFlangeBot = H - p.thick;
  const zPullBot = floor + 1.1;
  const zPullTopMax = zFlangeBot - 0.7;
  let pullH = p.pullH;
  let pullW = p.pullW;
  if (zPullBot + pullH > zPullTopMax) pullH = Math.max(3.5, zPullTopMax - zPullBot);
  const radius = pullW / 2;
  if (pullH < radius * 0.85) pullW = pullH / 0.5;

  return {
    p,
    Ro,
    Ri,
    wallOuter,
    floor,
    back,
    overhang,
    rb,
    rt,
    H,
    dist,
    Rli,
    Rlo,
    Tb,
    Tl,
    hingeL,
    axisX,
    lidCx,
    tuck,
    noseR,
    noseClosedZ,
    noseRrad,
    nosePrintZ,
    zFlangeBot,
    zPullBot,
    pullH,
    pullW,
    taperRad: (p.taper * Math.PI) / 180,
  };
}

function push(pts, x, y) {
  const p = [x, y];
  const last = pts[pts.length - 1];
  if (last && Math.hypot(last[0] - x, last[1] - y) < 1e-5) return;
  pts.push(p);
}

/** Body radial section. X = radius, Y = height. Revolved around Y. */
export function bodyProfile(raw) {
  const d = raw.Ro ? raw : derive(raw);
  const { Ro, Ri, wallOuter, floor, H, rb, rt, taperRad, zFlangeBot } = d;
  const zFaceBot = zFlangeBot + rb;
  const zFaceTop = H - rt;
  const faceH = Math.max(0.02, zFaceTop - zFaceBot);
  const inset = Math.min(Math.tan(taperRad) * faceH, d.overhang * 0.45);
  const xBot = Ro;
  const xTop = Math.max(wallOuter + rt + 0.08, Ro - inset);
  const cbx = xBot - rb;
  const cbz = zFlangeBot + rb;
  const ctx = xTop - rt;
  const ctz = H - rt;
  const pts = [];
  push(pts, 0, 0);
  push(pts, wallOuter, 0);
  push(pts, wallOuter, zFlangeBot);
  push(pts, cbx, zFlangeBot);
  for (let i = 1; i <= 10; i++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (i / 10);
    push(pts, cbx + rb * Math.cos(a), cbz + rb * Math.sin(a));
  }
  push(pts, xTop, zFaceTop);
  for (let i = 1; i <= 8; i++) {
    const a = (Math.PI / 2) * (i / 8);
    push(pts, ctx + rt * Math.cos(a), ctz + rt * Math.sin(a));
  }
  push(pts, Ri, H);
  push(pts, Ri, floor);
  push(pts, 0, floor);
  push(pts, 0, 0);
  return pts;
}

function circlePoly(cx, cy, r, n = 20) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

/**
 * Lid contours in the print pose. The cup is a full ring; the hook is a separate
 * contour that overlaps the inner wall so the two fuse. Folding through z = H
 * drops the hook under the body lip.
 */
export function lidContours(raw) {
  const d = raw.Ro ? raw : derive(raw);
  const { Rli, Rlo, floor, H, noseR, noseRrad, nosePrintZ } = d;
  const cup = [
    [0, 0],
    [Rlo, 0],
    [Rlo, H],
    [Rli, H],
    [Rli, floor],
    [0, floor],
  ];
  // Neck stays outside the body lip and overlaps both the cup wall and the hook bead.
  const rInner = d.Ro + Math.max(0.03, d.dist * 0.4);
  const neck = [
    [rInner, H - 0.3],
    [Rli + 0.28, H - 0.3],
    [Rli + 0.28, nosePrintZ],
    [rInner, nosePrintZ],
  ];
  return [cup, neck, circlePoly(noseRrad, nosePrintZ, noseR)];
}

export function lidProfile(raw) {
  return lidContours(raw)[0];
}

export function polygonArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

/** Closed-pose copy of the lid section, so the hook can be checked against the body lip. */
export function lidProfileClosed(raw) {
  const d = raw.Ro ? raw : derive(raw);
  return lidContours(d).map((poly) => poly.map(([r, z]) => [r, 2 * d.H - z]).reverse());
}

const FONT = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "010", "010", "010"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
  ".": ["0", "0", "0", "0", "1"],
  " ": ["0", "0", "0", "0", "0"],
};

/**
 * Deboss boxes for the reel numbers, centered on the floor.
 * Each box is {x, y, w, h} in the floor plane, origin at the cup center.
 */
export function markedBoxes(raw) {
  const d = raw.Ro ? raw : derive(raw);
  const lines = markedLines(d.p);
  const margin = 1.6;
  const maxW = (d.Ri - margin) * 2;
  let cell = 1.15;
  const gap = 0.28;
  const measure = (c) => {
    const widths = lines.map((line) => {
      let w = 0;
      for (const ch of line) {
        const cols = (FONT[ch] || FONT[" "])[0].length;
        w += cols * c + gap;
      }
      return w - gap;
    });
    return Math.max(...widths);
  };
  while (measure(cell) > maxW && cell > 0.28) cell -= 0.02;
  const rowH = 5 * cell;
  const lineGap = cell * 0.9;
  const blockH = lines.length * rowH + (lines.length - 1) * lineGap;
  const boxes = [];
  lines.forEach((line, li) => {
    let width = 0;
    for (const ch of line) width += (FONT[ch] || FONT[" "])[0].length * cell + gap;
    width -= gap;
    let x = -width / 2;
    const yTop = blockH / 2 - li * (rowH + lineGap);
    for (const ch of line) {
      const rows = FONT[ch] || FONT[" "];
      const cols = rows[0].length;
      rows.forEach((row, ry) => {
        for (let cx = 0; cx < cols; cx++) {
          if (row[cx] !== "1") continue;
          boxes.push({
            x: x + cx * cell,
            y: yTop - (ry + 1) * cell,
            w: cell * 0.92,
            h: cell * 0.92,
          });
        }
      });
      x += cols * cell + gap;
    }
  });
  return { boxes, cell, lines };
}
