// GridShelf v4.1 geometry - exact JS port of build.py (all dimensions in mm).
// Pure functions on top of manifold-3d; `makeGeometry(wasm)` gets the initialised wasm module.
import GLYPHS from "./glyphs.json" with { type: "json" };

export const APP_NAME = "GridShelf";
export const APP_VERSION = "2 · Nov 29, 2026";
export const APP_VERSION_TAG = "v2";
export const ETSY_SHOP_URL = "https://www.etsy.com/shop/Mathoose3Dprints";

/**
 * Leg-type registry. Radios, qty limits, filenames, and geometry dispatch
 * all read from this list — add entries (and geom flags) for new variants.
 */
export const LEG_TYPES = [
  {
    id: "standard",
    label: "Standard",
    hint: "18×18 column, peg both ends, centred on any hole",
    placement: "fill",
    geom: { cornerFlush: false, foot: false },
    fileTag: "leg",
    readmeName: "standard",
  },
  {
    id: "corner",
    label: "Corner-flush",
    hint: "peg both ends, sits flush with the shelf corner (max 4)",
    placement: "corners",
    geom: { cornerFlush: true, foot: false },
    fileTag: "leg_corner",
    readmeName: "corner-flush",
  },
  {
    id: "base",
    label: "Base",
    hint: "flat foot on the cabinet floor, peg on top only",
    placement: "fill",
    geom: { cornerFlush: false, foot: true },
    fileTag: "leg_base",
    readmeName: "base",
  },
  {
    id: "base_corner",
    label: "Base corner",
    hint: "floor foot, flush with the first-shelf corner (max 4)",
    placement: "corners",
    geom: { cornerFlush: true, foot: true },
    fileTag: "leg_base_corner",
    readmeName: "base-corner",
  },
];

export const LEG_TYPE_IDS = LEG_TYPES.map((t) => t.id);

export function legType(id) {
  return LEG_TYPES.find((t) => t.id === id) || LEG_TYPES[0];
}

export function isCornerType(id) {
  return !!legType(id).geom.cornerFlush;
}

export function isBaseType(id) {
  return !!legType(id).geom.foot;
}

export const DEFAULT_PARAMS = Object.freeze({
  nx: 10,
  ny: 6,
  h: 100,
  type: "standard",
  fit: "medium",
  hole: 14.0,
  qty: 4,
  view: "asm",
});

export function mergeParams(raw = {}) {
  const out = { ...DEFAULT_PARAMS, ...raw };
  out.nx = Math.min(12, Math.max(1, Math.round(+out.nx) || 1));
  out.ny = Math.min(12, Math.max(1, Math.round(+out.ny) || 1));
  out.h = Math.min(240, Math.max(10, +out.h || 100));
  out.type = LEG_TYPE_IDS.includes(out.type) ? out.type : "standard";
  out.fit = ["xtight", "tight", "medium", "loose", "xloose"].includes(out.fit) ? out.fit : "medium";
  out.hole = [13.9, 13.95, 14.0, 14.05, 14.1].includes(+out.hole) ? +out.hole : 14.0;
  out.qty = Math.min(12, Math.max(1, Math.round(+out.qty) || 1));
  out.view = ["asm", "legs", "shelf"].includes(out.view) ? out.view : "asm";
  return out;
}

