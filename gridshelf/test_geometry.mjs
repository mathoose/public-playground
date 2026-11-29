import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Module from "manifold-3d";
import { FITS, LEG_TYPES, P, makeGeometry, meshOf, printedLen, stlBytes } from "./geometry.js";

const here = dirname(fileURLToPath(import.meta.url));
const wasm = await Module();
wasm.setup();
const G = makeGeometry(wasm);

function bboxFromMesh(me) {
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < me.pos.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], me.pos[i + k]);
      max[k] = Math.max(max[k], me.pos[i + k]);
    }
  }
  return { min, max };
}

function parseBinaryStl(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const triCount = view.getUint32(80, true);
  const pos = new Float32Array(triCount * 9);
  let o = 84;
  let i = 0;
  for (let t = 0; t < triCount; t++) {
    o += 12;
    for (let k = 0; k < 9; k++) {
      pos[i++] = view.getFloat32(o, true);
      o += 4;
    }
    o += 2;
  }
  return { pos, tris: triCount };
}

function bboxFromStl(pos) {
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], pos[i + k]);
      max[k] = Math.max(max[k], pos[i + k]);
    }
  }
  return { min, max };
}

function approxEqual(a, b, tol) {
  return Math.abs(a - b) <= tol;
}

function checkBounds(label, got, expect, tol = 0.05) {
  for (let i = 0; i < 3; i++) {
    if (!approxEqual(got.min[i], expect.min[i], tol) || !approxEqual(got.max[i], expect.max[i], tol)) {
      throw new Error(
        `${label} bounds mismatch: got [${got.min}]..[${got.max}] expected [${expect.min}]..[${expect.max}]`
      );
    }
  }
}

function checkSolid(label, solid, ref) {
  const vol = solid.volume();
  const me = meshOf(solid);
  const box = bboxFromMesh(me);
  console.log(label, "vol", vol.toFixed(1), "tris", me.idx.length / 3, "box", box);
  if (!approxEqual(vol, ref.mm3, 1.0)) throw new Error(`${label} volume ${vol} != ${ref.mm3}`);
  checkBounds(label, box, ref.bounds);
  return me;
}

const REF = {
  shelf_10x6: { mm3: 160198.1, bounds: { min: [0, 0, 0], max: [200, 120, 12.7] } },
  leg_100: { mm3: 33320.3, bounds: { min: [0, 0, 0], max: [112, 18, 18] } },
  leg_base_100: { mm3: 32278.8, bounds: { min: [0, 0, 0], max: [106, 18, 18] } },
  plate_fit_test: { mm3: 48567.9, bounds: { min: [0, 0, 0], max: [100, 146, 18] } },
};

if (printedLen(100, "standard") !== 112) throw new Error("standard printed length");
if (printedLen(100, "base") !== 106) throw new Error("base printed length");
if (!LEG_TYPES.some((t) => t.id === "base") || !LEG_TYPES.some((t) => t.id === "base_corner")) {
  throw new Error("LEG_TYPES missing base variants");
}

const shelfMe = checkSolid("shelf_10x6", G.panel(10, 6), REF.shelf_10x6);
const legMe = checkSolid("leg_100", G.lying(G.legForType(100, P.FIT.medium, "standard")), REF.leg_100);
const baseMe = checkSolid("leg_base_100", G.lying(G.legForType(100, P.FIT.medium, "base")), REF.leg_base_100);
const fitMe = checkSolid("plate_fit_test", G.fitPlate(), REF.plate_fit_test);

for (const [name, me] of [
  ["shelf_10x6.stl", shelfMe],
  ["leg_100.stl", legMe],
  ["leg_base_100.stl", baseMe],
  ["plate_fit_test.stl", fitMe],
]) {
  const attached = parseBinaryStl(readFileSync(join(here, "STL", name)));
  const gen = parseBinaryStl(stlBytes(me));
  checkBounds(`attached ${name}`, bboxFromStl(attached.pos), REF[name.replace(".stl", "")].bounds);
  checkBounds(`generated ${name}`, bboxFromStl(gen.pos), REF[name.replace(".stl", "")].bounds);
  console.log(name, "attached tris", attached.tris, "generated", gen.tris);
}

for (const f of FITS) {
  const peg = G.lyingLabel(G.fitSample(f.label, f.delta));
  console.log("fit peg", f.label, peg.volume().toFixed(1));
}

console.log("ok");
