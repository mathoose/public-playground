import { derive, kindInfo, mergeParams } from "./geometry.js";
import { buildMarkedTest } from "../shared/test-export.js";

const MANIFOLD_JS = "https://cdn.jsdelivr.net/npm/manifold-3d@3.2.1/manifold.js";
const MANIFOLD_WASM = "https://cdn.jsdelivr.net/npm/manifold-3d@3.2.1/manifold.wasm";

let wasmPromise = null;

export async function loadManifold() {
  if (!wasmPromise) {
    const spec = typeof window !== "undefined" ? MANIFOLD_JS : "manifold-3d";
    wasmPromise = import(/* @vite-ignore */ spec)
      .catch(() => import(/* @vite-ignore */ MANIFOLD_JS))
      .then((mod) => {
        const Module = mod.default || mod;
        const inBrowser = typeof window !== "undefined";
        return Module(
          inBrowser ? { locateFile: (path) => (path.endsWith(".wasm") ? MANIFOLD_WASM : path) } : {}
        );
      })
      .then((wasm) => {
        wasm.setup();
        return wasm;
      });
  }
  return wasmPromise;
}

const QUALITY = {
  preview: { segs: 40, twistStep: 12, flankStep: 0.1 },
  export: { segs: 64, twistStep: 7, flankStep: 0.06 },
};

function keep(temps, item) {
  temps.push(item);
  return item;
}

function assertOk(solid, label) {
  const status = solid.status ? solid.status() : "NoError";
  if (status && status !== "NoError") throw new Error(`${label} manifold error: ${status}`);
  return solid;
}

function fuse(a, b, temps) {
  return assertOk(keep(temps, a.add(b)), "union");
}

function cut(a, b, temps) {
  return assertOk(keep(temps, a.subtract(b)), "cut");
}

function fuseAll(parts, temps) {
  return parts.reduce((acc, part) => (acc ? fuse(acc, part, temps) : part));
}

function cylinder(Manifold, height, radius, segs, at, temps) {
  return keep(temps, Manifold.cylinder(height, radius, radius, segs, false).translate(at));
}

function cone(Manifold, height, rLow, rHigh, segs, at, temps) {
  return keep(temps, Manifold.cylinder(height, rLow, rHigh, segs, false).translate(at));
}

function cube(Manifold, size, center, temps) {
  return keep(temps, Manifold.cube(size, true).translate(center));
}

function copyMesh(mesh) {
  return {
    vertProperties: Float32Array.from(mesh.vertProperties),
    triVerts: Uint32Array.from(mesh.triVerts),
    numProp: mesh.numProp || 3,
  };
}

export function manifoldMeshToPositions(mesh) {
  const { vertProperties, triVerts, numProp } = mesh;
  const stride = numProp || 3;
  const pos = new Float32Array(triVerts.length * 3);
  let i = 0;
  for (let t = 0; t < triVerts.length; t++) {
    const v = triVerts[t] * stride;
    pos[i++] = vertProperties[v];
    pos[i++] = vertProperties[v + 1];
    pos[i++] = vertProperties[v + 2];
  }
  return pos;
}

export function meshToStl(mesh, name = "lid") {
  const { vertProperties, triVerts, numProp } = mesh;
  const stride = numProp || 3;
  const triCount = triVerts.length / 3;
  const header = new Uint8Array(80);
  const title = String(name).slice(0, 79);
  for (let i = 0; i < title.length; i++) header[i] = title.charCodeAt(i);
  const buf = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buf);
  new Uint8Array(buf, 0, 80).set(header);
  view.setUint32(80, triCount, true);
  let o = 84;
  for (let t = 0; t < triCount; t++) {
    const i0 = triVerts[t * 3] * stride;
    const i1 = triVerts[t * 3 + 1] * stride;
    const i2 = triVerts[t * 3 + 2] * stride;
    const ax = vertProperties[i0];
    const ay = vertProperties[i0 + 1];
    const az = vertProperties[i0 + 2];
    const bx = vertProperties[i1];
    const by = vertProperties[i1 + 1];
    const bz = vertProperties[i1 + 2];
    const cx = vertProperties[i2];
    const cy = vertProperties[i2 + 1];
    const cz = vertProperties[i2 + 2];
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const nl = Math.hypot(nx, ny, nz) || 1;
    view.setFloat32(o, nx / nl, true);
    view.setFloat32(o + 4, ny / nl, true);
    view.setFloat32(o + 8, nz / nl, true);
    view.setFloat32(o + 12, ax, true);
    view.setFloat32(o + 16, ay, true);
    view.setFloat32(o + 20, az, true);
    view.setFloat32(o + 24, bx, true);
    view.setFloat32(o + 28, by, true);
    view.setFloat32(o + 32, bz, true);
    view.setFloat32(o + 36, cx, true);
    view.setFloat32(o + 40, cy, true);
    view.setFloat32(o + 44, cz, true);
    view.setUint16(o + 48, 0, true);
    o += 50;
  }
  return buf;
}

