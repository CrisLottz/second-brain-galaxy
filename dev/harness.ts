// Runs the views in a plain browser page with the fictitious demo vault, for development and for the
// README images. Build with `npm run harness`, then open dev/index.html.
//
// URL parameters: ?seed=7 picks another demo vault; ?mode=brain or ?mode=synoptic picks the view;
// ?theme=dark draws the chart as it looks in a dark theme; ?focus=<path> goes to a note.
// window.__view exposes the current renderer for scripted screenshots.
import { demoVaultNotes, generateDemoVault } from "../scripts/demo-vault.mjs";
import { computeBrainLayout } from "../src/layout/brain-layout";
import { computeLayout } from "../src/layout/galaxy-layout";
import { buildGalaxyModel } from "../src/model/build";
import type { VaultNote } from "../src/model/types";
import { VIEW_MODES, type ViewMode } from "../src/render/chrome";
import { GalaxyRenderer } from "../src/render/galaxy-renderer";
import { SynopticRenderer } from "../src/render/synoptic-renderer";

declare global {
  interface Window {
    __view?: GalaxyRenderer | SynopticRenderer;
    __galaxyNotes?: VaultNote[];
    __galaxyTitle?: string;
  }
}

const params = new URLSearchParams(location.search);
document.body.classList.add(params.get("theme") === "dark" ? "theme-dark" : "theme-light");
const seed = Number(params.get("seed") ?? 7);
const notes = window.__galaxyNotes ?? demoVaultNotes(generateDemoVault({ seed, flaws: true }).notes);
const model = buildGalaxyModel(notes);
const app = document.getElementById("app") as HTMLElement;

const root = model.nodes[model.root];
const rootTitle = window.__galaxyTitle ?? (model.mode === "hubs" ? root.title : "Demo vault");
const callbacks = { onOpen: (path: string) => console.debug("open", path), onMode: draw };

function draw(mode: ViewMode): void {
  const started = performance.now();
  if (mode === "synoptic") {
    if (window.__view instanceof GalaxyRenderer) window.__view.dispose();
    const chart = new SynopticRenderer(app.appendChild(document.createElement("div")), callbacks);
    chart.setModel(model, { rootTitle });
    window.__view = chart;
  } else {
    if (window.__view instanceof SynopticRenderer) window.__view.dispose();
    const scene =
      window.__view instanceof GalaxyRenderer
        ? window.__view
        : new GalaxyRenderer(app.appendChild(document.createElement("div")), callbacks);
    scene.setGalaxy(model, mode === "brain" ? computeBrainLayout(model) : computeLayout(model), { rootTitle });
    window.__view = scene;
  }
  console.debug(`${mode} drawn in ${Math.round(performance.now() - started)} ms`);
}
draw(VIEW_MODES.find((v) => v.mode === params.get("mode"))?.mode ?? "galaxy");

const focus = params.get("focus");
if (focus) {
  const node = model.nodes.find((n) => n.path === focus);
  if (node) window.__view?.select(node.index, true);
}