export const FITS = [
  { label: '14.10', delta: +0.10, tag: 'xtight', hint: 'tighter' },
  { label: '14.05', delta: +0.05, tag: 'tight',   hint: 'tight' },
  { label: '13.95', delta: -0.05, tag: 'medium',  hint: 'medium' },
  { label: '13.85', delta: -0.15, tag: 'loose',   hint: 'loose' },
  { label: '13.80', delta: -0.20, tag: 'xloose',  hint: 'looser' },
];
export const HOLE_SIZES = [13.90, 13.95, 14.00, 14.05, 14.10];
export const P = {
  PITCH: 20.0, T: 12.7, HOLE_REF: 14.0, HOLE_DEFAULT: 14.0, HOLE: 14.0, HOLE_SIZES,
  HOLE_R: 3.0, HOLE_CH: 0.5, PANEL_R: 3.0, EDGE_R: 1.0,
  PEG_LEN: 6.0, PEG_CLR: 0.30, PEG_TIP_CH: 0.6, PEG_ROOT_CH: 0.4, PEG_FLAT_CLR: 0.10,
  RIB_POS: 3.5, RIB_BASE: 1.4, RIB_TOP: 0.4,
  FITS, FIT: Object.fromEntries(FITS.map((f) => [f.tag, f.delta])),
  FIT_LABEL: Object.fromEntries(FITS.map((f) => [f.tag, f.label])),
  FIT_DEFAULT: 'medium',
  FIT_SAMPLE_H: 8.0, TEXT_CAP: 3.5, TEXT_DEPTH: 0.5, COUPON_FLANGE: 10.0, CAP_EM: 0.72906,
  COL: 18.0, COL_R: 3.0, COL_CB: 3.0, CH_BED_DEG: 50.0, SHOULDER: 17.0, COL_CH: 0.5, FOOT_CH: 0.6, NQ: 10,
  LEG_PLATE_PITCH: 22.0, BED: 256,
};

export function printedLen(h, typeId) {
  return h + (isBaseType(typeId) ? P.PEG_LEN : 2 * P.PEG_LEN);
}


