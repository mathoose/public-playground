import { writeFileSync } from "node:fs";
import { KINDS, mergeParams } from "./geometry.js";
import { buildTesterStl } from "./stl.js";

for (const kind of KINDS) {
  const built = await buildTesterStl(mergeParams({ kind: kind.id }));
  const name = `${kind.file}-v1.stl`;
  writeFileSync(name, Buffer.from(built.stl));
  console.log(name, built.stl.byteLength, "volume", built.volume.toFixed(0));
}