export function stlTriangleCount(buffer) {
  return new DataView(buffer).getUint32(80, true);
}

export function downloadArrayBuffer(filename, buffer) {
  const blob = new Blob([buffer], { type: "model/stl" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * 45° trapezoid thread cross-section. widthAt(r) is the axial width.
 * A twisted extrusion of this section is a helical ridge.
 */
function threadSection(CrossSection, { rRoot, rFlank, rTip, widthAt, pitch, phaseDeg, flankStep }) {
  const ang = (w) => (w / pitch) * Math.PI;
  const ph = (phaseDeg * Math.PI) / 180;
  const pts = [];
  const arc = (r, a0, a1, n) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n + ph;
      pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
  };
  const aRoot = ang(widthAt(rFlank));
  const flankN = Math.max(4, Math.ceil(Math.abs(aRoot - ang(widthAt(rTip))) / flankStep));
  arc(rRoot, -aRoot, aRoot, Math.max(6, Math.ceil(aRoot / 0.14)));
  for (let i = 0; i <= flankN; i++) {
    const r = rFlank + ((rTip - rFlank) * i) / flankN;
    pts.push([r * Math.cos(ang(widthAt(r)) + ph), r * Math.sin(ang(widthAt(r)) + ph)]);
  }
  const aTip = ang(widthAt(rTip));
  arc(rTip, aTip, -aTip, Math.max(2, Math.ceil((2 * aTip) / 0.1)));
  for (let i = flankN; i >= 0; i--) {
    const r = rFlank + ((rTip - rFlank) * i) / flankN;
    pts.push([r * Math.cos(-ang(widthAt(r)) + ph), r * Math.sin(-ang(widthAt(r)) + ph)]);
  }
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    area += x0 * y1 - x1 * y0;
  }
  if (area < 0) pts.reverse();
  return new CrossSection([pts]);
}

function helix(cs, z0, length, pitch, twistStep, temps) {
  const twist = (length / pitch) * 360;
  const div = Math.max(4, Math.ceil(Math.abs(twist) / twistStep));
  const ex = cs.extrude(length, div, twist);
  temps.push(ex);
  const out = ex.translate(0, 0, z0);
  temps.push(out);
  return out;
}

function ridge(wasm, { profile, z0, length, phaseDeg, segs, temps }) {
  const { CrossSection } = wasm;
  const { rRoot, depth, crest, pitch } = profile;
  const rTip = rRoot + depth;
  const bury = 0.3;
  const widthAt = (r) => Math.max(0.25, crest + 2 * (rTip - r));
  const cs = threadSection(CrossSection, {
    rRoot: Math.max(0.6, rRoot - bury),
    rFlank: rRoot,
    rTip,
    widthAt,
    pitch,
    phaseDeg,
    flankStep: segs.flankStep,
  });
  temps.push(cs);
  return helix(cs, z0, length, pitch, segs.twistStep, temps);
}

function roundedPrism(wasm, sx, sy, sz, radius, at, temps) {
  const { CrossSection } = wasm;
  const rr = Math.max(0.2, Math.min(radius, sx / 2 - 0.2, sy / 2 - 0.2));
  let cs = CrossSection.square([sx - 2 * rr, sy - 2 * rr], true);
  temps.push(cs);
  cs = cs.offset(rr, "Round");
  temps.push(cs);
  const solid = cs.extrude(sz);
  temps.push(solid);
  return keep(temps, solid.translate(at));
}

function ccw(poly) {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    area += x0 * y1 - x1 * y0;
  }
  return area >= 0 ? poly : poly.slice().reverse();
}