export function makeGeometry(wasm) {
  const { Manifold, CrossSection } = wasm;
  const { PITCH, T, HOLE_REF, HOLE_DEFAULT, HOLE_R, HOLE_CH, PANEL_R, EDGE_R, PEG_LEN, PEG_CLR, PEG_TIP_CH, PEG_ROOT_CH, PEG_FLAT_CLR,
          RIB_POS, RIB_BASE, RIB_TOP, COL, COL_R, COL_CB, CH_BED_DEG, SHOULDER, COL_CH, FOOT_CH, NQ, FIT_SAMPLE_H, TEXT_CAP, TEXT_DEPTH, COUPON_FLANGE, CAP_EM } = P;
  const chamferRun = (rise) => rise / Math.tan(CH_BED_DEG * Math.PI / 180);
  const hull = (pts) => Manifold.hull(pts);
  const union = (ms) => Manifold.union(ms);

  // ---- panel ---------------------------------------------------------------------------------
  function rrect(x0, x1, y0, y1, r, z, n = NQ) {
    r = Math.max(Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2), 0.01);
    const cs = [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 1], [x0 + r, y0 + r, 2], [x1 - r, y0 + r, 3]];
    const pts = [];
    for (const [cx, cy, k] of cs)
      for (let i = 0; i <= n; i++) {
        const a = k * Math.PI / 2 + Math.PI / 2 * i / n;
        pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), z]);
      }
    return pts;
  }
  function hullLevels(box, r, levels) {
    const [x0, x1, y0, y1] = box; let pts = [];
    for (const [z, u] of levels) pts = pts.concat(rrect(x0 + u, x1 - u, y0 + u, y1 - u, r - u, z));
    return hull(pts);
  }
  function holeCutter(cx, cy, hole) {
    hole = hole == null ? HOLE_DEFAULT : +hole;
    const h = hole / 2, b = [cx - h, cx + h, cy - h, cy + h], e = 0.02;
    const botRun = chamferRun(HOLE_CH);  // bottom: CH_BED_DEG from the bed; top stays 45 deg
    return union([
      hullLevels(b, HOLE_R, [[-e, -botRun - e], [HOLE_CH, 0]]),
      hullLevels(b, HOLE_R, [[HOLE_CH - e, 0], [T - HOLE_CH + e, 0]]),
      hullLevels(b, HOLE_R, [[T - HOLE_CH, 0], [T + e, -HOLE_CH - e]]),
    ]);
  }
  function panelLevels() {
    // bottom: CH_BED_DEG chamfer (support-free when printed flat); top: 1 mm round-over
    const levels = [[0.0, chamferRun(EDGE_R)], [EDGE_R, 0.0]];
    for (let i = 0; i < 6; i++) { const a = Math.PI / 2 * i / 5; levels.push([T - EDGE_R + EDGE_R * Math.sin(a), EDGE_R * (1 - Math.cos(a))]); }
    return levels;
  }
  function panel(nx, ny, hole) {
    hole = hole == null ? HOLE_DEFAULT : +hole;
    const W = nx * PITCH, D = ny * PITCH;
    const body = hullLevels([0, W, 0, D], PANEL_R, panelLevels());
    const holes = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) holes.push(holeCutter((i + 0.5) * PITCH, (j + 0.5) * PITCH, hole));
    return body.subtract(union(holes));
  }

  // ---- leg (print lying on its -y bed face; see build.py) ---------------------------------------
  function prof(x0, x1, y0, y1, rt, cb, z) {
    rt = Math.max(rt, 0.01); cb = Math.max(cb, 0.01); const n = NQ, pts = [];
    for (const [cx, cy, k] of [[x1 - rt, y1 - rt, 0], [x0 + rt, y1 - rt, 1]])
      for (let i = 0; i <= n; i++) {
        const a = k * Math.PI / 2 + Math.PI / 2 * i / n;
        pts.push([cx + rt * Math.cos(a), cy + rt * Math.sin(a), z]);
      }
    const run = Math.min(chamferRun(cb), Math.max((x1 - x0) / 2 - 0.2, 0.01));
    pts.push([x0, y0 + cb, z], [x0 + run, y0, z], [x1 - run, y0, z], [x1, y0 + cb, z]);
    return pts;
  }
  function pegLevels(levels, a, fy, r, cb) {
    // bed face stays at y=-fy for the FULL peg length, including the tip
    let pts = [];
    for (const [z, u] of levels) {
      const rt = Math.max(r - u, 0.01);
      const cbb = Math.max(Math.min(cb, (a - u) - 0.2), 0.01);
      pts = pts.concat(prof(-a + u, a - u, -fy, a - u, rt, cbb, z));
    }
    return hull(pts);
  }
  function peg(delta, z0, up) {
    const a = HOLE_REF / 2 - PEG_CLR, fy = HOLE_REF / 2 - PEG_FLAT_CLR, r = HOLE_R - PEG_CLR, e = 0.02, cb = r;
    const parts = [
      pegLevels([[0, PEG_TIP_CH], [PEG_TIP_CH, 0], [PEG_LEN - PEG_ROOT_CH + e, 0]], a, fy, r, cb),
      pegLevels([[PEG_LEN - PEG_ROOT_CH, 0], [PEG_LEN + e, -PEG_ROOT_CH - e]], a, fy, r, cb),
    ];
    const zr0 = PEG_TIP_CH + 0.6, zr1 = PEG_TIP_CH + 1.6;
    for (const face of [0, 1, 3]) {              // face 2 (-y) is the flat bed face: no ribs
      const p = face === 0 ? (HOLE_REF + delta - fy - a) : (PEG_CLR + delta / 2);
      for (const s of [-RIB_POS, RIB_POS]) {
        const pts = [];
        for (const [z, ph] of [[zr0, -0.1], [zr1, p], [PEG_LEN, p]])
          for (const [t, w] of [[-RIB_BASE / 2, -0.1], [RIB_BASE / 2, -0.1], [-RIB_TOP / 2, ph], [RIB_TOP / 2, ph]]) {
            let tt, hh;
            if (w < 0) { tt = t; hh = -0.1; } else { tt = ph > 0 ? t : t * RIB_BASE / RIB_TOP; hh = ph; }
            pts.push([s + tt, a + hh, z]);
          }
        parts.push(hull(pts).rotate([0, 0, 90 * face]));
      }
    }
    let m = union(parts);
    if (!up) m = m.mirror([0, 0, 1]).translate([0, 0, PEG_LEN]);
    return m.translate([0, 0, z0]);
  }
  /** upright leg. Standard: peg each end, height = clear gap between shelves, tip at z=0.
      Base: flat foot at z=0 (cabinet floor) and a peg only on the top; height = floor to underside of first shelf.
      corner: column flush (10 mm) on +x and +y. Bed face stays coplanar with the peg flat, including the foot. */
  function leg(height, delta, corner = false, base = false) {
    const a = HOLE_REF / 2 - PEG_CLR, fy = HOLE_REF / 2 - PEG_FLAT_CLR;
    const x0 = -COL / 2, x1 = corner ? PITCH / 2 : COL / 2;
    const y0 = -fy, y1 = corner ? PITCH / 2 : -fy + COL;
    const s = SHOULDER / 2, ch = COL_CH, e = 0.02, cb = COL_CB;
    const sx0 = Math.min(x0 + ch, -s), sx1 = Math.max(x1 - ch, s), sy1 = Math.max(y1 - ch, s);
    if (base) {
      const z0 = 0, z1 = height, run = chamferRun(FOOT_CH);
      const col = union([
        hull(prof(x0 + run, x1 - run, y0, y1 - run, Math.max(COL_R - run, 0.01), cb, z0)
             .concat(prof(x0, x1, y0, y1, COL_R, cb, z0 + FOOT_CH))),
        hull(prof(x0, x1, y0, y1, COL_R, cb, z0 + FOOT_CH - e)
             .concat(prof(x0, x1, y0, y1, COL_R, cb, z1 - ch + e))),
        hull(prof(x0, x1, y0, y1, COL_R, cb, z1 - ch)
             .concat(prof(sx0, sx1, y0, sy1, COL_R - ch, cb - ch, z1))),
      ]);
      const m = union([col, peg(delta, z1, false)]);
      const clip = Manifold.cube([60, 60, z1 + PEG_LEN + 2], false).translate([-30, y0, -1]);
      return m.intersect(clip);
    }
    const z0 = PEG_LEN, z1 = PEG_LEN + height;
    const col = union([
      hull(prof(sx0, sx1, y0, sy1, COL_R - ch, cb - ch, z0).concat(prof(x0, x1, y0, y1, COL_R, cb, z0 + ch))),
      hull(prof(x0, x1, y0, y1, COL_R, cb, z0 + ch - e).concat(prof(x0, x1, y0, y1, COL_R, cb, z1 - ch + e))),
      hull(prof(x0, x1, y0, y1, COL_R, cb, z1 - ch).concat(prof(sx0, sx1, y0, sy1, COL_R - ch, cb - ch, z1))),
    ]);
    const m = union([col, peg(delta, 0, true), peg(delta, z1, false)]);
    const clip = Manifold.cube([60, 60, z1 + PEG_LEN + 2], false).translate([-30, y0, -1]);
    return m.intersect(clip);
  }
  /** orient for printing: bed face -> bed, long axis -> +x, min corner at the origin */
  function lying(m) {
    m = m.rotate([90, 0, 0]).rotate([0, 0, -90]);
    const b = m.boundingBox();
    return m.translate([-b.min[0], -b.min[1], -b.min[2]]);
  }
  /** Print orientation for short labeled fit pegs: bed down, 18 mm width along +X so the
      engraved value reads left-to-right, tops up, when viewed from above as printed. */
  function lyingLabel(m) {
    m = lying(m).rotate([0, 0, 90]);
    const b = m.boundingBox();
    return m.translate([-b.min[0], -b.min[1], -b.min[2]]);
  }
  function textBody(s, cap = TEXT_CAP, depth = TEXT_DEPTH) {
    const em = cap / CAP_EM; const contours = []; let x = 0;
    for (const ch of s) {
      const g = GLYPHS[ch];
      for (const poly of g.polys) contours.push(poly.map(([px, py]) => [px * em + x, py * em]));
      x += g.adv * em;
    }
    const body = new CrossSection(contours, 'EvenOdd').extrude(depth);
    return { body, w: x, h: cap };
  }
  function textOnTop(s, x0, y0, zTop) {
    const { body } = textBody(s); const b = body.boundingBox();
    return body.mirror([0, 0, 1]).translate([x0 - (b.min[0] + b.max[0]) / 2, y0 - (b.min[1] + b.max[1]) / 2, zTop + 0.05]);
  }
  function textOnLegTop(s, zc, along = 'x') {
    const { body } = textBody(s);
    const ytop = -(HOLE_REF / 2 - PEG_FLAT_CLR) + COL;
    if (along === 'z') {
      const b = body.boundingBox();
      return body.rotate([0, 0, -90]).rotate([90, 0, 0])
        .translate([-(b.min[1] + b.max[1]) / 2, ytop + 0.05, zc + (b.min[0] + b.max[0]) / 2])
        .mirror([1, 0, 0]);
    }
    // Rx(90) then mirror Z so, after lyingLabel (lying + Rz 90), the value reads L-to-R from above as printed.
    const m = body.rotate([90, 0, 0]).mirror([0, 0, 1]);
    const b = m.boundingBox();
    return m.translate([-(b.min[0] + b.max[0]) / 2, ytop + 0.05 - b.max[1], zc - (b.min[2] + b.max[2]) / 2]);
  }
  function fitSample(label, delta) {
    return leg(FIT_SAMPLE_H, delta).subtract(textOnLegTop(label, PEG_LEN + FIT_SAMPLE_H / 2, 'x'));
  }
  function fitCoupon() {
    const n = HOLE_SIZES.length;
    const W = n * PITCH, D = PITCH + COUPON_FLANGE, levels = panelLevels();
    const body = hullLevels([0, W, 0, D], PANEL_R, levels);
    const holes = [];
    const labels = [];
    const ylbl = PITCH + COUPON_FLANGE / 2;
    HOLE_SIZES.forEach((h, i) => {
      holes.push(holeCutter((i + 0.5) * PITCH, PITCH / 2, h));
      labels.push(textOnTop(h.toFixed(2), (i + 0.5) * PITCH, ylbl, T));
    });
    return body.subtract(union(holes)).subtract(union(labels));
  }
  function fitPlate() {
    const parts = [fitCoupon()]; const y0 = PITCH + COUPON_FLANGE + 8;
    FITS.forEach((f, i) => {
      const p = lyingLabel(fitSample(f.label, f.delta));
      const b = p.boundingBox();
      const xoff = (5 * PITCH - (b.max[0] - b.min[0])) / 2;
      parts.push(p.translate([xoff, y0 + i * 22, 0]));
    });
    return union(parts);
  }
  /** n legs lying side by side in y (one plate); n <= floor((BED-6)/pitch) */
  function legPlate(height, delta, corner, n, base = false) {
    const L = lying(leg(height, delta, corner, base)), parts = [];
    for (let j = 0; j < n; j++) parts.push(L.translate([0, j * P.LEG_PLATE_PITCH, 0]));
    return union(parts);
  }
  function legForType(height, delta, typeId) {
    const t = legType(typeId);
    return leg(height, delta, !!t.geom.cornerFlush, !!t.geom.foot);
  }
  function legPlateForType(height, delta, typeId, n) {
    const t = legType(typeId);
    return legPlate(height, delta, !!t.geom.cornerFlush, n, !!t.geom.foot);
  }
  return {
    panel, leg, legForType, lying, lyingLabel, fitSample, fitCoupon, fitPlate,
    legPlate, legPlateForType, prof, peg, textOnTop, textOnLegTop, holeCutter,
  };
}

