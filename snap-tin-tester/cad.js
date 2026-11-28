import { derive, bodyProfile, lidContours, markedBoxes } from "./geometry.js";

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
        return Module(inBrowser ? { locateFile: (path) => (path.endsWith(".wasm") ? MANIFOLD_WASM : path) } : {});
      })
      .then((wasm) => {
        wasm.setup();
        return wasm;
      });
  }
  return wasmPromise;
}

function deleteAll(items) {
  for (const item of items) {
    if (item && typeof item.delete === "function") {
      try {
        item.delete();
      } catch {
        /* already freed */
      }
    }
  }
}

function revolve(CrossSection, contours, segs, temps) {
  const cs = new CrossSection(Array.isArray(contours[0][0]) ? contours : [contours]);
  temps.push(cs);
  const m = cs.revolve(segs);
  temps.push(m);
  return m;
}

/** Half a tab (y >= 0), mirrored so the hinge tab is symmetric. */
function symmetricTab(Manifold, box, temps) {
  const mirrored = box.mirror([0, 1, 0]);
  temps.push(mirrored);
  const both = Manifold.union([box, mirrored]);
  temps.push(both);
  return both;
}

function halfBox(Manifold, x0, x1, y1, z0, z1, temps) {
  const box = Manifold.cube([x1 - x0, y1 + 0.04, z1 - z0], false).translate([x0, -0.02, z0]);
  temps.push(box);
  return symmetricTab(Manifold, box, temps);
}

function fingerPull(Manifold, d, segs, temps) {
  const radius = d.pullW / 2;
  const archH = Math.min(radius, d.pullH);
  const rectH = Math.max(0, d.pullH - archH);
  const zBot = d.zPullBot;
  const x0 = -(d.Ro + 3);
  const depth = d.Ro + 3 - (d.Ri - 1.2);
  const cyl = Manifold.cylinder(depth, radius, radius, Math.max(24, segs / 2), false)
    .rotate([0, 90, 0])
    .translate([x0, 0, zBot + rectH]);
  temps.push(cyl);
  const keep = Manifold.cube([depth + 2, d.pullW + 4, archH + 0.5], false).translate([
    x0 - 1,
    -(d.pullW / 2 + 2),
    zBot + rectH - 0.02,
  ]);
  temps.push(keep);
  let shape = cyl.intersect(keep);
  temps.push(shape);
  if (rectH > 0.15) {
    const rect = Manifold.cube([depth, d.pullW, rectH + 0.05], false).translate([x0, -d.pullW / 2, zBot]);
    temps.push(rect);
    shape = Manifold.union([shape, rect]);
    temps.push(shape);
  }
  return shape;
}

function numberCuts(Manifold, d, temps) {
  const { boxes } = markedBoxes(d);
  const depth = 0.7;
  const z0 = d.floor - depth;
  const parts = boxes.map((b) => {
    const box = Manifold.cube([b.w, b.h, depth + 0.12], false).translate([b.x, b.y, z0]);
    temps.push(box);
    return box;
  });
  if (!parts.length) return null;
  const cut = Manifold.union(parts);
  temps.push(cut);
  return cut;
}

/** Drop the hook on the hinge side so the tab can fold without the bead fighting it. */
function hookGap(Manifold, d, temps) {
  const x1 = d.lidCx - (d.noseRrad - d.noseR - 0.35);
  const x0 = d.lidCx - d.Rlo - 0.2;
  const box = Manifold.cube([x1 - x0, d.p.hingeW + 2, d.noseR * 2 + d.p.thick + 1], false).translate([
    x0,
    -(d.p.hingeW / 2 + 1),
    d.H + 0.08,
  ]);
  temps.push(box);
  return box;
}