/** Polygon in the YZ plane, extruded along +X from 0. Z is unchanged. */
function extrudeAlongX(CrossSection, polyYZ, length, temps) {
  const cs = new CrossSection([ccw(polyYZ.map(([y, z]) => [z, y]))]);
  temps.push(cs);
  let solid = cs.extrude(length);
  temps.push(solid);
  solid = solid.rotate(0, 90, 0);
  temps.push(solid);
  solid = solid.scale([1, 1, -1]);
  temps.push(solid);
  return solid;
}

/**
 * Screw or bayonet pair. Threads run up to the rim. The cap's closed top
 * sits just above that rim, and the groove is the male ridge enlarged by `gap`.
 * `mated` leaves the cap screwed on for a clearance check.
 */
function threadedPair(wasm, spec, temps, segs, { mated = false } = {}) {
  const { Manifold } = wasm;
  const { rRoot, profile, turns, starts, gap, wall, top, flangeR } = spec;
  const threadLen = Math.max(profile.pitch * turns, 3.2);
  const flangeH = 2.6;
  const plain = 2;
  const threadZ = flangeH + plain;
  const neckH = threadZ + threadLen;
  const n = segs.segs;
  const chamfer = Math.min(1.3, threadLen * 0.25);

  let neck = cylinder(Manifold, flangeH, flangeR, n, [0, 0, 0], temps);
  neck = fuse(neck, cylinder(Manifold, plain + threadLen - chamfer, rRoot, n, [0, 0, flangeH], temps), temps);
  neck = fuse(
    neck,
    cone(Manifold, chamfer, rRoot, Math.max(rRoot - chamfer, 2), n, [0, 0, neckH - chamfer], temps),
    temps
  );
  neck = cut(neck, cylinder(Manifold, neckH + 2, rRoot * 0.62, Math.max(24, n - 8), [0, 0, -1], temps), temps);

  const maleProfile = { ...profile, rRoot };
  for (let s = 0; s < starts; s++) {
    const phase = (360 / starts) * s;
    neck = fuse(
      neck,
      ridge(wasm, { profile: maleProfile, z0: threadZ, length: threadLen - 0.2, phaseDeg: phase, segs, temps }),
      temps
    );
  }

  const boreR = rRoot + gap;
  const outerR = rRoot + profile.depth + gap + wall;
  const ceilingGap = 0.5;
  const capH = top + threadLen + ceilingGap + 0.8;
  const ceiling = capH - top;
  let cap = cylinder(Manifold, capH, outerR, n, [0, 0, 0], temps);
  cap = cut(cap, cylinder(Manifold, ceiling + 0.2, boreR, n, [0, 0, -0.1], temps), temps);
  const slop = 0.22;
  const cutterProfile = {
    ...profile,
    crest: profile.crest + 0.35,
    rRoot: rRoot + gap - 0.15,
    depth: profile.depth + slop + 0.15,
  };
  for (let s = 0; s < starts; s++) {
    const phase = (360 / starts) * s;
    cap = cut(
      cap,
      ridge(wasm, {
        profile: cutterProfile,
        z0: 0.15,
        length: threadLen + 0.7,
        phaseDeg: phase,
        segs,
        temps,
      }),
      temps
    );
  }

  const ribCount = starts === 1 ? 14 : 10;
  for (let i = 0; i < ribCount; i++) {
    const rib = cube(Manifold, [1.3, 1.1, threadLen], [outerR + 0.25, 0, threadLen / 2 + 0.4], temps);
    cap = fuse(cap, keep(temps, rib.rotate(0, 0, (i / ribCount) * 360)), temps);
  }

  const seatedZ = threadZ - 0.6;
  const placedCap = keep(
    temps,
    cap.translate(mated ? [0, 0, seatedZ] : [flangeR + outerR + 8, 0, 0])
  );
  return { base: neck, lid: placedCap, threadLen, neckH, capH, seatedZ };
}