/** manifold -> {positions Float32Array(3n*3 flat), vertProps, tris} for three.js and STL */
export function meshOf(m) {
  const mesh = m.getMesh(), np = mesh.numProp;
  const n = mesh.vertProperties.length / np, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[3 * i] = mesh.vertProperties[np * i]; pos[3 * i + 1] = mesh.vertProperties[np * i + 1]; pos[3 * i + 2] = mesh.vertProperties[np * i + 2]; }
  return { pos, idx: mesh.triVerts };
}
/** binary STL bytes (Uint8Array) from one or more {pos, idx} meshes */
export function stlBytes(meshes, name = 'GridShelf') {
  meshes = Array.isArray(meshes) ? meshes : [meshes];
  const nt = meshes.reduce((s, m) => s + m.idx.length / 3, 0);
  const buf = new ArrayBuffer(84 + nt * 50), dv = new DataView(buf);
  const hdr = ('Mathoose3Dprints ' + name).slice(0, 79); for (let i = 0; i < hdr.length; i++) dv.setUint8(i, hdr.charCodeAt(i));
  dv.setUint32(80, nt, true);
  let o = 84;
  for (const { pos, idx } of meshes)
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true);
      let q = o + 12;
      for (const v of [a, b, c]) { dv.setFloat32(q, pos[v], true); dv.setFloat32(q + 4, pos[v + 1], true); dv.setFloat32(q + 8, pos[v + 2], true); q += 12; }
      dv.setUint16(q, 0, true); o += 50;
    }
  return new Uint8Array(buf);
}
