import * as esbuild from "../gridshelf/node_modules/esbuild/lib/main.js";

await esbuild.build({
  absWorkingDir: new URL(".", import.meta.url).pathname,
  entryPoints: ["app.js"],
  bundle: true,
  format: "iife",
  outfile: "app.bundle.js",
  nodePaths: [new URL("../gridshelf/node_modules", import.meta.url).pathname],
  legalComments: "none",
});
