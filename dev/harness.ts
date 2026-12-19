// Runs the galaxy in a plain browser page with the fictitious demo vault, for development and for the
// README images. Build with `npm run harness`, then open dev/index.html.
//
// URL parameters: ?seed=7 picks another demo vault; ?mode=brain draws the brain; ?focus=<path> highlights
// a note's links. window.__galaxy exposes the renderer for scripted screenshots.
import { demoVaultNotes, generateDemoVault } from "../scripts/demo-vault.mjs";
import { computeBrainLayout } from "../src/layout/brain-layout";
import { computeLayout } from "../src/layout/galaxy-layout";
import { buildGalaxyModel } from "../src/model/build";
import type { VaultNote } from "../src/model/types";
import { GalaxyRenderer } from "../src/render/galaxy-renderer";
import type { ViewMode } from "../src/render/hud";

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
const app = document.getElementById("app") as HTMLElement;
const stage = document.createElement("div");
app.appendChild(stage);

const root = model.nodes[model.root];
const rootTitle = window.__galaxyTitle ?? (model.mode === "hubs" ? root.title : "Demo vault");
const draw = (mode: ViewMode) => {
  const started = performance.now();
  const layout = mode === "brain" ? computeBrainLayout(model) : computeLayout(model);
  renderer.setGalaxy(model, layout, { rootTitle });
  console.log(`${mode} drawn in ${Math.round(performance.now() - started)} ms`);
};
const renderer = new GalaxyRenderer(stage, { onOpen: (path) => console.log("open", path), onMode: draw });
draw(params.get("mode") === "brain" ? "brain" : "galaxy");
window.__galaxy = renderer;

const focus = params.get("focus");
if (focus) {
  const node = model.nodes.find((n) => n.path === focus);
  if (node) renderer.select(node.index, true);
}
