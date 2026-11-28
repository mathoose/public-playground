import { DEFAULT_PARAMS, KINDS, mergeParams, threadProfile } from "./geometry.js";
import { buildTester, measureClearance, measureSlideFit, shellCounts, buildMarkedTester } from "./stl.js";

function bbox(mesh) {
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  const p = mesh.vertProperties;
  const stride = mesh.numProp || 3;
  for (let i = 0; i < p.length; i += stride) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[i + k]);
      max[k] = Math.max(max[k], p[i + k]);
    }
  }
  return { min, max };
}

const profile = threadProfile(3);
if (profile.rootWidth >= 3) throw new Error(`thread root ${profile.rootWidth} does not fit a 3 mm pitch`);
if (Math.abs(profile.pitch - 3) > 1e-6) throw new Error("default pitch is not 3");

for (const kind of KINDS) {
  const params = mergeParams({ ...DEFAULT_PARAMS, kind: kind.id });
  const built = await buildTester(params, { quality: "preview" });
  const box = bbox(built.mesh);
  const size = box.max.map((v, i) => v - box.min[i]);
  console.log(
    kind.id,
    "vol",
    built.volume.toFixed(0),
    "mm",
    size.map((v) => v.toFixed(1)).join("×"),
    "z0",
    box.min[2].toFixed(2),
    "lid",
    built.lidMesh ? "yes" : "one-piece"
  );
  if (!(built.volume > 50)) throw new Error(`${kind.id} volume too small`);
  if (box.min[2] < -0.05) throw new Error(`${kind.id} goes below the bed`);
  if (size[0] > 120 || size[1] > 80 || size[2] > 40) throw new Error(`${kind.id} is too big: ${size}`);
}

for (const kind of ["screw", "bayonet"]) {
  const fit = await measureClearance(kind);
  console.log(kind, "clearance", JSON.stringify(fit.samples));
  for (const sample of fit.samples) {
    if (sample.intersection > 0.5) {
      throw new Error(`${kind} binds at turn ${sample.turn}: ${sample.intersection.toFixed(2)} mm³`);
    }
    if (!(sample.minGap > 0.1)) throw new Error(`${kind} clearance at turn ${sample.turn} is ${sample.minGap}`);
  }
}

const shells = await shellCounts();
console.log("shells", shells);
if (shells.flip !== 1) throw new Error("flip-top hinge is not one piece");
for (const kind of ["screw", "snap", "bayonet", "slide"]) {
  if (shells[kind] !== 2) throw new Error(`${kind} should be two pieces in one print, got ${shells[kind]}`);
}

const slide = await measureSlideFit();
console.log("slide fit", slide.intersection.toFixed(2), "gap", slide.minGap, slide.slide);
if (slide.intersection > 2) throw new Error(`sliding lid hits the box by ${slide.intersection.toFixed(2)} mm³`);
if (!(slide.slide.halfWide > slide.slide.railIn + 0.4)) throw new Error("sliding lid is not trapped in the groove");

const marked = await buildMarkedTester(mergeParams({ kind: "screw" }), "3 0.4");
console.log("marked", marked.volume.toFixed(0), "stl", marked.stl.byteLength);
if (!(marked.volume > 50)) throw new Error("marked test is empty");
console.log("ok");
