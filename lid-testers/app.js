import {
  APP_NAME,
  APP_VERSION,
  APP_VERSION_TAG,
  DEFAULT_PARAMS,
  KINDS,
  SLIDERS,
  derive,
  kindInfo,
  mergeParams,
  testFields,
  warnings,
} from "./geometry.js";
import { LidPreview } from "./preview.js";
import { buildMarkedTester, buildRow, buildTester, buildTesterStl, downloadArrayBuffer, stlTriangleCount } from "./stl.js";
import { installUndo } from "../shared/undo-history.js";
import { pairSlidersWithNumbers } from "../shared/slider-numbers.js";
import { lastSettings, rememberExport, rememberSettings, rememberVisit, wantsRestore } from "../shared/library-activity.js";
import { wireHeaderSaves } from "../shared/wire-designer.js";
import { mountTestExport } from "../shared/test-export.js";

const APP_ID = "lid-testers";
const SLIDER_KEYS = ["kind", ...SLIDERS.map((spec) => spec.key)];
const $ = (id) => document.getElementById(id);

function skipLibrary() {
  const query = new URLSearchParams(location.search);
  return query.has("capture") || query.has("shot");
}

function startingParams() {
  if (skipLibrary() || !wantsRestore()) return mergeParams(DEFAULT_PARAMS);
  return mergeParams(lastSettings(APP_ID) || DEFAULT_PARAMS);
}

let params = mergeParams(DEFAULT_PARAMS);
let preview;
let savesUi;
let rebuildTimer = 0;
let rebuildGen = 0;

function fmtValue(key, value) {
  const spec = SLIDERS.find((item) => item.key === key);
  const digits = spec && spec.step >= 1 ? 0 : String(spec?.step ?? "0.1").split(".")[1]?.length || 1;
  const unit = spec?.unit ? ` ${spec.unit}` : "";
  return `${Number(value).toFixed(digits)}${unit}`;
}

function writeParams(next) {
  params = mergeParams(next);
  for (const spec of SLIDERS) {
    const el = $(spec.key);
    const out = $(`${spec.key}-out`);
    const row = document.querySelector(`[data-slider="${spec.key}"]`);
    if (el) {
      el.min = String(spec.min);
      el.max = String(spec.max);
      el.step = String(spec.step);
      el.dataset.unit = spec.unit;
      el.value = String(params[spec.key]);
    }
    if (out) out.textContent = fmtValue(spec.key, params[spec.key]);
    if (row) row.hidden = !spec.kinds.includes(params.kind);
  }
  document.querySelectorAll("[data-kind]").forEach((button) => {
    button.classList.toggle("active", button.getAttribute("data-kind") === params.kind);
  });
  const info = kindInfo(params.kind);
  const blurb = $("blurb");
  if (blurb) blurb.textContent = info.blurb;
  const print = $("print");
  if (print) print.textContent = info.print;
  const download = $("download");
  if (download) download.textContent = `Download ${info.label} STL`;
  savesUi?.renderList();
}

function setStatus(text, kind = "") {
  const el = $("status");
  if (!el) return;
  el.textContent = text;
  el.dataset.kind = kind;
}

function renderReadout(result) {
  const notes = warnings(params);
  const warnEl = $("warnings");
  if (warnEl) warnEl.innerHTML = notes.map((note) => `<p class="warn">${note}</p>`).join("");
  const el = $("readout");
  if (!el) return;
  const d = derive(params);
  const grams = result ? ((result.volume / 1000) * 1.24).toFixed(1) : "—";
  const info = kindInfo(params.kind);
  let detail = "";
  if (params.kind === "screw") {
    detail = `Pitch <b>${d.p.pitch.toFixed(1)} mm</b>, gap <b>${d.p.gap.toFixed(2)} mm</b>. Three turns on a short jar neck.`;
  } else if (params.kind === "flip") {
    detail = `Hinge <b>${d.p.hinge.toFixed(2)} mm</b> thick, printed as a bridge.`;
  } else if (params.kind === "snap") {
    detail = `The wedges stick out <b>${d.p.bite.toFixed(2)} mm</b>. Press until they click into the windows.`;
  } else if (params.kind === "bayonet") {
    detail = `Quarter-turn ramps, gap <b>${d.p.bayonetGap.toFixed(2)} mm</b>. Push on, then turn until it stops.`;
  } else {
    detail = `Groove clearance <b>${d.p.groove.toFixed(2)} mm</b>. The lid is wider than the top opening, so it stays in the grooves.`;
  }
  el.innerHTML = `<b>${info.label}.</b> ${detail}<br />About <b>${grams} g</b> of PLA.`;
}

