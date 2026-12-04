/** Closet cubby that drops over the front rod of a wire shelf.
 *  Floor on the bed. Hooks are open at the top so the rod lowers in.
 *  Hex holes stop short of the rim, the floor, and the corners. */

export const APP_VERSION = "1 · Dec 3, 2026";

export const DEFAULTS = {
  width: 200,
  depth: 130,
  height: 150,
  wire: 6,
  hex: 11,
  hooks: 2,
  wall: 2.4,
};

const HOOK_WALL = 3.2;
const HOOK_LEN = 26;
const CLEAR = 0.8;
const HEX_MIN = 8;

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function normalize(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const width = clamp(num(src.width, DEFAULTS.width), 80, 400);
  const depth = clamp(num(src.depth, DEFAULTS.depth), 70, 280);
  const height = clamp(num(src.height, DEFAULTS.height), 50, 280);
  const wire = clamp(round1(num(src.wire, DEFAULTS.wire)), 3, 12);
  const wall = clamp(round1(num(src.wall, DEFAULTS.wall)), 1.6, 4);
  const hex = clamp(Math.round(num(src.hex, DEFAULTS.hex)), 0, 18);
  const hooks = num(src.hooks, DEFAULTS.hooks) >= 2.5 ? 3 : 2;
  return { width, depth, height, wire, wall, hex, hooks };
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}
function round1(n) {
  return Math.round(n * 10) / 10;
}

function cube(Manifold, x, y, z) {
  return Manifold.cube([x, y, z], false);
}

/** Pointy-top hex prism. Thickness runs along -Y and the point is up, in +Z. */
function hexAlongY(CrossSection, af, thick) {
  const r = af / Math.sqrt(3);
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 3;
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return new CrossSection([pts]).extrude(thick).rotate(90, 0, 0);
}

function hexCenters(spanA, spanB, af, marginA, marginB) {
  const gap = Math.max(2.4, af * 0.28);
  const pitchA = af + gap;
  const pitchB = pitchA * Math.sqrt(3) / 2;
  const keep = af / Math.sqrt(3);
  const centers = [];
  let row = 0;
  for (let b = marginB + keep; b <= spanB - marginB - keep + 0.01; b += pitchB, row++) {
    const shift = (row % 2) * (pitchA / 2);
    for (let a = marginA + keep + shift; a <= spanA - marginA - keep + 0.01; a += pitchA) {
      centers.push([a, b]);
    }
  }
  return centers;
}

function unionAll(Manifold, parts) {
  if (!parts.length) return null;
  let acc = parts[0];
  for (let i = 1; i < parts.length; i += 40) {
    const chunk = parts.slice(i, i + 40);
    const next = Manifold.union([acc, ...chunk]);
    acc.delete();
    chunk.forEach((part) => part.delete());
    acc = next;
  }
  return acc;
}

export function describe(params) {
  const p = normalize(params);
  const slot = round1(p.wire + CLEAR);
  const insideW = round1(p.width - 2 * p.wall);
  const insideD = round1(p.depth - 2 * p.wall);
  const insideH = round1(p.height - p.wall);
  const holes = p.hex >= HEX_MIN ? `${p.hex} mm hex holes` : "solid walls";
  return {
    ...p,
    slot,
    insideW,
    insideD,
    insideH,
    summary: `${p.width} × ${p.depth} × ${p.height} mm bin. Inside ${insideW} × ${insideD} × ${insideH} mm. ${p.hooks} hooks drop over a ${p.wire} mm rod (opening ${slot} mm). ${holes}.`,
  };
}

