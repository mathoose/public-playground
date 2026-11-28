#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildTinStl, stlTriangleCount } from "./cad.js";

const here = dirname(fileURLToPath(import.meta.url));
const { stl, volume } = await buildTinStl();
const file = "snap-tin-tester.stl";
writeFileSync(join(here, file), Buffer.from(stl));
console.log(`wrote ${file}  ${stlTriangleCount(stl)} tris  ~${((volume / 1000) * 1.24).toFixed(1)} g PLA`);
