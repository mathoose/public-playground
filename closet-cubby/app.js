import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { APP_VERSION, buildCubby, describe, meshOf, normalize, stlBytes } from "./geometry.js";
import { installUndo } from "../shared/undo-history.js";
import { pairSlidersWithNumbers } from "../shared/slider-numbers.js";
import { lastSettings, rememberExport, rememberSettings, rememberVisit, wantsRestore } from "../shared/library-activity.js";

const APP_ID = "closet-cubby";
const KEYS = ["width", "depth", "height", "wire", "wall", "hex", "hooks"];
const MANIFOLD_JS = "https://cdn.jsdelivr.net/npm/manifold-3d@3.5.5/manifold.js";
const MANIFOLD_WASM = "https://cdn.jsdelivr.net/npm/manifold-3d@3.5.5/manifold.wasm";

const canvas = document.getElementById("view");
const summary = document.getElementById("summary");
const status = document.getElementById("status");
const exportButton = document.getElementById("export");
const panel = document.getElementById("panel");

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color("#ebe4d8");
scene.add(new THREE.HemisphereLight("#fff7ea", "#c8b8a2", 1.15));
const sun = new THREE.DirectionalLight("#ffffff", 1.35);
sun.position.set(80, 160, 90);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(35, 1, 1, 4000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
const group = new THREE.Group();
group.rotation.x = -Math.PI / 2;
scene.add(group);

const binMat = new THREE.MeshStandardMaterial({ color: "#f7f4ef", roughness: 0.72, metalness: 0 });
const rodMat = new THREE.MeshStandardMaterial({ color: "#8d8882", roughness: 0.45, metalness: 0.35 });
let binMesh = null;
let rodMesh = null;
let ready = null;
let timer = 0;
let building = false;
let queued = false;

function read() {
  const raw = {};
  for (const key of KEYS) raw[key] = document.getElementById(key).value;
  return normalize(raw);
}

function write(values) {
  const next = normalize(values);
  for (const key of KEYS) {
    const el = document.getElementById(key);
    if (String(el.value) !== String(next[key])) el.value = String(next[key]);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, rect.width);
  const height = Math.max(1, rect.height);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function showMesh(pos, idx, info) {
  if (binMesh) {
    group.remove(binMesh);
    binMesh.geometry.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setIndex(Array.from(idx));
  geo.computeVertexNormals();
  binMesh = new THREE.Mesh(geo, binMat);
  group.add(binMesh);

  if (rodMesh) {
    group.remove(rodMesh);
    rodMesh.geometry.dispose();
  }
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(info.wire / 2, info.wire / 2, info.width * 0.98, 28),
    rodMat
  );
  rod.rotation.z = Math.PI / 2;
  rod.position.set(info.width / 2, 3.2 + info.slot / 2, info.height + info.wire / 2);
  rodMesh = rod;
  group.add(rod);

  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const dist = Math.max(size.x, size.y, size.z) * 1.85;
  camera.position.set(center.x + dist * 0.85, center.y + dist * 0.42, center.z + dist * 0.95);
  controls.target.copy(center);
  controls.update();
}

async function loadManifold() {
  const mod = await import(/* @vite-ignore */ MANIFOLD_JS);
  const factory = mod.default || mod;
  const wasm = await factory({
    locateFile: (path) => (path.endsWith(".wasm") ? MANIFOLD_WASM : path),
  });
  wasm.setup();
  return wasm;
}

const wasmReady = loadManifold();

async function rebuild() {
  if (building) {
    queued = true;
    return;
  }
  building = true;
  exportButton.disabled = true;
  const params = read();
  const info = describe(params);
  summary.textContent = info.summary;
  status.textContent = "Building the bin…";
  try {
    const wasm = await wasmReady;
    const solid = buildCubby(wasm, params);
    const mesh = meshOf(solid);
    solid.delete();
    const bytes = stlBytes(mesh, "ClosetCubby");
    ready = { bytes, params, info };
    showMesh(mesh.pos, mesh.idx, info);
    const grams = Math.round((bytes.byteLength - 84) / 50);
    status.textContent = `${grams.toLocaleString()} triangles. The gray bar is the rod, not part of the print.`;
    exportButton.disabled = false;
  } catch (error) {
    ready = null;
    status.textContent = "Could not build that size. Try a larger bin.";
    console.error(error);
  } finally {
    building = false;
    if (queued) {
      queued = false;
      rebuild();
    }
  }
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(rebuild, 120);
}

function filename(params) {
  return `ClosetCubby_${params.width}x${params.depth}x${params.height}.stl`;
}

exportButton.addEventListener("click", () => {
  if (!ready) return;
  const name = filename(ready.params);
  const blob = new Blob([ready.bytes], { type: "model/stl" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  rememberSettings(APP_ID, ready.params);
  rememberExport(APP_ID, { filename: name, params: ready.params });
});

panel.addEventListener("input", (event) => {
  if (event.target instanceof HTMLInputElement && event.target.type === "range") schedule();
});

pairSlidersWithNumbers(panel);
installUndo({ panel, read, apply: write });

const query = new URLSearchParams(location.search);
if (!query.has("capture") && !query.has("shot")) rememberVisit(APP_ID);
if (wantsRestore()) {
  const saved = lastSettings(APP_ID);
  if (saved) write(saved);
}

document.querySelector("footer").textContent = `Closet cubby v${APP_VERSION}`;
resize();
addEventListener("resize", resize);
rebuild();

(function frame() {
  requestAnimationFrame(frame);
  controls.update();
  renderer.render(scene, camera);
})();