export async function buildTinSolid(wasm, raw, temps, quality = "preview") {
  const { Manifold, CrossSection } = wasm;
  const d = derive(raw);
  const segs = quality === "export" ? 112 : 64;
  const body = revolve(CrossSection, bodyProfile(d), segs, temps);
  const lid = revolve(CrossSection, lidContours(d), segs, temps).translate([d.lidCx, 0, 0]);
  temps.push(lid);

  const gap = hookGap(Manifold, d, temps);
  const lidCut = lid.subtract(gap);
  temps.push(lidCut);

  const bodyTab = halfBox(Manifold, d.Ro - 0.55, d.Ro + d.Tb, d.p.hingeW / 2, 0, d.H, temps);
  const lidNear = d.lidCx - d.Rlo;
  const lidTab = halfBox(Manifold, lidNear - d.Tl, lidNear + 0.55, d.p.hingeW / 2, 0, d.H, temps);
  const hingeX0 = d.Ro + d.Tb - 0.25;
  const hingeX1 = lidNear - d.Tl + 0.25;
  const hinge = halfBox(Manifold, hingeX0, hingeX1, d.p.hingeW / 2, d.H - d.p.hingeT, d.H, temps);

  let solid = Manifold.union([body, bodyTab, hinge, lidTab, lidCut]);
  temps.push(solid);

  const pull = fingerPull(Manifold, d, segs, temps);
  solid = solid.subtract(pull);
  temps.push(solid);

  const cuts = numberCuts(Manifold, d, temps);
  if (cuts) {
    solid = solid.subtract(cuts);
    temps.push(solid);
  }
  return { solid, d };
}

export async function buildTin(raw, quality = "preview") {
  const wasm = await loadManifold();
  const temps = [];
  try {
    const { solid, d } = await buildTinSolid(wasm, raw, temps, quality);
    const status = solid.status();
    if (status && status !== "NoError") throw new Error(`Snap tin manifold: ${status}`);
    const parts = solid.decompose();
    temps.push(...parts);
    if (parts.length !== 1) throw new Error(`Snap tin is ${parts.length} pieces; the hinge did not join.`);
    const mesh = solid.getMesh();
    const box = solid.boundingBox();
    return {
      d,
      mesh,
      volume: solid.volume(),
      genus: solid.genus(),
      tris: mesh.triVerts.length / 3,
      box,
    };
  } finally {
    deleteAll(temps);
  }
}

export function meshToStl(mesh, name = "snap-tin-tester") {
  const { vertProperties, triVerts, numProp } = mesh;
  const stride = numProp || 3;
  const triCount = triVerts.length / 3;
  const buf = new ArrayBuffer(84 + triCount * 50);
  const header = new Uint8Array(buf, 0, 80);
  const label = name.slice(0, 79);
  for (let i = 0; i < label.length; i++) header[i] = label.charCodeAt(i);
  const view = new DataView(buf);
  view.setUint32(80, triCount, true);
  let o = 84;
  for (let t = 0; t < triCount; t++) {
    const v = [0, 1, 2].map((k) => triVerts[t * 3 + k] * stride);
    const [a, b, c] = v.map((i) => [vertProperties[i], vertProperties[i + 1], vertProperties[i + 2]]);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nx = e1[1] * e2[2] - e1[2] * e2[1];
    const ny = e1[2] * e2[0] - e1[0] * e2[2];
    const nz = e1[0] * e2[1] - e1[1] * e2[0];
    const nl = Math.hypot(nx, ny, nz) || 1;
    view.setFloat32(o, nx / nl, true);
    view.setFloat32(o + 4, ny / nl, true);
    view.setFloat32(o + 8, nz / nl, true);
    for (let k = 0; k < 3; k++) {
      const pt = [a, b, c][k];
      view.setFloat32(o + 12 + k * 12, pt[0], true);
      view.setFloat32(o + 16 + k * 12, pt[1], true);
      view.setFloat32(o + 20 + k * 12, pt[2], true);
    }
    view.setUint16(o + 48, 0, true);
    o += 50;
  }
  return buf;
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

export function stlTriangleCount(buffer) {
  if (buffer.byteLength < 84) return 0;
  return new DataView(buffer).getUint32(80, true);
}

export async function buildTinStl(raw) {
  const wasm = await loadManifold();
  const temps = [];
  try {
    const { solid, d } = await buildTinSolid(wasm, raw, temps, "export");
    const status = solid.status();
    if (status && status !== "NoError") throw new Error(`Snap tin manifold: ${status}`);
    const mesh = solid.getMesh();
    return { stl: meshToStl(mesh, "snap-tin-tester"), volume: solid.volume(), mesh, d };
  } finally {
    deleteAll(temps);
  }
}
