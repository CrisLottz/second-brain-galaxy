import type { GalaxyModel, GalaxyNode } from "../model/types";
import { ModeSwitch, SearchBox, el, type SceneMode, type ViewMode } from "./chrome";
import { timeAgo } from "./format";
import { armColor } from "./palette";

/** A label pinned to a node; its screen position is updated every frame by the renderer. */
export interface Label {
  node: number;
  kind: "root" | "arm" | "cluster";
  el: HTMLElement;
}

export interface HudCallbacks {
  onPick(node: number): void;
  onClear(): void;
  /** Another view was picked in the switch. */
  onMode(mode: ViewMode): void;
}

/** What the labels and the tooltip say beyond the model itself. */
export interface HudView {
  mode: SceneMode;
  /** Brain mode: the region of each arm ("Frontal lobe"), shown above its name. */
  armSubtitles?: string[];
  /** Brain mode: the region a node sits in, for the tooltip. */
  regionOf?: (node: number) => string | undefined;
}

const TAGLINES: Record<SceneMode, string> = {
  galaxy: "Every note a star. Every link a ray.",
  brain: "Every note a neuron. Every link a synapse.",
};

/**
 * The DOM layer over the canvas: search box, labels, tooltip, stats and key hints.
 * Built with createElement and textContent only, never innerHTML, so note titles can't inject markup.
 */
export class Hud {
  readonly root: HTMLElement;
  readonly search: SearchBox;
  labels: Label[] = [];
  private labelLayer: HTMLElement;
  private tooltip: HTMLElement;
  private stats: HTMLElement;
  private tagline: HTMLElement;
  private modes: ModeSwitch;
  private view: HudView = { mode: "galaxy" };
  private model?: GalaxyModel;

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.root = el("div", "sbg-hud", container);
    this.labelLayer = el("div", "sbg-labels", this.root);

    this.search = new SearchBox(this.root, callbacks);
    this.stats = el("div", "sbg-stats", this.root);
    this.tooltip = el("div", "sbg-tooltip", this.root);

    this.modes = new ModeSwitch(this.root, (mode) => callbacks.onMode(mode));

    const footer = el("div", "sbg-footer", this.root);
    this.tagline = el("div", "sbg-tagline", footer);
    const keys = el("div", "sbg-keys", footer);
    for (const [key, action] of [
      ["Drag", "orbit"],
      ["Right drag", "pan"],
      ["Wheel", "zoom"],
      ["Click", "open"],
      ["Ctrl-click", "new tab"],
      ["/", "search"],
      ["Esc", "clear"],
    ]) {
      const item = el("span", "sbg-key", keys);
      el("b", "", item).textContent = key;
      item.append(` ${action}`);
    }

    this.setMode("galaxy");
  }

  setMode(mode: SceneMode): void {
    this.root.classList.toggle("sbg-brain", mode === "brain");
    this.tagline.textContent = TAGLINES[mode];
    this.modes.set(mode);
  }

  setModel(model: GalaxyModel, rootTitle: string, view: HudView = { mode: "galaxy" }): void {
    this.model = model;
    this.view = view;
    this.setMode(view.mode);
    this.labelLayer.replaceChildren();
    this.labels = [];

    const add = (node: number, kind: Label["kind"], text: string, sub?: string) => {
      const label = el("div", `sbg-label sbg-label-${kind}`, this.labelLayer);
      if (sub) el("div", "sbg-label-sub", label).textContent = sub;
      el("div", "sbg-label-text", label).textContent = text;
      this.labels.push({ node, kind, el: label });
    };
    const brain = view.mode === "brain";
    add(model.root, "root", rootTitle);
    model.arms.forEach((arm, k) => add(arm.head, "arm", arm.name, view.armSubtitles?.[k]));
    for (const node of model.nodes) {
      if (node.depth >= 2 && node.children.length >= 3 && node.region === "arm") {
        add(node.index, "cluster", node.title, brain ? node.type : undefined);
      }
    }

    const notes = model.nodes.filter((n) => !n.virtual).length;
    const groups = brain ? "areas" : "arms";
    this.stats.textContent = `${notes} notes · ${model.edges.length} links · ${model.arms.length} ${groups}`;
    this.search.setModel(model);
  }

  showTooltip(node: GalaxyNode | null, x: number, y: number, now: number): void {
    if (!node || !this.model) {
      this.tooltip.classList.remove("is-visible");
      return;
    }
    this.tooltip.replaceChildren();
    el("div", "sbg-tooltip-title", this.tooltip).textContent = node.title;
    const meta = [node.type, node.status].filter(Boolean).join(" · ");
    if (meta) el("div", "sbg-tooltip-meta", this.tooltip).textContent = meta;
    const links = `${node.degree} ${node.degree === 1 ? "link" : "links"}`;
    el("div", "sbg-tooltip-meta", this.tooltip).textContent = node.mtime
      ? `${links} · edited ${timeAgo(node.mtime, now)}`
      : links;
    const brain = this.view.mode === "brain";
    const outside = brain ? "Loose thought" : "Outside the galaxy";
    const area = node.arm >= 0 ? this.model.arms[node.arm]?.name : node.region === "halo" ? outside : "Core";
    const region = this.view.regionOf?.(node.index);
    if (area) {
      const areaEl = el("div", "sbg-tooltip-area", this.tooltip);
      // An area's note says both; a note outside the areas (inbox, system) just says where it sits.
      areaEl.textContent = region ? (node.arm >= 0 ? `${area} · ${region}` : region) : area;
      areaEl.style.color = armColor(node.arm);
    }

    const bounds = this.root.getBoundingClientRect();
    const flip = x > bounds.width - 260;
    this.tooltip.style.left = `${flip ? x - 16 : x + 16}px`;
    this.tooltip.style.top = `${y - 12}px`;
    this.tooltip.classList.toggle("is-flipped", flip);
    this.tooltip.classList.add("is-visible");
  }
}
