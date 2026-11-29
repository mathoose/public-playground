import {
  APP_NAME,
  APP_VERSION,
  DEFAULT_PARAMS,
  ETSY_SHOP_URL,
  FITS,
  HOLE_SIZES,
  LEG_TYPES,
  P,
  isBaseType,
  legType,
  makeGeometry,
  mergeParams,
  meshOf,
  printedLen,
  stlBytes,
} from "./geometry.js";
import { GridShelfPreview } from "./preview.js";
import { downloadBytes, loadManifold } from "./stl.js";
import { installUndo } from "../shared/undo-history.js";
import { pairSlidersWithNumbers } from "../shared/slider-numbers.js";
import { lastSettings, rememberExport, rememberSettings, rememberVisit, wantsRestore } from "../shared/library-activity.js";
import { wireHeaderSaves } from "../shared/wire-designer.js";

const APP_ID = "gridshelf";
const SLIDER_KEYS = ["nx", "ny", "h", "type", "fit", "hole", "qty", "view"];
const JSZIP_CDN = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm";
const $ = (id) => document.getElementById(id);
const MIN_H = 10;
const MAX_H = 240;
const BED = P.BED;
const PEG = P.PEG_LEN;
const T = P.T;
const PITCH = P.PITCH;
const PLATE_N = Math.floor((BED - 19) / P.LEG_PLATE_PITCH) + 1;

function skipLibrary() {
  const q = new URLSearchParams(location.search);
  return q.has("capture") || q.has("shot");
}

function startingParams() {
  if (skipLibrary() || !wantsRestore()) return mergeParams(DEFAULT_PARAMS);
  return mergeParams(lastSettings(APP_ID) || DEFAULT_PARAMS);
}

function noteDownload(filename) {
  rememberSettings(APP_ID, params);
  rememberExport(APP_ID, { filename, params: { ...params } });
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fmt = (v) => String(+(+v).toFixed(2));
const fnum = (v) => String(+(+v).toFixed(1)).replace(".", "p");

let params = startingParams();
let preview;
let savesUi;
let G = null;
let rebuildTimer = 0;
let JSZip = null;
let suggestion = null;
const cache = new Map();

function cached(key, fn) {
  if (!cache.has(key)) {
    if (cache.size > 40) cache.delete(cache.keys().next().value);
    cache.set(key, fn());
  }
  return cache.get(key);
}

function delta() {
  return P.FIT[params.fit];
}
function across() {
  return P.FIT_LABEL[params.fit];
}

function shelfMesh(nx = params.nx, ny = params.ny, hole = params.hole) {
  return cached(`shelf${nx}x${ny}_${(+hole).toFixed(2)}`, () => meshOf(G.panel(nx, ny, hole)));
}
function legUprightMesh() {
  return cached(`legU${params.h}|${params.fit}|${params.type}`, () =>
    meshOf(G.legForType(params.h, delta(), params.type))
  );
}
function legLyingMesh() {
  return cached(`legL${params.h}|${params.fit}|${params.type}`, () =>
    meshOf(G.lying(G.legForType(params.h, delta(), params.type)))
  );
}

function cornerCells(nx, ny) {
  const set = new Map();
  for (const i of [0, nx - 1]) for (const j of [0, ny - 1]) set.set(`${i},${j}`, [i, j]);
  return [...set.values()];
}

function legPositions(nx, ny, qty, typeId) {
  const t = legType(typeId);
  const corners = cornerCells(nx, ny);
  const out = [];
  const cellXY = ([i, j]) => [(i + 0.5) * PITCH, (j + 0.5) * PITCH];
  for (const c of corners) {
    if (out.length < qty) out.push(c);
  }
  if (t.placement !== "corners") {
    while (out.length < qty && out.length < nx * ny) {
      let best = null;
      let bd = -1;
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < ny; j++) {
          if (out.some((o) => o[0] === i && o[1] === j)) continue;
          const [x, y] = cellXY([i, j]);
          let md = 1e9;
          for (const o of out) {
            const [ox, oy] = cellXY(o);
            md = Math.min(md, Math.hypot(x - ox, y - oy));
          }
          const edge = i === 0 || j === 0 || i === nx - 1 || j === ny - 1 ? 0.5 : 0;
          if (md + edge > bd) {
            bd = md + edge;
            best = [i, j];
          }
        }
      }
      if (!best) break;
      out.push(best);
    }
  }
  const W = nx * PITCH;
  const D = ny * PITCH;
  const flushOrient = !!t.geom.cornerFlush;
  return out.map(([i, j]) => {
    const [x, y] = cellXY([i, j]);
    let ang;
    if (flushOrient) {
      const right = i === nx - 1;
      const left = i === 0 && !right;
      const top = j === ny - 1;
      const bottom = j === 0 && !top;
      ang = right && top ? 0 : left && top ? 90 : left && bottom ? 180 : -90;
    } else {
      const dx = W / 2 - x;
      const dy = D / 2 - y;
      ang = Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 0 : 180) : dx >= 0 ? -90 : 90;
    }
    return { x, y, ang };
  });
}