function buildScrew(wasm, params, temps, segs, opts) {
  const d = derive(params);
  return threadedPair(
    wasm,
    {
      rRoot: 11,
      profile: d.screw,
      turns: 3,
      starts: 1,
      gap: d.p.gap,
      wall: 2.2,
      top: 2.2,
      flangeR: 16,
    },
    temps,
    segs,
    opts
  );
}

function buildBayonet(wasm, params, temps, segs, opts) {
  const d = derive(params);
  return threadedPair(
    wasm,
    {
      rRoot: 9,
      profile: d.bayonet,
      turns: 0.25,
      starts: 2,
      gap: d.p.bayonetGap,
      wall: 2.2,
      top: 2.2,
      flangeR: 14,
    },
    temps,
    segs,
    opts
  );
}

function buildFlip(wasm, params, temps) {
  const { Manifold } = wasm;
  const hingeT = derive(params).p.hinge;
  const width = 34;
  const depth = 22;
  const height = 12;
  const wall = 1.8;
  const floor = 1.6;
  const radius = 3;
  const gap = 3.2;
  const cup = tray(wasm, width, depth, height, wall, floor, radius, [width / 2, depth / 2, 0], temps);
  const lid = tray(wasm, width, depth, height, wall, floor, radius, [width / 2, depth + gap + depth / 2, 0], temps);
  const hinge = cube(
    Manifold,
    [14, wall + gap + wall, hingeT],
    [width / 2, depth + gap / 2, height - hingeT / 2],
    temps
  );
  return { base: fuseAll([cup, lid, hinge], temps), lid: null };
}

function tray(wasm, sx, sy, sz, wall, floor, radius, at, temps) {
  const outer = roundedPrism(wasm, sx, sy, sz, radius, [at[0], at[1], at[2]], temps);
  const innerR = Math.max(0.4, radius - wall);
  const inner = roundedPrism(
    wasm,
    sx - wall * 2,
    sy - wall * 2,
    sz - floor + 1,
    innerR,
    [at[0], at[1], at[2] + floor],
    temps
  );
  return cut(outer, inner, temps);
}

function buildSnap(wasm, params, temps) {
  const { Manifold, CrossSection } = wasm;
  const bite = derive(params).p.bite;
  const width = 18;
  const depth = 14;
  const height = 16;
  const beam = 2.3;
  const slot = 1.6;
  const root = 4.2;
  const peak = height - 2.4;
  let post = cube(Manifold, [width, depth, height], [0, 0, height / 2], temps);
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - beam - slot / 2);
    post = cut(
      post,
      cube(Manifold, [slot, depth + 0.4, height - root + 0.4], [x, 0, root + (height - root) / 2], temps),
      temps
    );
    post = fuse(post, snapWedge(CrossSection, side, bite, width, depth, peak, temps), temps);
  }

  const clear = 0.28;
  const lidWall = 2.1;
  const lidTop = 1.8;
  const skirt = height - 3.2;
  const lidH = lidTop + skirt;
  const innerW = width + clear * 2;
  const innerD = depth + clear * 2;
  const outerW = innerW + lidWall * 2;
  const outerD = innerD + lidWall * 2;
  let lid = cube(Manifold, [outerW, outerD, lidH], [0, 0, lidH / 2], temps);
  lid = cut(lid, cube(Manifold, [innerW, innerD, skirt + 1], [0, 0, lidTop + (skirt + 1) / 2], temps), temps);
  // Printed open-up. In use the cap is turned over, so the window sits where the wedge lands.
  const printedWindowZ = lidH - (height - peak);
  for (const side of [-1, 1]) {
    const x = side * (innerW / 2 + lidWall / 2);
    lid = cut(lid, cube(Manifold, [lidWall + 1.4, 7.4, bite * 2 + 1.1], [x, 0, printedWindowZ], temps), temps);
  }
  const shift = width / 2 + outerW / 2 + 8;
  return { base: post, lid: keep(temps, lid.translate([shift, 0, 0])) };
}

