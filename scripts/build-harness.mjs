// Bundles dev/harness.ts into dev/harness.js (ignored by Git) for the browser dev harness.
import esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["dev/harness.ts"],
  bundle: true,
  format: "iife",
  target: "es2021",
  outfile: "dev/harness.js",
  logLevel: "info",
});
