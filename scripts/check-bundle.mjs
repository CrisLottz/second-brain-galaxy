// Fails when the built main.js contains any API that can reach the network, or lost the license
// notice of Three.js, which has to travel with every copy.
// The plugin promises to read only vault metadata and never send anything anywhere;
// this check makes that promise verifiable instead of a claim. Run after `npm run build`.
import { readFileSync } from "node:fs";

const FORBIDDEN = [
  ["fetch()", /\bfetch\s*\(/],
  ["XMLHttpRequest", /\bXMLHttpRequest\b/],
  ["WebSocket", /\bWebSocket\b/],
  ["EventSource", /\bEventSource\b/],
  ["sendBeacon", /\bsendBeacon\b/],
  ["RTCPeerConnection", /\bRTCPeerConnection\b/],
  ["Obsidian requestUrl", /\brequestUrl\b/],
  ["Obsidian request()", /\brequest\s*\(\s*\{/],
  ["Node network module", /require\(\s*["'](?:node:)?(?:http|https|http2|net|tls|dgram|dns|child_process)["']\s*\)/],
  ["Electron", /require\(\s*["']electron["']\s*\)/],
  ["remote script or image URL", /["'`]https?:\/\/(?!www\.w3\.org\/)[^"'`\s]+["'`]/],
];

const file = process.argv[2] ?? "main.js";
const code = readFileSync(file, "utf8");
const lines = code.split("\n");
let found = 0;
for (const [name, pattern] of FORBIDDEN) {
  lines.forEach((line, index) => {
    const match = line.match(pattern);
    if (!match) return;
    found += 1;
    const start = Math.max(0, match.index - 40);
    console.log(`${file}:${index + 1}: ${name} … ${line.slice(start, match.index + 60).trim()}`);
  });
}
if (found) {
  console.log(`\n${found} network API use(s) found. The plugin must not reach the network.`);
  process.exit(1);
}
if (!code.includes("three.js authors") || !code.includes("Permission is hereby granted")) {
  console.log(`${file} has no license notice for Three.js. See the banner in esbuild.config.mjs.`);
  process.exit(1);
}
console.log(`Bundle check clean: Three.js credited and no network APIs in ${file} (${(code.length / 1024).toFixed(0)} KiB).`);
