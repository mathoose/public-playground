import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Module from "manifold-3d";
import { FITS, P, makeGeometry, meshOf, stlBytes } from "./geometry.js";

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

// Reference volumes / bounds from gridshelf_v4 info.json
const REF = {
  shelf_10x6: { mm3: 160258.5, bounds: { min: [0, 0, 0], max: [200, 120, 12.7] } },
  leg_100: { mm3: 33320.3, bounds: { min: [0, 0, 0], max: [112, 18, 18] } },
};

const shelfSolid = G.panel(10, 6);
const shelfVol = shelfSolid.volume();
const shelfMe = meshOf(shelfSolid);
const shelfBox = bboxFromMesh(shelfMe);
console.log("shelf_10x6 vol", shelfVol.toFixed(1), "tris", shelfMe.idx.length / 3, "box", shelfBox);

if (!approxEqual(shelfVol, REF.shelf_10x6.mm3, 1.0)) {
  throw new Error(`shelf_10x6 volume ${shelfVol} != ${REF.shelf_10x6.mm3}`);
}
checkBounds("shelf_10x6", shelfBox, REF.shelf_10x6.bounds);

const legSolid = G.lying(G.leg(100, P.FIT.medium));
const legVol = legSolid.volume();
const legMe = meshOf(legSolid);
const legBox = bboxFromMesh(legMe);
console.log("leg_100 vol", legVol.toFixed(1), "tris", legMe.idx.length / 3, "box", legBox);

if (!approxEqual(legVol, REF.leg_100.mm3, 1.0)) {
  throw new Error(`leg_100 volume ${legVol} != ${REF.leg_100.mm3}`);
}
checkBounds("leg_100", legBox, REF.leg_100.bounds);

// Compare exported STL bytes against attached package STLs (bounds)
const attachedShelf = parseBinaryStl(readFileSync(join(here, "STL/shelf_10x6.stl")));
const attachedLeg = parseBinaryStl(readFileSync(join(here, "STL/leg_100.stl")));
const genShelf = parseBinaryStl(stlBytes(shelfMe));
const genLeg = parseBinaryStl(stlBytes(legMe));

checkBounds("attached shelf_10x6", bboxFromStl(attachedShelf.pos), REF.shelf_10x6.bounds);
checkBounds("attached leg_100", bboxFromStl(attachedLeg.pos), REF.leg_100.bounds);
checkBounds("generated shelf STL", bboxFromStl(genShelf.pos), REF.shelf_10x6.bounds);
checkBounds("generated leg STL", bboxFromStl(genLeg.pos), REF.leg_100.bounds);

console.log("attached shelf tris", attachedShelf.tris, "generated", genShelf.tris);
console.log("attached leg tris", attachedLeg.tris, "generated", genLeg.tris);

const fit = G.fitPlate();
console.log("fit plate vol", fit.volume().toFixed(1));
for (const f of FITS) {
  const peg = G.lying(G.fitSample(f.label, f.delta));
  console.log("fit peg", f.label, peg.volume().toFixed(1));
}

console.log("ok");