async function rebuild() {
  const gen = ++rebuildGen;
  const shot = new URLSearchParams(location.search).get("shot") || new URLSearchParams(location.search).get("capture");
  if (shot) document.body.classList.add("capture");
  setStatus("Updating…");
  try {
    if (shot === "all") {
      const meshes = await buildRow(KINDS.map((kind) => mergeParams({ ...params, kind: kind.id })), "preview");
      if (gen !== rebuildGen) return;
      preview.update(meshes);
      preview.setNamedView("iso");
      setStatus("All five testers");
      document.body.dataset.ready = "1";
      return;
    }
    const result = await buildTester(params, { quality: "preview" });
    if (gen !== rebuildGen) return;
    const meshes = [result.baseMesh, result.lidMesh].filter(Boolean);
    preview.update(meshes);
    renderReadout(result);
    setStatus("Live");
    document.body.dataset.ready = "1";
  } catch (err) {
    console.error(err);
    setStatus(String(err.message || err), "err");
  }
}

function scheduleRebuild() {
  renderReadout(null);
  window.clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(rebuild, 40);
}

function noteDownload(filename) {
  rememberSettings(APP_ID, params);
  rememberExport(APP_ID, { filename, params });
}

async function downloadStl() {
  setStatus("Building STL…");
  try {
    const built = await buildTesterStl(params);
    const info = kindInfo(params.kind);
    const filename = `${info.file}-${APP_VERSION_TAG}.stl`;
    downloadArrayBuffer(filename, built.stl);
    noteDownload(filename);
    const grams = ((built.volume / 1000) * 1.24).toFixed(1);
    setStatus(`STL · ${stlTriangleCount(built.stl)} tris · ~${grams} g PLA`);
  } catch (err) {
    console.error(err);
    setStatus(String(err.message || err), "err");
  }
}

function mountTests() {
  for (const id of ["dlTest", "testLog", "testStatus", "testPrompt"]) $(id)?.remove();
  const info = kindInfo(params.kind);
  mountTestExport({
    appId: APP_ID,
    actions: $("downloads"),
    buttonLabel: "Test export",
    title: `${info.label} test`,
    fields: testFields(params.kind),
    getParams: () => params,
    setParams: (next) => {
      writeParams(next);
      scheduleRebuild();
    },
    build: (next, label) => buildMarkedTester(next, label),
    fileStem: info.file,
  });
}

function bind() {
  writeParams(startingParams());
  for (const spec of SLIDERS) {
    $(spec.key)?.addEventListener("input", () => {
      params = mergeParams({ ...params, [spec.key]: Number($(spec.key).value) });
      writeParams(params);
      scheduleRebuild();
    });
  }
  document.querySelectorAll("[data-kind]").forEach((button) => {
    button.addEventListener("click", () => {
      params = mergeParams({ ...params, kind: button.getAttribute("data-kind") });
      writeParams(params);
      preview.fitted = false;
      mountTests();
      scheduleRebuild();
    });
  });
  $("reset")?.addEventListener("click", () => {
    params = mergeParams(DEFAULT_PARAMS);
    writeParams(params);
    preview.fitted = false;
    mountTests();
    scheduleRebuild();
  });
  $("resetView")?.addEventListener("click", () => preview.fit());
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll("[data-view]").forEach((other) => other.classList.toggle("active", other === button));
      preview.setNamedView(button.getAttribute("data-view"));
    });
  });
  $("download")?.addEventListener("click", () => downloadStl());
}

const versionEl = $("app-version");
if (versionEl) versionEl.textContent = `${APP_NAME} v${APP_VERSION}`;
const headerVersion = $("header-version");
if (headerVersion) headerVersion.textContent = `v${APP_VERSION}`;

preview = new LidPreview({ canvas: $("view") });
savesUi = wireHeaderSaves({
  appId: APP_ID,
  mergeParams,
  sliderKeys: SLIDER_KEYS,
  getParams: () => params,
  setParams: (next) => {
    const kindChanged = mergeParams(next).kind !== params.kind;
    writeParams(next);
    if (kindChanged) {
      preview.fitted = false;
      mountTests();
    }
    scheduleRebuild();
  },
});
bind();
mountTests();
if (!skipLibrary()) rememberVisit(APP_ID);
pairSlidersWithNumbers(document.querySelector(".panel"));
installUndo({
  panel: document.querySelector(".panel"),
  read: () => params,
  apply: (snapshot) => {
    const kindChanged = mergeParams(snapshot).kind !== params.kind;
    writeParams(snapshot);
    if (kindChanged) {
      preview.fitted = false;
      mountTests();
    }
    scheduleRebuild();
  },
});
rebuild();
