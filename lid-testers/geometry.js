/** Five small lid testers. Each one is a single print with no supports. */

export const APP_VERSION = "1 · Nov 27, 2026";
export const APP_VERSION_TAG = "v1";
export const APP_NAME = "Lid testers";

export const REEL_URL = "https://www.instagram.com/reel/Df8GZSClXm3/";

export const KINDS = [
  {
    id: "screw",
    label: "Screw cap",
    file: "lid-screw",
    blurb: "Strongest hold, for jars. Coarse thread on a short neck so you can test the turn.",
    print: "Neck and cap, side by side, threads up. The cap’s open end faces up.",
  },
  {
    id: "flip",
    label: "Flip-top",
    file: "lid-flip",
    blurb: "One hand. The lid stays on a living hinge.",
    print: "Both trays open-side up. The hinge is the bridge between them.",
  },
  {
    id: "snap",
    label: "Snap-fit",
    file: "lid-snap",
    blurb: "Press until it clicks. For small parts.",
    print: "Post and cap, both open or upright. Press the cap on until the wedges click into the windows.",
  },
  {
    id: "bayonet",
    label: "Bayonet",
    file: "lid-bayonet",
    blurb: "Push in and turn a quarter turn. Faster than a thread.",
    print: "Neck and cap, ramps up. Push the cap on, then turn it a quarter turn until it stops.",
  },
  {
    id: "slide",
    label: "Sliding lid",
    file: "lid-slide",
    blurb: "Runs in grooves. The shape a pencil box uses.",
    print: "Box open-side up, lid flat beside it. Slide the lid in from the open end.",
  },
];

export const KIND_IDS = KINDS.map((kind) => kind.id);

export const DEFAULT_PARAMS = Object.freeze({
  kind: "screw",
  pitch: 3,
  gap: 0.4,
  hinge: 0.5,
  bite: 0.55,
  bayonetGap: 0.35,
  groove: 0.3,
});

export const SLIDERS = [
  { key: "pitch", kinds: ["screw"], label: "Thread pitch", min: 2.5, max: 5, step: 0.1, unit: "mm" },
  { key: "gap", kinds: ["screw"], label: "Thread gap", min: 0.2, max: 0.8, step: 0.05, unit: "mm" },
  { key: "hinge", kinds: ["flip"], label: "Hinge thickness", min: 0.35, max: 0.8, step: 0.05, unit: "mm" },
  { key: "bite", kinds: ["snap"], label: "Snap bite", min: 0.3, max: 0.9, step: 0.05, unit: "mm" },
  { key: "bayonetGap", kinds: ["bayonet"], label: "Ramp gap", min: 0.2, max: 0.7, step: 0.05, unit: "mm" },
  { key: "groove", kinds: ["slide"], label: "Groove clearance", min: 0.15, max: 0.6, step: 0.05, unit: "mm" },
];

export function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

export function mergeParams(overrides = {}) {
  const merged = { ...DEFAULT_PARAMS, ...overrides };
  const params = {};
  for (const spec of SLIDERS) {
    let value = Number(merged[spec.key]);
    if (!Number.isFinite(value)) value = DEFAULT_PARAMS[spec.key];
    value = clamp(value, spec.min, spec.max);
    const decimals = (String(spec.step).split(".")[1] || "").length;
    params[spec.key] = Number(value.toFixed(decimals));
  }
  params.kind = KIND_IDS.includes(merged.kind) ? merged.kind : DEFAULT_PARAMS.kind;
  return params;
}

export function kindInfo(kind) {
  return KINDS.find((item) => item.id === kind) || KINDS[0];
}

/** Thread profile that stays a 45° trapezoid and still fits inside one pitch. */
export function threadProfile(pitch) {
  const crest = clamp(pitch * 0.16, 0.45, 0.7);
  let depth = clamp(pitch * 0.28, 0.65, 1.05);
  const maxDepth = (pitch - crest - 0.45) / 2;
  depth = Math.min(depth, Math.max(0.55, maxDepth));
  return { pitch, crest, depth, rootWidth: crest + 2 * depth };
}

export function derive(raw) {
  const p = mergeParams(raw);
  const screw = threadProfile(p.pitch);
  const bayonetPitch = 16;
  const bayonet = { pitch: bayonetPitch, crest: 0.8, depth: 1.05, rootWidth: 0.8 + 2 * 1.05 };
  return { p, screw, bayonet };
}

export function warnings(raw) {
  const { p, screw } = derive(raw);
  const notes = [];
  if (p.kind === "screw") {
    if (p.gap > screw.depth - 0.15) {
      notes.push("The gap is almost as deep as the thread, so the cap may feel loose.");
    }
    if (p.gap < 0.3) notes.push("Under 0.3 mm of gap can bind on a 0.4 mm nozzle.");
    if (screw.rootWidth > p.pitch * 0.92) notes.push("This pitch is tight for a 45° thread. Raise the pitch a little.");
  }
  if (p.kind === "flip" && p.hinge < 0.4) notes.push("A hinge under 0.4 mm may tear. 0.5 mm is the safer start.");
  if (p.kind === "snap" && p.bite > 0.75) notes.push("A deep bite may not click home. Try 0.55 mm.");
  if (p.kind === "slide" && p.groove < 0.2) notes.push("Under 0.2 mm in the groove may fuse shut.");
  return notes;
}

export function testFields(kind) {
  return SLIDERS.filter((spec) => spec.kinds.includes(kind)).map((spec) => ({
    key: spec.key,
    label: spec.label,
    min: spec.min,
    max: spec.max,
    step: spec.step,
    unit: spec.unit,
  }));
}
