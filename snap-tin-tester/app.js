import {
  APP_NAME,
  APP_VERSION,
  DEFAULT_PARAMS,
  PROMPT,
  SLIDERS,
  derive,
  markedRecord,
  mergeParams,
} from "./geometry.js";
import { TinPreview } from "./preview.js";
import { buildTin, buildTinStl, downloadArrayBuffer, stlTriangleCount } from "./cad.js";
import { installUndo } from "../shared/undo-history.js";
import { pairSlidersWithNumbers } from "../shared/slider-numbers.js";
import {
  lastSettings,
  rememberExport,
  rememberSettings,
  rememberVisit,
  wantsRestore,
} from "../shared/library-activity.js";
import { makeSameParams, mountDesignerSaves } from "../shared/designer-saves.js";

const APP_ID = "snap-tin-tester";
const LOG_KEY = "mathoose.public-playground.snap-tin-tester.export-log";
const $ = (id) => document.getElementById(id);
const pageSearch = new URLSearchParams(location.search);
const skipLibrary = pageSearch.has("capture") || pageSearch.has("shot");

let params = mergeParams(!skipLibrary && wantsRestore() ? lastSettings(APP_ID) || {} : {});
let preview;
let rebuildTimer = 0;
let rebuildGen = 0;
let savesUi;