function snapWedge(CrossSection, side, bite, width, depth, peak, temps) {
  const xWall = side * (width / 2 - 0.15);
  const xPeak = side * (width / 2 + bite);
  const poly = ccw([
    [xWall, peak - bite],
    [xPeak, peak],
    [xWall, peak + bite],
  ]);
  const cs = new CrossSection([poly]);
  temps.push(cs);
  const span = depth - 1.2;
  let solid = cs.extrude(span);
  temps.push(solid);
  solid = solid.rotate(90, 0, 0);
  temps.push(solid);
  solid = solid.translate(0, span / 2, 0);
  temps.push(solid);
  return solid;
}

function buildSlide(wasm, params, temps) {
  const { Manifold, CrossSection } = wasm;
  const groove = derive(params).p.groove;
  const length = 56;
  const outerY = 10;
  const innerY = 8.15;
  const zRail = 8.2;
  const rise = 1.7;
  const railIn = innerY - rise;
  const zTop = zRail + rise;
  const floor = 1.6;
  const endW = 1.8;

  const wall = extrudeAlongX(
    CrossSection,
    [
      [outerY, 0],
      [innerY, 0],
      [innerY, zRail],
      [railIn, zTop],
      [outerY, zTop],
    ],
    length,
    temps
  );
  const other = keep(temps, wall.scale([1, -1, 1]));
  const bed = cube(Manifold, [length, outerY * 2, floor], [length / 2, 0, floor / 2], temps);
  const stop = cube(Manifold, [endW, outerY * 2, zTop], [endW / 2, 0, zTop / 2], temps);
  const box = fuseAll([wall, other, bed, stop], temps);

  const halfWide = innerY - groove - 0.2;
  const halfNarrow = railIn - groove - 0.25;
  const flare = Math.max(0.6, halfWide - halfNarrow);
  const plate = 1.3;
  const lidLen = length - endW - 2.6;
  const lid = extrudeAlongX(
    CrossSection,
    [
      [-halfWide, 0],
      [halfWide, 0],
      [halfNarrow, flare],
      [halfNarrow, flare + plate],
      [-halfNarrow, flare + plate],
      [-halfNarrow, flare],
    ],
    lidLen,
    temps
  );
  const lidShift = length + 8;
  const placed = keep(temps, lid.translate([lidShift, 0, 0]));
  return {
    base: box,
    lid: placed,
    slide: { length, zRail, zTop, railIn, innerY, floor, endW, flare, plate, halfWide, halfNarrow, lidLen, groove },
  };
}

const BUILDERS = {
  screw: buildScrew,
  bayonet: buildBayonet,
  flip: buildFlip,
  snap: buildSnap,
  slide: buildSlide,
};

function realize(wasm, params, temps, segs, opts) {
  const kind = mergeParams(params).kind;
  const built = BUILDERS[kind](wasm, params, temps, segs, opts);
  const parts = [built.base, built.lid].filter(Boolean);
  const solid = parts.length === 1 ? parts[0] : fuseAll(parts, temps);
  return { ...built, solid, kind };
}

export async function buildTester(params, { quality = "preview", mated = false } = {}) {
  const wasm = await loadManifold();
  if (typeof wasm.setCircularSegments === "function") wasm.setCircularSegments(48);
  const temps = [];
  try {
    const built = realize(wasm, params, temps, QUALITY[quality] || QUALITY.preview, { mated });
    const mesh = copyMesh(built.solid.getMesh());
    const baseMesh = built.base ? copyMesh(built.base.getMesh()) : null;
    const lidMesh = built.lid ? copyMesh(built.lid.getMesh()) : null;
    return {
      mesh,
      baseMesh,
      lidMesh,
      volume: built.solid.volume(),
      kind: built.kind,
      slide: built.slide || null,
      solid: mated ? built : null,
    };
  } finally {
    if (!mated) {
      for (const item of temps) {
        try {
          item.delete();
        } catch {
          /* already freed */
        }
      }
    }
  }
}

export async function buildTesterStl(params) {
  const wasm = await loadManifold();
  const temps = [];
  try {
    const built = realize(wasm, params, temps, QUALITY.export, { mated: false });
    const mesh = copyMesh(built.solid.getMesh());
    const info = kindInfo(built.kind);
    return {
      stl: meshToStl(mesh, info.file),
      volume: built.solid.volume(),
      mesh,
    };
  } finally {
    for (const item of temps) {
      try {
        item.delete();
      } catch {
        /* already freed */
      }
    }
  }
}