function maxQty() {
  const t = legType(params.type);
  if (t.placement === "corners") return cornerCells(params.nx, params.ny).length;
  return Math.min(12, params.nx * params.ny);
}

function setStatus(text, kind = "") {
  const el = $("status");
  if (!el) return;
  el.innerHTML = text;
  el.dataset.kind = kind;
}

function syncSeg() {
  document.querySelectorAll("#typeseg label, #fitseg label, #holeseg label").forEach((l) => {
    l.classList.toggle("on", !!l.querySelector("input")?.checked);
  });
  document.querySelectorAll(".view-bar .chip").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === params.view);
  });
}

function updateInfo() {
  const W = params.nx * PITCH;
  const D = params.ny * PITCH;
  const legLen = printedLen(params.h, params.type);
  const t = legType(params.type);
  const base = isBaseType(params.type);
  const sizeinfo = $("sizeinfo");
  if (sizeinfo) {
    sizeinfo.innerHTML = `<b>${params.nx} × ${params.ny} cells = ${W} × ${D} mm</b> (${(W / 25.4).toFixed(2)} × ${(D / 25.4).toFixed(2)} in), ${params.nx * params.ny} holes`;
  }
  const lhinfo = $("lhinfo");
  if (lhinfo) {
    lhinfo.innerHTML = base
      ? `${(params.h / 25.4).toFixed(2)} in floor-to-shelf gap · printed length ${fmt(legLen)} mm (height + 6)`
      : `${(params.h / 25.4).toFixed(2)} in clear gap · leg length ${fmt(legLen)} mm · shelf-top to shelf-top pitch ${fmt(params.h + T)} mm`;
  }
  const hnote = $("hnote");
  if (hnote) {
    hnote.innerHTML = base
      ? "Height = clear gap from the cabinet floor to the underside of the first shelf (any value 10–240 mm). A base leg has a flat foot (no peg) on the bottom and a 6 mm peg only on top, so its printed length is height + 6 mm."
      : "Height = clear gap between shelves (any value 10–240 mm). Each leg has a 6 mm peg at both ends, so its printed length is height + 12 mm.";
  }
  const mq = maxQty();
  const qtyEl = $("qty");
  if (qtyEl) qtyEl.max = String(mq);
  const qtyinfo = $("qtyinfo");
  if (qtyinfo) {
    qtyinfo.textContent = t.placement === "corners" ? `max ${mq} (corners)` : `max ${mq}`;
  }
  const plates = Math.ceil(params.qty / PLATE_N);
  const hud = $("hud");
  if (hud) {
    const asm = base
      ? `Assembly: ${params.qty} ${t.readmeName} leg${params.qty > 1 ? "s" : ""} sitting on the floor, first shelf at ${fmt(params.h)} mm. Height is the clear gap from the floor to the underside of the first shelf. Print lying on the full-length flat face, supports OFF.`
      : `Assembly: ${params.qty} ${t.readmeName} leg${params.qty > 1 ? "s" : ""}, ${fmt(params.h)} mm, fit ${across()} mm. Ghost green shelf = a second shelf on top. Keep the flat face of every leg pointing the same way so columns line up flush.`;
    hud.textContent =
      params.view === "asm"
        ? asm
        : params.view === "legs"
          ? `Legs lying on their flat bed face on the 256 mm P1P bed, ${Math.min(params.qty, PLATE_N)} on this plate (${plates} plate${plates > 1 ? "s" : ""} for ${params.qty}). Print with supports OFF.`
          : `Shelf flat on the 256 mm P1P bed (${params.nx * PITCH} x ${params.ny * PITCH} mm). Print with supports OFF.`;
  }
  syncSeg();
}

