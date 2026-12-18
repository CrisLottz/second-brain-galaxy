// Runs the galaxy in a plain browser page with the fictitious demo vault, for development and for the
// README images. Build with `npm run harness`, then open dev/index.html.
//
// URL parameters: ?seed=7 picks another demo vault; ?focus=<path> highlights a note's links.
// window.__galaxy exposes the renderer for scripted screenshots.
import { demoVaultNotes, generateDemoVault } from "../scripts/demo-vault.mjs";
import { computeLayout } from "../src/layout/galaxy-layout";
import { buildGalaxyModel } from "../src/model/build";
import type { VaultNote } from "../src/model/types";
import { GalaxyRenderer } from "../src/render/galaxy-renderer";

declare global {
  interface Window {
    __galaxy?: GalaxyRenderer;
    __galaxyNotes?: VaultNote[];
    __galaxyTitle?: string;
  }
}

const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? 7);
const notes = window.__galaxyNotes ?? demoVaultNotes(generateDemoVault({ seed }).notes);
const model = buildGalaxyModel(notes);
const layout = computeLayout(model);
const app = document.getElementById("app") as HTMLElement;
const stage = document.createElement("div");
app.appendChild(stage);

const renderer = new GalaxyRenderer(stage, { onOpen: (path) => console.log("open", path) });
const root = model.nodes[model.root];
renderer.setGalaxy(model, layout, { rootTitle: window.__galaxyTitle ?? (model.mode === "hubs" ? root.title : "Demo vault") });
window.__galaxy = renderer;

const focus = params.get("focus");
if (focus) {
  const node = model.nodes.find((n) => n.path === focus);
  if (node) renderer.select(node.index, true);
}