function fmtValue(key, n) {
  const step = SLIDERS.find((s) => s.key === key)?.step ?? 0.1;
  const digits = step >= 1 ? 0 : step < 0.1 ? 2 : 1;
  const unit = SLIDERS.find((s) => s.key === key)?.unit || "";
  return `${Number(n).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
}

function writeParams(p) {
  params = mergeParams(p);
  for (const spec of SLIDERS) {
    const el = $(spec.key);
    const out = $(`${spec.key}-out`);
    if (el) {
      el.min = String(spec.min);
      el.max = String(spec.max);
      el.step = String(spec.step);
      el.dataset.unit = spec.unit;
      el.value = String(params[spec.key]);
    }
    if (out) out.textContent = fmtValue(spec.key, params[spec.key]);
  }
  savesUi?.renderList();
  paintMarked();
}

function setStatus(text, kind = "") {
  const el = $("status");
  if (!el) return;
  el.textContent = text;
  el.dataset.kind = kind;
}

function paintMarked() {
  const marked = markedRecord(params);
  const el = $("marked-now");
  if (el) el.textContent = marked.lines.join("   ·   ");
}

function readLog() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function paintLog() {
  const list = $("download-log");
  if (!list) return;
  const entries = readLog();
  list.replaceChildren();
  if (!entries.length) {
    const li = document.createElement("li");
    li.textContent = "No downloads yet on this browser.";
    list.append(li);
    return;
  }
  for (const entry of entries) {
    const li = document.createElement("li");
    let when = entry.at || "";
    try {
      when = new Date(entry.at).toLocaleString("en-US", {
        timeZone: "America/New_York",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    } catch {
      /* keep the raw stamp */
    }
    const lines = entry.marked?.lines?.join(" · ") || "";
    li.textContent = `${when} ET — ${entry.filename} — ${lines}`;
    list.append(li);
  }
}

function renderReadout(result) {
  const d = result?.d || derive(params);
  const el = $("readout");
  if (!el) return;
  const grams = result ? ((result.volume / 1000) * 1.24).toFixed(1) : "—";
  el.innerHTML = `
    Lip round <b>${d.rb.toFixed(2)} mm</b> radius on a <b>${d.p.thick.toFixed(2)} mm</b> flange,
    <b>${d.back.toFixed(2)} mm</b> back<br />
    Skirt clears the lip by <b>${d.dist.toFixed(2)} mm</b> · taper <b>${d.p.taper}°</b><br />
    Hinge <b>${d.p.hingeT.toFixed(2)} mm</b> thick, <b>${d.hingeL.toFixed(1)} mm</b> bridge<br />
    PLA ~<b>${grams} g</b>
  `;
}

async function rebuild() {
  const gen = ++rebuildGen;
  setStatus("Updating…");
  try {
    const result = await buildTin(params, "preview");
    if (gen !== rebuildGen) return;
    preview.update(result);
    renderReadout(result);
    setStatus("Live");
  } catch (err) {
    console.error(err);
    setStatus(String(err.message || err), "err");
  }
}

function scheduleRebuild() {
  renderReadout();
  window.clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(() => rebuild(), 40);
}

function bindHeaderSaves() {
  const anchor = document.querySelector("header .header-saves");
  if (!anchor) return;
  const keys = SLIDERS.map((s) => s.key);
  savesUi = mountDesignerSaves({
    appId: APP_ID,
    anchor,
    mergeParams,
    sameParams: makeSameParams(mergeParams, keys),
    getParams: () => params,
    setParams: (p) => {
      writeParams(p);
      scheduleRebuild();
    },
  });
}

function rememberDownload(filename) {
  const entry = {
    at: new Date().toISOString(),
    filename,
    prompt: PROMPT,
    marked: markedRecord(params),
  };
  try {
    const next = [entry, ...readLog()].slice(0, 40);
    localStorage.setItem(LOG_KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  paintLog();
}

async function downloadStl() {
  setStatus("Building STL…");
  try {
    const { stl, volume } = await buildTinStl(params);
    const grams = ((volume / 1000) * 1.24).toFixed(1);
    const filename = "snap-tin-tester.stl";
    downloadArrayBuffer(filename, stl);
    if (!skipLibrary) {
      rememberSettings(APP_ID, params);
      rememberExport(APP_ID, { filename, params });
    }
    rememberDownload(filename);
    setStatus(`STL · ${stlTriangleCount(stl)} tris · ~${grams} g PLA`);
  } catch (err) {
    console.error(err);
    setStatus(String(err.message || err), "err");
  }
}

function bind() {
  writeParams(params);
  for (const { key } of SLIDERS) {
    const el = $(key);
    if (!el) continue;
    el.addEventListener("input", () => {
      params = mergeParams({ ...params, [key]: Number(el.value) });
      writeParams(params);
      scheduleRebuild();
    });
  }
  $("reset")?.addEventListener("click", () => {
    writeParams(DEFAULT_PARAMS);
    preview.fitted = false;
    scheduleRebuild();
  });
  $("resetView")?.addEventListener("click", () => {
    preview.fitted = false;
    preview.setNamedView("iso");
    markView("iso");
  });
  document.querySelectorAll("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const name = btn.getAttribute("data-view");
      preview.setNamedView(name);
      markView(name);
    });
  });
  $("download")?.addEventListener("click", () => downloadStl());
  $("copy-log")?.addEventListener("click", async () => {
    const marked = markedRecord(params);
    const text = [
      "Prompt",
      PROMPT,
      "",
      "Numbers marked on the test piece",
      marked.lines.join("\n"),
      "",
      "Download log",
      ...readLog().map((entry) => `${entry.at}  ${entry.filename}  ${(entry.marked?.lines || []).join(" | ")}`),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied the test export log");
    } catch {
      setStatus("Could not copy from this browser", "err");
    }
  });
}

function markView(name) {
  document.querySelectorAll("[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-view") === name);
  });
}

const versionEl = $("app-version");
if (versionEl) versionEl.textContent = `${APP_NAME} v${APP_VERSION}`;
const promptEl = $("prompt-text");
if (promptEl) promptEl.textContent = PROMPT;

preview = new TinPreview({ canvas: $("view") });
bind();
paintLog();
if (!skipLibrary) rememberVisit(APP_ID);
pairSlidersWithNumbers(document.querySelector(".panel"));
bindHeaderSaves();
installUndo({
  panel: document.querySelector(".panel"),
  read: () => params,
  apply: (snapshot) => {
    writeParams(snapshot);
    scheduleRebuild();
  },
});
setStatus("Loading CAD…");

const shot = pageSearch.get("shot");
if (shot) document.body.classList.add("capture");

rebuild()
  .then(() => {
    if (shot) {
      preview.setNamedView(shot);
      markView(shot);
    }
  })
  .catch((err) => setStatus(String(err.message || err), "err"));