export function buildMarkedTester(params, label) {
  const info = kindInfo(mergeParams(params).kind);
  return buildMarkedTest({
    feature: (wasm, _keep, temps) => realize(wasm, params, temps, QUALITY.export, { mated: false }).solid,
    label,
    stlName: `${info.file}-test`,
  });
}

function discard(items) {
  for (const item of items) {
    try {
      item.delete();
    } catch {
      /* already freed */
    }
  }
}

export async function measureClearance(kind) {
  const wasm = await loadManifold();
  const temps = [];
  const params = mergeParams({ kind });
  try {
    const built = (kind === "bayonet" ? buildBayonet : buildScrew)(wasm, params, temps, QUALITY.preview, {
      mated: true,
    });
    const samples = [];
    const pitch = kind === "bayonet" ? 16 : params.pitch;
    const turns = kind === "bayonet" ? [0] : [0, 0.05, 0.1];
    for (const turn of turns) {
      const angle = turn * 360;
      const lift = turn * pitch;
      const moved = keep(temps, built.lid.rotate(0, 0, angle).translate([0, 0, lift]));
      const hit = moved.intersect(built.base);
      temps.push(hit);
      samples.push({
        turn: Number(turn.toFixed(3)),
        intersection: hit.volume(),
        minGap: moved.minGap(built.base, 2),
      });
    }
    return { samples, neckH: built.neckH, capH: built.capH };
  } finally {
    discard(temps);
  }
}

export async function measureSlideFit() {
  const wasm = await loadManifold();
  const temps = [];
  try {
    const built = buildSlide(wasm, mergeParams({ kind: "slide" }), temps, QUALITY.preview);
    const s = built.slide;
    const installed = keep(temps, built.lid.translate([s.endW + 0.8 - (s.length + 8), 0, s.zRail]));
    const hit = installed.intersect(built.base);
    temps.push(hit);
    return { intersection: hit.volume(), minGap: installed.minGap(built.base, 3), slide: s };
  } finally {
    discard(temps);
  }
}

export async function shellCounts() {
  const wasm = await loadManifold();
  const temps = [];
  const counts = {};
  try {
    for (const kind of ["screw", "flip", "snap", "bayonet", "slide"]) {
      const built = realize(wasm, mergeParams({ kind }), temps, QUALITY.preview, { mated: false });
      const parts = built.solid.decompose();
      for (const part of parts) temps.push(part);
      counts[kind] = parts.filter((part) => part.volume() > 1).length;
    }
    return counts;
  } finally {
    discard(temps);
  }
}

export async function buildRow(paramsList, quality = "preview") {
  const wasm = await loadManifold();
  const temps = [];
  try {
    const gap = 16;
    const built = paramsList.map((params) => {
      const solid = realize(wasm, params, temps, QUALITY[quality] || QUALITY.preview, { mated: false }).solid;
      const bounds = solid.boundingBox();
      return {
        kind: params.kind,
        solid,
        width: bounds.max[0] - bounds.min[0],
        depth: bounds.max[1] - bounds.min[1],
        minX: bounds.min[0],
        maxY: bounds.max[1],
      };
    });
    const byKind = new Map(built.map((item) => [item.kind, item]));
    const rows = byKind.has("slide")
      ? [["slide", "bayonet"], ["screw", "flip", "snap"]]
      : [built.map((item) => item.kind)];
    const placed = [];
    let y = 0;
    for (const row of rows) {
      let x = 0;
      let rowDepth = 0;
      for (const kind of row) {
        const item = byKind.get(kind);
        if (!item) continue;
        placed.push({ item, x, y });
        x += item.width + gap;
        rowDepth = Math.max(rowDepth, item.depth);
      }
      y -= rowDepth + gap;
    }
    return placed.map(({ item, x, y: rowY }) => {
      const shifted = keep(temps, item.solid.translate([x - item.minX, rowY - item.maxY, 0]));
      return copyMesh(shifted.getMesh());
    });
  } finally {
    for (const item of temps) {
      try {
        item.delete();
      } catch {
        /* already freed */
      }
    }
  }
}

export { QUALITY };
