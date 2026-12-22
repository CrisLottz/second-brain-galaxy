// Checks a version before it is released and writes its notes and title, for the release workflow.
//
//   node scripts/release-notes.mjs <version> <out_dir>
//
// It fails, so nothing is published, when:
// - the version is not x.y.z, the only form Obsidian accepts;
// - manifest.json, package.json and versions.json don't all name it;
// - CHANGELOG.md has no section for it, or an empty one.
// Otherwise <out_dir>/notes.md gets the section without its heading, and <out_dir>/title.txt gets
// "Second Brain Galaxy <version>", plus the section's name when its heading has one after "·".
// The files are written here, not printed, so no console code page touches the dashes and quotes.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [version, out] = process.argv.slice(2);
if (!version || !out) {
  console.error("usage: node scripts/release-notes.mjs <version> <out_dir>");
  process.exit(2);
}

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`${version} is not x.y.z: Obsidian accepts no other form.`);
const manifest = JSON.parse(read("manifest.json"));
const pkg = JSON.parse(read("package.json"));
const versions = JSON.parse(read("versions.json"));
if (manifest.version !== version) fail(`manifest.json says ${manifest.version}, not ${version}.`);
if (pkg.version !== version) fail(`package.json says ${pkg.version}, not ${version}.`);
if (versions[version] !== manifest.minAppVersion) {
  fail(`versions.json needs "${version}": "${manifest.minAppVersion}" (the manifest's minAppVersion).`);
}

const lines = read("CHANGELOG.md").split(/\r?\n/);
// "## 0.1.0 — 2026-12-22 · Galaxy and brain": the version, then a space (so 0.1.1 is not 0.1.10).
const start = lines.findIndex((line) => line === `## ${version}` || line.startsWith(`## ${version} `));
if (start < 0) fail(`CHANGELOG.md has no section for ${version}: move Unreleased into "## ${version} — date" before tagging.`);
let end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
if (end < 0) end = lines.length;
const notes = lines.slice(start + 1, end).join("\n").trim();
if (!notes) fail(`The section for ${version} in CHANGELOG.md is empty.`);
const name = lines[start].split(" · ").slice(1).join(" · ").trim();

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "notes.md"), `${notes}\n`);
writeFileSync(join(out, "title.txt"), name ? `Second Brain Galaxy ${version} · ${name}` : `Second Brain Galaxy ${version}`);
console.log(`${version}: manifest, package.json and versions.json agree; notes have ${notes.split("\n").length} lines`);
