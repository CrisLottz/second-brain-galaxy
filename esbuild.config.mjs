// Bundles src/main.ts into main.js, the single file Obsidian loads.
// `node esbuild.config.mjs` watches for changes; `node esbuild.config.mjs production` builds once, minified.
// Set OBSIDIAN_PLUGIN_DIR to also copy the build into a vault's .obsidian/plugins/vaultscapes folder.
import esbuild from "esbuild";
import { builtinModules } from "node:module";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const production = process.argv[2] === "production";
const target = process.env.OBSIDIAN_PLUGIN_DIR;

const copyToVault = {
  name: "copy-to-vault",
  setup(build) {
    build.onEnd((result) => {
      if (!target || result.errors.length) return;
      mkdirSync(target, { recursive: true });
      for (const file of ["main.js", "manifest.json", "styles.css"]) copyFileSync(file, join(target, file));
      console.log(`copied to ${target}`);
    });
  },
};

// Three.js is the only library in the bundle, and its MIT license asks for its notice in every copy.
const credits = `/*!
Vaultscapes (MIT) · https://github.com/CrisLottz/vaultscapes
It includes Three.js · https://threejs.org

${readFileSync("node_modules/three/LICENSE", "utf8").trim()}
*/`;

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  // Provided by Obsidian at runtime: never bundled.
  external: [
    "obsidian",
    "electron",
    "@codemirror/*",
    "@lezer/*",
    ...builtinModules,
    ...builtinModules.map((m) => `node:${m}`),
  ],
  format: "cjs",
  target: "es2021",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  minify: production,
  treeShaking: true,
  legalComments: "none",
  banner: { js: credits },
  outfile: "main.js",
  plugins: [copyToVault],
});

if (production) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
