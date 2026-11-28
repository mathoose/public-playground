import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { buildTin } from "./cad.js";
import { bodyProfile, lidProfileClosed, derive } from "./geometry.js";

function png(width, height, rgb) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    rgb.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  }
  const idat = deflateSync(raw);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4);
    data.copy(out, 8);
    const crc = Buffer.from(crc32(Buffer.concat([Buffer.from(type), data])));
    crc.copy(out, 8 + data.length);
    return out;
  };
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  const out = Buffer.alloc(4);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, 0);
  return out;
}

function renderMesh(mesh, width, height) {
  const { vertProperties: vp, triVerts, numProp } = mesh;
  const stride = numProp || 3;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const nV = vp.length / stride;
  for (let i = 0; i < nV; i++) {
    const x = vp[i * stride], y = vp[i * stride + 1], z = vp[i * stride + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const target = [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2 + 1];
  const eye = [target[0] - 88, target[1] - 78, target[2] + 64];
  const fwd = norm([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
  const right = norm(cross(fwd, [0, 0, 1]));
  const up = cross(right, fwd);
  const light = norm([0.35, -0.55, 0.76]);
  const fill = norm([-0.6, 0.2, 0.4]);

  const verts = new Float32Array(nV * 3);
  for (let i = 0; i < nV; i++) {
    const p = [vp[i * stride] - eye[0], vp[i * stride + 1] - eye[1], vp[i * stride + 2] - eye[2]];
    verts[i * 3] = dot(p, right);
    verts[i * 3 + 1] = dot(p, up);
    verts[i * 3 + 2] = dot(p, fwd);
  }
  let minSX = Infinity, minSY = Infinity, maxSX = -Infinity, maxSY = -Infinity;
  for (let i = 0; i < nV; i++) {
    const z = verts[i * 3 + 2] || 1;
    const sx = verts[i * 3] / z;
    const sy = verts[i * 3 + 1] / z;
    if (sx < minSX) minSX = sx; if (sx > maxSX) maxSX = sx;
    if (sy < minSY) minSY = sy; if (sy > maxSY) maxSY = sy;
  }
  const span = Math.max(maxSX - minSX, maxSY - minSY) || 1;
  const focal = (Math.min(width, height) * 0.86) / span;
  const midX = (minSX + maxSX) / 2;
  const midY = (minSY + maxSY) / 2;

  const zbuf = new Float32Array(width * height);
  zbuf.fill(Infinity);
  const rgb = Buffer.alloc(width * height * 3);
  const bg = [214, 208, 198];
  for (let i = 0; i < width * height; i++) {
    rgb[i * 3] = bg[0]; rgb[i * 3 + 1] = bg[1]; rgb[i * 3 + 2] = bg[2];
  }

  const triCount = triVerts.length / 3;
  const shade = (n) => {
    const nd = Math.abs(dot(n, light));
    const fd = Math.abs(dot(n, fill)) * 0.35;
    const lambert = Math.min(1, 0.28 + 0.72 * nd + fd);
    return [Math.round(246 * lambert), Math.round(242 * lambert), Math.round(234 * lambert)];
  };

  for (let t = 0; t < triCount; t++) {
    const ids = [triVerts[t * 3], triVerts[t * 3 + 1], triVerts[t * 3 + 2]];
    const p = ids.map((id) => {
      const z = verts[id * 3 + 2];
      return [((verts[id * 3] / z - midX) * focal) + width / 2, ((midY - verts[id * 3 + 1] / z) * focal) + height / 2, z];
    });
    const e1 = [vp[ids[1] * stride] - vp[ids[0] * stride], vp[ids[1] * stride + 1] - vp[ids[0] * stride + 1], vp[ids[1] * stride + 2] - vp[ids[0] * stride + 2]];
    const e2 = [vp[ids[2] * stride] - vp[ids[0] * stride], vp[ids[2] * stride + 1] - vp[ids[0] * stride + 1], vp[ids[2] * stride + 2] - vp[ids[0] * stride + 2]];
    const n = norm(cross(e1, e2));
    const col = shade(n);
    const x0 = Math.max(0, Math.floor(Math.min(p[0][0], p[1][0], p[2][0])));
    const x1 = Math.min(width - 1, Math.ceil(Math.max(p[0][0], p[1][0], p[2][0])));
    const y0 = Math.max(0, Math.floor(Math.min(p[0][1], p[1][1], p[2][1])));
    const y1 = Math.min(height - 1, Math.ceil(Math.max(p[0][1], p[1][1], p[2][1])));
    const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
    if (Math.abs(area) < 1e-6) continue;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const w0 = ((p[1][0] - x) * (p[2][1] - y) - (p[2][0] - x) * (p[1][1] - y)) / area;
        const w1 = ((p[2][0] - x) * (p[0][1] - y) - (p[0][0] - x) * (p[2][1] - y)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * p[0][2] + w1 * p[1][2] + w2 * p[2][2];
        const idx = y * width + x;
        if (z >= zbuf[idx]) continue;
        zbuf[idx] = z;
        rgb[idx * 3] = col[0]; rgb[idx * 3 + 1] = col[1]; rgb[idx * 3 + 2] = col[2];
      }
    }
  }
  return rgb;
}

function renderSection(width, height) {
  const d = derive();
  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    rgb[i * 3] = 28; rgb[i * 3 + 1] = 28; rgb[i * 3 + 2] = 30;
  }
  const r0 = 20, r1 = 30, z0 = 11, z1 = 21;
  const map = (r, z) => [
    ((r - r0) / (r1 - r0)) * (width - 40) + 20,
    height - 20 - ((z - z0) / (z1 - z0)) * (height - 40),
  ];
  const fill = (poly, color) => {
    const pts = poly.map(([r, z]) => map(r, z));
    let minY = Infinity, maxY = -Infinity;
    for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
    const yA = Math.max(0, Math.floor(minY));
    const yB = Math.min(height - 1, Math.ceil(maxY));
    for (let y = yA; y <= yB; y++) {
      const xs = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
          const t = (y - a[1]) / (b[1] - a[1]);
          xs.push(a[0] + t * (b[0] - a[0]));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xA = Math.max(0, Math.ceil(xs[k]));
        const xB = Math.min(width - 1, Math.floor(xs[k + 1]));
        for (let x = xA; x <= xB; x++) {
          const idx = (y * width + x) * 3;
          rgb[idx] = color[0]; rgb[idx + 1] = color[1]; rgb[idx + 2] = color[2];
        }
      }
    }
  };
  fill(bodyProfile(d), [212, 168, 96]);
  for (const poly of lidProfileClosed(d)) fill(poly, [126, 184, 92]);
  return rgb;
}

function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

const { mesh } = await buildTin(undefined, "export");
const width = 1400, height = 980;
writeFileSync("/tmp/snap-tin-hero.png", png(width, height, renderMesh(mesh, width, height)));
writeFileSync("/tmp/snap-tin-section.png", png(900, 640, renderSection(900, 640)));
console.log("wrote previews", mesh.triVerts.length / 3, "tris");