function writeParams(next) {
  params = mergeParams(next);
  params.qty = clamp(params.qty, 1, maxQty());
  const nx = $("nx");
  const ny = $("ny");
  const h = $("h");
  const qty = $("qty");
  if (nx) nx.value = String(params.nx);
  if (ny) ny.value = String(params.ny);
  if (h) {
    h.value = String(params.h);
    h.min = String(MIN_H);
    h.max = String(MAX_H);
    h.step = "0.5";
    h.dataset.unit = "mm";
  }
  if (qty) qty.value = String(params.qty);
  document.querySelectorAll('input[name="type"]').forEach((r) => {
    r.checked = r.value === params.type;
  });
  document.querySelectorAll('input[name="fit"]').forEach((r) => {
    r.checked = r.value === params.fit;
  });
  document.querySelectorAll('input[name="hole"]').forEach((r) => {
    r.checked = Math.abs(+r.value - params.hole) < 1e-9;
  });
  updateInfo();
  savesUi?.renderList();
}

function rebuild() {
  if (!G) return;
  if (preview) {
    preview.update({
      params,
      shelfMesh: shelfMesh(),
      legUpright: legUprightMesh(),
      legLying: legLyingMesh(),
      legPositions: legPositions(params.nx, params.ny, params.qty, params.type),
    });
  }
  updateInfo();
  if (preview) setStatus("Live");
}

function scheduleRebuild() {
  window.clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(() => rebuild(), 40);
}

function names() {
  const W = params.nx * PITCH;
  const D = params.ny * PITCH;
  const hh = fnum(params.h);
  const tag = legType(params.type).fileTag;
  return {
    shelf: `gridshelf_shelf_${params.nx}x${params.ny}_${W}x${D}mm_hole${(+params.hole).toFixed(2)}.stl`,
    leg: `gridshelf_${tag}_${hh}mm_${across()}.stl`,
    legs: (k, n) => `gridshelf_${tag}s_${hh}mm_${across()}_x${n}_plate${k}.stl`,
    fit: "gridshelf_fit_test_plate.stl",
  };
}

function bytesOf(m) {
  return stlBytes(meshOf(m));
}

function build(which) {
  const nm = names();
  const d = delta();
  const out = {};
  if (which.has("shelf")) out[nm.shelf] = stlBytes(shelfMesh());
  if (which.has("leg")) out[nm.leg] = stlBytes(legLyingMesh());
  if (which.has("legs")) {
    let left = params.qty;
    let k = 1;
    while (left > 0) {
      const n = Math.min(left, PLATE_N);
      out[nm.legs(k, n)] = bytesOf(G.legPlateForType(params.h, d, params.type, n));
      left -= n;
      k++;
    }
  }
  if (which.has("fit")) out[nm.fit] = bytesOf(G.fitPlate());
  return out;
}

async function busy(btn, label, fn) {
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = label;
  setStatus("");
  await new Promise((r) => setTimeout(r, 30));
  try {
    await fn();
  } catch (e) {
    console.error(e);
    setStatus(`Export failed: ${e}`, "err");
  }
  btn.disabled = false;
  btn.textContent = old;
}

function fileMsg(files) {
  return `Saved: ${files.join(", ")}`;
}