/** Returns a Manifold with its floor at z = 0 and the front hook at y = 0. Caller deletes it. */
export function buildCubby(wasm, raw) {
  const { Manifold, CrossSection } = wasm;
  const p = normalize(raw);
  const slot = p.wire + CLEAR;
  const y0 = HOOK_WALL + slot;
  const lip = p.wire + 8;
  const seatH = Math.max(p.wall, 3.2);
  const outer = cube(Manifold, p.width, p.depth, p.height).translate([0, y0, 0]);
  const hollow = cube(Manifold, p.width - 2 * p.wall, p.depth - 2 * p.wall, p.height + 2)
    .translate([p.wall, y0 + p.wall, p.wall]);
  let body = outer.subtract(hollow);
  outer.delete();
  hollow.delete();

  const hookLen = clamp(Math.min(HOOK_LEN, (p.width - 16) / p.hooks - 4), 12, HOOK_LEN);
  const hooks = [];
  for (let i = 0; i < p.hooks; i++) {
    const cx = ((i + 1) / (p.hooks + 1)) * p.width;
    const x0 = cx - hookLen / 2;
    const lipMesh = cube(Manifold, hookLen, HOOK_WALL, lip).translate([x0, 0, p.height]);
    const seat = cube(Manifold, hookLen, y0 + p.wall, seatH).translate([x0, 0, p.height - seatH]);
    const channel = cube(Manifold, hookLen + 0.8, slot + 0.2, lip + 8)
      .translate([x0 - 0.4, HOOK_WALL - 0.1, p.height - 0.05]);
    const hook = lipMesh.add(seat).subtract(channel);
    lipMesh.delete();
    seat.delete();
    channel.delete();
    hooks.push(hook);
  }
  const hooked = Manifold.union([body, ...hooks]);
  body.delete();
  hooks.forEach((hook) => hook.delete());
  body = hooked;

  if (p.hex >= HEX_MIN) {
    const thick = p.wall + 4;
    const stamp = hexAlongY(CrossSection, p.hex, thick);
    const cutters = [];
    const drop = (turned, x, y, z) => {
      cutters.push(turned.translate([x, y, z]));
    };
    const marginZ = 12;
    const marginXY = 8;
    for (const [x, z] of hexCenters(p.width, p.height, p.hex, marginXY, marginZ)) {
      drop(stamp, x, y0 + p.wall + 1, z);
      drop(stamp, x, y0 + p.depth + 1, z);
    }
    const side = stamp.rotate(0, 0, -90);
    for (const [y, z] of hexCenters(p.depth, p.height, p.hex, marginXY, marginZ)) {
      drop(side, p.wall + 1, y0 + y, z);
      drop(side, p.width + 1, y0 + y, z);
    }
    side.delete();
    stamp.delete();
    if (cutters.length) {
      const tool = unionAll(Manifold, cutters);
      const cut = body.subtract(tool);
      body.delete();
      tool.delete();
      body = cut;
    }
  }

  const min = body.boundingBox().min;
  const parked = body.translate([-min[0], -min[1], -min[2]]);
  body.delete();
  return parked;
}

export function meshOf(manifold) {
  const mesh = manifold.getMesh();
  const stride = mesh.numProp;
  const count = mesh.vertProperties.length / stride;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[3 * i] = mesh.vertProperties[stride * i];
    pos[3 * i + 1] = mesh.vertProperties[stride * i + 1];
    pos[3 * i + 2] = mesh.vertProperties[stride * i + 2];
  }
  return { pos, idx: mesh.triVerts };
}

export function stlBytes(mesh, name = "ClosetCubby") {
  const { pos, idx } = mesh;
  const triangles = idx.length / 3;
  const buf = new ArrayBuffer(84 + triangles * 50);
  const view = new DataView(buf);
  const header = (`Mathoose3Dprints ${name}`).slice(0, 79);
  for (let i = 0; i < header.length; i++) view.setUint8(i, header.charCodeAt(i));
  view.setUint32(80, triangles, true);
  let offset = 84;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3;
    const b = idx[t + 1] * 3;
    const c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a];
    const uy = pos[b + 1] - pos[a + 1];
    const uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a];
    const vy = pos[c + 1] - pos[a + 1];
    const vz = pos[c + 2] - pos[a + 2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    view.setFloat32(offset, nx / len, true);
    view.setFloat32(offset + 4, ny / len, true);
    view.setFloat32(offset + 8, nz / len, true);
    let q = offset + 12;
    for (const v of [a, b, c]) {
      view.setFloat32(q, pos[v], true);
      view.setFloat32(q + 4, pos[v + 1], true);
      view.setFloat32(q + 8, pos[v + 2], true);
      q += 12;
    }
    view.setUint16(q, 0, true);
    offset += 50;
  }
  return new Uint8Array(buf);
}