function readme() {
  const W = params.nx * PITCH;
  const D = params.ny * PITCH;
  const t = legType(params.type);
  const base = isBaseType(params.type);
  const gapNote = base
    ? `height (clear gap from the floor to the underside of the first shelf) ${fmt(params.h)} mm, printed length ${fmt(printedLen(params.h, params.type))} mm`
    : `height (clear gap between shelves) ${fmt(params.h)} mm, printed length ${fmt(printedLen(params.h, params.type))} mm`;
  return `GridShelf - generated by GridShelf designer (Mathoose3Dprints)
Shelf: ${params.nx} x ${params.ny} cells = ${W} x ${D} mm, 12.7 mm thick, ${(+params.hole).toFixed(2)} mm filleted square holes on a 20 mm pitch
Legs: ${params.qty} x ${t.readmeName}, ${gapNote}
Peg fit: ${across()} mm across the crush ribs; shelf hole ${(+params.hole).toFixed(2)} mm

PRINTING (Bambu P1P, 0.4 nozzle, PLA, 0.2 mm layers, 2-3 walls, 15% infill)
 - Shelf: flat on the bed, no supports.
 - Legs and fit-test plate: the STLs are already lying on their flat bed face. Do NOT rotate them. Supports OFF.
 - Print the fit-test plate first. The coupon has five labeled holes (13.90–14.10) and five short labeled pegs.
 - A base leg has a flat foot on the cabinet floor and a peg only on top. Use it as the bottom row; stack standard or corner legs above the first shelf.
 - Insert stacked legs with flat faces pointing the same way so columns line up flush.
 - Any shelf whose size is a multiple of 20 mm shares the same grid.
Shop: ${ETSY_SHOP_URL}
`;
}

async function ensureJSZip() {
  if (JSZip) return JSZip;
  const m = await import(/* @vite-ignore */ JSZIP_CDN);
  JSZip = m.default || m;
  return JSZip;
}

function bindControls() {
  const onNX = (v) => {
    params = mergeParams({ ...params, nx: v });
    params.qty = clamp(params.qty, 1, maxQty());
    writeParams(params);
    scheduleRebuild();
  };
  const onNY = (v) => {
    params = mergeParams({ ...params, ny: v });
    params.qty = clamp(params.qty, 1, maxQty());
    writeParams(params);
    scheduleRebuild();
  };
  const onH = (v) => {
    params = mergeParams({ ...params, h: v });
    writeParams(params);
    scheduleRebuild();
  };

  $("nx")?.addEventListener("input", (e) => onNX(e.target.value));
  $("nx")?.addEventListener("change", (e) => onNX(e.target.value));
  $("ny")?.addEventListener("input", (e) => onNY(e.target.value));
  $("ny")?.addEventListener("change", (e) => onNY(e.target.value));
  $("h")?.addEventListener("input", (e) => onH(e.target.value));
  $("h")?.addEventListener("change", (e) => onH(e.target.value));
  $("qty")?.addEventListener("input", (e) => {
    params = mergeParams({ ...params, qty: e.target.value });
    params.qty = clamp(params.qty, 1, maxQty());
    writeParams(params);
    scheduleRebuild();
  });
  $("qty")?.addEventListener("change", () => {
    writeParams(params);
  });

  document.querySelectorAll('input[name="type"]').forEach((r) => {
    r.addEventListener("change", () => {
      if (!r.checked) return;
      params = mergeParams({ ...params, type: r.value });
      params.qty = clamp(params.qty, 1, maxQty());
      writeParams(params);
      scheduleRebuild();
    });
  });
  document.querySelectorAll('input[name="fit"]').forEach((r) => {
    r.addEventListener("change", () => {
      if (!r.checked) return;
      params = mergeParams({ ...params, fit: r.value });
      writeParams(params);
      scheduleRebuild();
    });
  });
  document.querySelectorAll('input[name="hole"]').forEach((r) => {
    r.addEventListener("change", () => {
      if (!r.checked) return;
      params = mergeParams({ ...params, hole: +r.value });
      writeParams(params);
      scheduleRebuild();
    });
  });
  document.querySelectorAll(".view-bar .chip").forEach((b) => {
    b.addEventListener("click", () => {
      params = mergeParams({ ...params, view: b.dataset.view });
      preview?.resetView();
      writeParams(params);
      scheduleRebuild();
    });
  });
  $("resetView")?.addEventListener("click", () => {
    preview?.resetView();
    scheduleRebuild();
  });
  $("reset")?.addEventListener("click", () => {
    params = mergeParams(DEFAULT_PARAMS);
    preview?.resetView();
    writeParams(params);
    scheduleRebuild();
  });

  $("cfit")?.addEventListener("click", () => {
    const k = $("cu").value === "in" ? 25.4 : 1;
    const w = +$("cw").value * k;
    const d = +$("cd").value * k;
    const slack = Math.max(0, +$("cs").value || 0);
    const nx = Math.floor((w - slack) / PITCH + 1e-9);
    const ny = Math.floor((d - slack) / PITCH + 1e-9);
    if (!(w > 0 && d > 0) || nx < 1 || ny < 1) {
      $("cres").innerHTML = '<span class="warn-inline">Opening is too small for even one 20 mm cell.</span>';
      $("capply").disabled = true;
      suggestion = null;
      return;
    }
    const cx = Math.min(12, nx);
    const cy = Math.min(12, ny);
    suggestion = [cx, cy];
    let msg = `<b>${cx} × ${cy} cells = ${cx * PITCH} × ${cy * PITCH} mm</b> in a ${w.toFixed(1)} × ${d.toFixed(1)} mm opening (${(w - cx * PITCH).toFixed(1)} / ${(d - cy * PITCH).toFixed(1)} mm spare).`;
    if (nx > 12 || ny > 12) {
      msg += `<br><span class="warn-inline">Opening is bigger than the 240 mm print limit</span> — use several shelves side by side; they share the same grid.`;
    }
    $("cres").innerHTML = msg;
    $("capply").disabled = false;
  });
  $("capply")?.addEventListener("click", () => {
    if (!suggestion) return;
    params = mergeParams({ ...params, nx: suggestion[0], ny: suggestion[1] });
    params.qty = clamp(params.qty, 1, maxQty());
    writeParams(params);
    scheduleRebuild();
  });

  $("bshelf")?.addEventListener("click", (e) =>
    busy(e.target, "Building…", async () => {
      const o = build(new Set(["shelf"]));
      for (const [n, b] of Object.entries(o)) {
        downloadBytes(n, b);
        noteDownload(n);
      }
      setStatus(fileMsg(Object.keys(o)));
    })
  );
  $("bleg")?.addEventListener("click", (e) =>
    busy(e.target, "Building…", async () => {
      const o = build(new Set(["leg"]));
      for (const [n, b] of Object.entries(o)) {
        downloadBytes(n, b);
        noteDownload(n);
      }
      setStatus(fileMsg(Object.keys(o)));
    })
  );
  $("blegs")?.addEventListener("click", (e) =>
    busy(e.target, "Building…", async () => {
      const o = build(new Set(["legs"]));
      const ks = Object.keys(o);
      ks.forEach((n, i) =>
        setTimeout(() => {
          downloadBytes(n, o[n]);
          noteDownload(n);
        }, i * 350)
      );
      setStatus(fileMsg(ks));
    })
  );
  $("bfit")?.addEventListener("click", (e) =>
    busy(e.target, "Building…", async () => {
      const o = build(new Set(["fit"]));
      for (const [n, b] of Object.entries(o)) {
        downloadBytes(n, b);
        noteDownload(n);
      }
      setStatus(fileMsg(Object.keys(o)));
    })
  );
  $("ball")?.addEventListener("click", (e) =>
    busy(e.target, "Building ZIP…", async () => {
      const Zip = await ensureJSZip();
      const o = build(new Set(["shelf", "leg", "legs", "fit"]));
      const z = new Zip();
      const root = `gridshelf_${params.nx}x${params.ny}_${params.nx * PITCH}x${params.ny * PITCH}mm_hole${(+params.hole).toFixed(2)}_legs${fnum(params.h)}mm_${across()}`;
      const f = z.folder(root);
      for (const [n, b] of Object.entries(o)) f.file(n, b);
      FITS.forEach((ft) =>
        f.file(`gridshelf_fit_peg_${ft.label}.stl`, bytesOf(G.lyingLabel(G.fitSample(ft.label, ft.delta))))
      );
      f.file("gridshelf_fit_coupon.stl", bytesOf(G.fitCoupon()));
      f.file("README.txt", readme());
      f.file(
        "settings.json",
        JSON.stringify(
          {
            ...params,
            mm: {
              shelf: [params.nx * PITCH, params.ny * PITCH, T],
              leg_clear_gap: params.h,
              leg_length: printedLen(params.h, params.type),
              hole: +params.hole,
            },
            fit_across_ribs_mm: +across(),
            hole_mm: +params.hole,
          },
          null,
          1
        )
      );
      const blob = await z.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
      const zipName = `${root}.zip`;
      downloadBytes(zipName, blob, "application/zip");
      noteDownload(zipName);
      setStatus(`Saved ${zipName} (${(blob.length / 1048576).toFixed(1)} MB)`);
    })
  );

  document.querySelectorAll("#exportLinks a[download]").forEach((a) => {
    a.addEventListener("click", () => {
      noteDownload(a.getAttribute("download") || a.href.split("/").pop());
    });
  });
}

async function boot() {
  if (!skipLibrary()) rememberVisit(APP_ID);

  const etsy = $("etsy");
  if (etsy) {
    etsy.href = ETSY_SHOP_URL;
    etsy.textContent = "Mathoose3Dprints on Etsy";
  }
  const versionEl = $("app-version");
  if (versionEl) versionEl.textContent = `${APP_NAME} v${APP_VERSION}`;
  const headerVersion = $("header-version");
  if (headerVersion) headerVersion.textContent = `v${APP_VERSION}`;

  $("typeseg").innerHTML = LEG_TYPES.map(
    (t) =>
      `<label><input type="radio" name="type" value="${t.id}" ${t.id === "standard" ? "checked" : ""}>${t.label}<small>${t.hint}</small></label>`
  ).join("");
  $("fitseg").innerHTML = FITS.map(
    (f) =>
      `<label><input type="radio" name="fit" value="${f.tag}" ${f.tag === "medium" ? "checked" : ""}>${f.label}<small>${f.hint}</small></label>`
  ).join("");
  $("holeseg").innerHTML = HOLE_SIZES.map((h) => {
    const lab = h.toFixed(2);
    return `<label><input type="radio" name="hole" value="${lab}" ${lab === "14.00" ? "checked" : ""}>${lab}<small>mm</small></label>`;
  }).join("");

  setStatus("Loading 3D engine…");
  const wasm = await loadManifold();
  G = makeGeometry(wasm);
  try {
    preview = new GridShelfPreview({ canvas: $("view"), host: document.querySelector(".stage") });
  } catch (err) {
    console.error(err);
    setStatus(`3D preview unavailable (${err.message || err}). STL export still works.`, "err");
  }

  savesUi = wireHeaderSaves({
    appId: APP_ID,
    mergeParams,
    sliderKeys: SLIDER_KEYS,
    getParams: () => ({ ...params }),
    setParams: (next) => {
      params = mergeParams(next);
      writeParams(params);
      scheduleRebuild();
    },
    onLoad: () => scheduleRebuild(),
  });

  writeParams(params);
  bindControls();
  pairSlidersWithNumbers(document.querySelector(".panel"));
  installUndo({
    panel: document.querySelector(".panel"),
    read: () => ({ ...params }),
    apply: (snapshot) => {
      params = mergeParams(snapshot);
      writeParams(params);
      rebuild();
    },
  });

  rebuild();
  window.__gridshelf = {
    get S() {
      return params;
    },
    get params() {
      return params;
    },
    LEG_TYPES,
    build,
    G,
    meshOf,
    stlBytes,
    legPositions,
    setState: (o) => {
      params = mergeParams({ ...params, ...o });
      writeParams(params);
      rebuild();
    },
    ready: true,
  };
}

boot().catch((err) => {
  console.error(err);
  setStatus(String(err.message || err), "err");
});
