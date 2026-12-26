import {
  SYNOPTIC_METRICS,
  bracePath,
  computeSynoptic,
  hubOfGroup,
  ownGroup,
  synopticTree,
  titleY,
  withAncestors,
  type SynopticEntry,
  type SynopticLayout,
  type SynopticTree,
} from "../layout/synoptic-layout";
import { MIXED_HUB, isTopic } from "../model/own-notes";
import { ISSUE_KINDS, reviewTree, type Issue, type IssueKind, type Review } from "../model/review";
import type { GalaxyModel } from "../model/types";
import { ModeSwitch, SearchBox, el, type ViewMode } from "./chrome";
import { timeAgo } from "./format";
import { DIM_STATUSES } from "./palette";

export interface SynopticCallbacks {
  /** A title was clicked: open its note (in a new tab when `newTab`). */
  onOpen(path: string, newTab: boolean): void;
  /** Another view was picked in the switch. */
  onMode?(mode: ViewMode): void;
}

export interface SynopticOptions {
  rootTitle: string;
  now?: number;
}

const ISSUE_INFO: Record<IssueKind, { name: string; hint: string }> = {
  disconnected: { name: "Disconnected", hint: "No path to the root, or a parent that doesn't exist" },
  redundant: { name: "Redundant parent", hint: "Lists a parent and also that parent's parent" },
  unlisted: { name: "Not listed", hint: "Its parent doesn't link back to it" },
  sparse: { name: "Almost empty hub", hint: "Two notes or fewer" },
  crowded: { name: "Crowded hub", hint: "More than 30 notes directly under it" },
  mixed: { name: "Hub with loose notes", hint: `Has sub-hubs and more than ${MIXED_HUB} notes of its own` },
  elsewhere: { name: "Linked elsewhere", hint: "Most of its links go to another area" },
};

const LOOSE_ID = "group:/not-connected";
const LOOSE_TITLE = "Not connected";
/** The entry that gathers a hub's own notes when it also has sub-hubs. */
const OWN_ID = "group:/own/";
const OWN_TITLE = "Loose notes";
/** Sub-hubs are visible and closed: the whole outline of the vault in a screen or two. */
const START_LEVEL = 2;

/** Title fonts by depth; the last one repeats. Hubs weigh more than notes. They must match .sbg-row in styles.css. */
const HUB_FONTS = ["650 21px", "600 16px", "600 14px", "600 13px"];
const NOTE_FONTS = ["650 21px", "400 14px", "400 13px"];
const SMALL_FONT = "400 11px";
/** An open title longer than this is cut, so one long name can't push a whole column away. */
const MAX_OPEN_TITLE = 300;
const TITLE_PADDING = 10;
const PART_GAP = 8;
const DOT_WIDTH = 10;

/** Space around the chart inside the scroller, in screen pixels. */
const PAD = { left: 28, right: 60, top: 24, bottom: 32 };
const MIN_SCALE = 0.2;
const MAX_SCALE = 2;
/** Rows this far outside the screen are drawn too, so scrolling never shows a gap. */
const OVERSCAN = 400;
const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * The synoptic view: the vault as a chart of braces, in plain DOM and SVG so its text stays sharp.
 * Like the 3D renderer it knows nothing about Obsidian. Only what is on screen exists in the page.
 */
export class SynopticRenderer {
  private readonly root: HTMLElement;
  private readonly modes: ModeSwitch;
  private readonly search: SearchBox;
  private readonly stats: HTMLElement;
  private readonly reviewButton: HTMLButtonElement;
  private readonly scroller: HTMLElement;
  private readonly sizer: HTMLElement;
  private readonly sheet: HTMLElement;
  private readonly braceLayer: SVGGElement;
  private readonly linkLayer: SVGGElement;
  private readonly rowLayer: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly levels: HTMLElement;
  private readonly zoomLabel: HTMLElement;
  private readonly tooltip: HTMLElement;
  private readonly resizeObserver: ResizeObserver;
  private readonly pen = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
  private readonly textWidths = new Map<string, number>();

  private model?: GalaxyModel;
  private review?: Review;
  /** What the chart shows, and the same tree without the "only marked notes" filter. */
  private tree?: SynopticTree;
  private whole?: SynopticTree;
  private layout?: SynopticLayout;
  private rootTitle = "";
  private now = Date.now();
  /** Notes inside each entry, and how many of them are marked. */
  private inside: number[] = [];
  private markedInside: number[] = [];

  /** Ids of the open entries: they survive a live update, node indices don't. */
  private open = new Set<string>();
  /** What was open before "only marked notes", to go back to it. */
  private openBefore?: Set<string>;
  private onlyMarked = false;
  private readonly shownKinds = new Set<IssueKind>(ISSUE_KINDS);

  private scale = 1;
  private hovered = -1;
  private selected = -1;
  /** The selection came from the keyboard or the search, so its card shows without a pointer. */
  private explainSelected = false;
  private readonly rows = new Map<number, HTMLElement>();
  private readonly braces = new Map<number, SVGPathElement[]>();
  private readonly shownY = new Map<number, number>();
  private panelShown = false;
  private raf = 0;
  private pan?: { x: number; y: number; left: number; top: number; moved: boolean };
  private disposed = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: SynopticCallbacks,
  ) {
    this.root = el("div", "sbg-synoptic", container);

    const top = el("div", "sbg-bar sbg-bar-top", this.root);
    this.modes = new ModeSwitch(top, (mode) => this.callbacks.onMode?.(mode));
    this.modes.set("synoptic");
    this.search = new SearchBox(top, {
      onPick: (node) => this.select(node, true),
      onClear: () => this.scroller.focus({ preventScroll: true }),
    });
    const right = el("div", "sbg-bar-end", top);
    this.stats = el("div", "sbg-count", right);
    this.reviewButton = el("button", "sbg-button", right);
    this.reviewButton.type = "button";
    this.reviewButton.addEventListener("click", () => this.showPanel(!this.panelShown));

    const body = el("div", "sbg-body", this.root);
    this.scroller = el("div", "sbg-scroll", body);
    this.scroller.tabIndex = 0;
    this.scroller.setAttribute("role", "tree");
    this.scroller.setAttribute("aria-label", "Vault as a synoptic chart");
    this.sizer = el("div", "sbg-sizer", this.scroller);
    this.sheet = el("div", "sbg-sheet", this.sizer);
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "sbg-ink");
    svg.setAttribute("aria-hidden", "true");
    this.sheet.appendChild(svg);
    this.braceLayer = svg.appendChild(document.createElementNS(SVG_NS, "g"));
    this.rowLayer = el("div", "sbg-rows", this.sheet);
    // Dotted lines run over the titles they cross, so they need their own layer on top.
    const over = document.createElementNS(SVG_NS, "svg");
    over.setAttribute("class", "sbg-ink");
    over.setAttribute("aria-hidden", "true");
    this.sheet.appendChild(over);
    this.linkLayer = over.appendChild(document.createElementNS(SVG_NS, "g"));
    this.panel = el("aside", "sbg-panel", body);
    this.panel.setAttribute("aria-label", "Review");

    const bottom = el("div", "sbg-bar sbg-bar-bottom", this.root);
    this.levels = el("div", "sbg-levels", bottom);
    const zoom = el("div", "sbg-zoom", bottom);
    this.barButton(zoom, "−", "Zoom out", () => this.zoomTo(this.scale / 1.2));
    this.zoomLabel = el("span", "sbg-zoom-label", zoom, "100%");
    this.barButton(zoom, "+", "Zoom in", () => this.zoomTo(this.scale * 1.2));
    this.barButton(zoom, "Fit", "Fit the chart to the window", () => this.fit());
    const keys = el("div", "sbg-hints", bottom);
    for (const [key, action] of [
      ["Click a title", "open the note"],
      ["Click a brace", "fold"],
      ["Arrows", "move"],
      ["Ctrl-wheel", "zoom"],
    ]) {
      const hint = el("span", "", keys);
      el("b", "", hint, key);
      hint.append(` ${action}`);
    }

    this.tooltip = el("div", "sbg-card", this.root);
    this.showPanel(container.clientWidth === 0 || container.clientWidth >= 860);
    this.listen();
    this.resizeObserver = new ResizeObserver(() => this.schedulePaint());
    this.resizeObserver.observe(this.scroller);
    // A theme font may arrive after the first drawing; the columns depend on its widths.
    void document.fonts.ready.then(() => {
      if (this.disposed || !this.model) return;
      this.textWidths.clear();
      this.rebuild();
    });
  }

  /** Draws (or redraws) the vault. What is open, the scroll and the selection survive a live update. */
  setModel(model: GalaxyModel, options: SynopticOptions): void {
    const firstTime = !this.model;
    const selectedId = this.selected >= 0 ? this.idOf(this.selected) : undefined;
    this.model = model;
    this.rootTitle = options.rootTitle;
    this.now = options.now ?? Date.now();
    this.review = reviewTree(model);
    this.whole = synopticTree(model);
    this.hovered = -1;
    this.selected = selectedId === undefined ? -1 : this.indexOf(selectedId);
    if (firstTime) this.open = this.openToLevel(START_LEVEL);
    this.search.setModel(model);

    const notes = model.nodes.filter((n) => !n.virtual).length;
    this.stats.textContent = `${notes} notes · ${model.arms.length} areas`;
    this.rebuild();
  }

  /** Selects a note. With `reveal`, opens every brace above it and brings it to the middle. −1 clears. */
  select(node: number, reveal: boolean): void {
    this.selected = node;
    this.explainSelected = reveal;
    if (node < 0 || !this.model || !this.layout) {
      this.paint();
      return;
    }
    if (reveal) {
      if (this.onlyMarked && !this.layout.entryOf.has(node) && !this.keep()?.has(node)) this.setOnlyMarked(false);
      for (let v = this.parentOf(node); v >= 0; v = this.parentOf(v)) this.open.add(this.idOf(v));
      this.rebuild();
      this.scrollTo(node);
    }
    this.paint();
  }

  /** Opens every brace down to a level: 1 shows the areas, 2 their hubs, and so on. */
  setLevel(level: number): void {
    const { scrollTop, scrollHeight } = this.scroller;
    this.open = this.openToLevel(level);
    this.rebuild();
    this.scroller.scrollTop = (scrollTop / Math.max(1, scrollHeight)) * this.scroller.scrollHeight;
    if (this.selected >= 0 && this.layout?.entryOf.has(this.selected)) this.scrollTo(this.selected);
    this.paint();
  }

  /** Leaves only the marked notes and the path to each, all open. Turning it off brings the chart back. */
  setOnlyMarked(on: boolean): void {
    if (on === this.onlyMarked) return;
    this.onlyMarked = on;
    if (on) {
      this.openBefore = this.open;
      this.open = this.openToLevel(Infinity);
    } else if (this.openBefore) {
      this.open = this.openBefore;
      this.openBefore = undefined;
    }
    this.rebuild();
    this.scroller.scrollTo(0, 0);
    this.paint();
  }

  /** Shows the whole chart, or as much of it as stays legible. */
  fit(): void {
    if (!this.layout) return;
    const width = (this.scroller.clientWidth - PAD.left - PAD.right) / Math.max(1, this.layout.width);
    const height = (this.scroller.clientHeight - PAD.top - PAD.bottom) / Math.max(1, this.layout.height);
    this.zoomTo(Math.min(1, width, height));
    this.scroller.scrollTo(0, 0);
    this.paint();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.root.remove();
    this.container.remove();
  }

  // ── What is drawn ─────────────────────────────────────────────────────────────────────────────

  private rebuild(): void {
    const { model } = this;
    if (!model) return;
    const keep = this.keep();
    const tree = keep || !this.whole ? synopticTree(model, keep) : this.whole;
    this.tree = tree;
    this.countInside(tree);
    this.layout = computeSynoptic(
      tree,
      (v) => this.open.has(this.idOf(v)),
      (v, depth, open) => this.measure(v, depth, open),
    );
    this.rows.clear();
    this.braces.clear();
    this.shownY.clear();
    this.rowLayer.replaceChildren();
    this.braceLayer.replaceChildren();
    this.resizeSheet();
    this.drawPanel();
    this.drawLevels();
    this.paint();
  }

  private keep(): Set<number> | undefined {
    if (!this.onlyMarked || !this.model || !this.review) return undefined;
    const marked = [...this.review.byNode.keys()].filter((v) => this.issuesOf(v).length > 0);
    return withAncestors(this.model, marked);
  }

  private issuesOf(node: number): Issue[] {
    return (this.review?.byNode.get(node) ?? []).filter((issue) => this.shownKinds.has(issue.kind));
  }

  /** Totals for the closed braces: a problem inside a closed brace must not go unseen. */
  private countInside(tree: SynopticTree): void {
    this.inside = new Array<number>(tree.children.length).fill(0);
    this.markedInside = new Array<number>(tree.children.length).fill(0);
    const visit = (v: number): void => {
      for (const c of tree.children[v]) {
        visit(c);
        this.inside[v] += this.inside[c] + (this.model?.nodes[c]?.path ? 1 : 0);
        this.markedInside[v] += this.markedInside[c] + (this.issuesOf(c).length > 0 ? 1 : 0);
      }
    };
    for (const r of tree.roots) visit(r);
  }

  /** Draws the rows and braces on screen, slides open titles into view and drops what scrolled away. */
  private paint(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    const { layout } = this;
    // A hidden tab has no size: everything would count as off screen.
    if (!layout || this.scroller.clientHeight === 0) return;
    const top = (this.scroller.scrollTop - PAD.top) / this.scale;
    const bottom = top + this.scroller.clientHeight / this.scale;
    const margin = OVERSCAN / this.scale;

    for (const entry of layout.entries) {
      if (entry.bottom < top - margin || entry.top > bottom + margin) {
        this.dropRow(entry.node);
        continue;
      }
      const y = titleY(entry, top + 6, bottom - 6);
      let row = this.rows.get(entry.node);
      if (!row) {
        row = this.buildRow(entry);
        this.rows.set(entry.node, row);
        this.rowLayer.appendChild(row);
      }
      if (this.shownY.get(entry.node) !== y) {
        this.shownY.set(entry.node, y);
        row.style.transform = `translate(${entry.x}px, ${y - entry.height / 2}px)`;
        if (entry.braceX !== undefined) this.drawBrace(entry, y);
      }
      row.classList.toggle("is-selected", entry.node === this.selected);
      row.setAttribute("aria-selected", String(entry.node === this.selected));
    }
    if (this.selected >= 0 && this.rows.has(this.selected)) {
      this.scroller.setAttribute("aria-activedescendant", this.rowId(this.selected));
    } else {
      this.scroller.removeAttribute("aria-activedescendant");
    }
    this.drawOtherParents();
    this.drawCard();
  }

  private schedulePaint(): void {
    if (this.raf === 0) this.raf = requestAnimationFrame(() => this.paint());
  }

  private dropRow(node: number): void {
    this.rows.get(node)?.remove();
    this.rows.delete(node);
    for (const path of this.braces.get(node) ?? []) path.remove();
    this.braces.delete(node);
    this.shownY.delete(node);
  }

  private buildRow(entry: SynopticEntry): HTMLElement {
    const { node, depth } = entry;
    const info = this.model?.nodes[node];
    const open = entry.braceX !== undefined;
    const row = document.createElement("div");
    row.className = `sbg-row sbg-level-${Math.min(depth, 3)}`;
    row.id = this.rowId(node);
    row.dataset.node = String(node);
    row.style.height = `${entry.height}px`;
    row.setAttribute("role", "treeitem");
    row.setAttribute("aria-level", String(depth + 1));
    if (this.hasChildren(node)) row.setAttribute("aria-expanded", String(open));
    if (node === this.tree?.loose) row.classList.add("is-group");
    else if (!info) row.classList.add("is-own");
    else if (isTopic(info)) row.classList.add("is-hub");
    if (info?.status && DIM_STATUSES.has(info.status)) row.classList.add("is-dim");

    const name = el("span", "sbg-name", row, this.titleOf(node));
    name.dataset.act = info?.path ? "open" : "fold";
    if (open) name.style.maxWidth = `${MAX_OPEN_TITLE + TITLE_PADDING}px`;

    const [first, ...rest] = this.issuesOf(node);
    if (first) {
      name.classList.add("is-marked");
      name.style.setProperty("--sbg-mark", `var(--sbg-${first.kind})`);
    }
    for (const issue of rest) el("i", "sbg-dot", row).style.setProperty("--sbg-mark", `var(--sbg-${issue.kind})`);

    const also = this.alsoText(node);
    if (also) {
      const tag = el("span", "sbg-also", row, also);
      tag.dataset.act = "also";
    }
    if (this.hasChildren(node) && !open) {
      const fold = el("span", "sbg-fold", row);
      fold.dataset.act = "fold";
      el("span", "sbg-fold-brace", fold, "{");
      fold.append(this.foldText(node));
    }
    return row;
  }

  private drawBrace(entry: SynopticEntry, tip: number): void {
    if (entry.braceX === undefined) return;
    let paths = this.braces.get(entry.node);
    if (!paths) {
      // A wide invisible stroke under the ink makes a thin brace easy to click.
      paths = ["sbg-brace-hit", `sbg-brace sbg-brace-${Math.min(entry.depth, 3)}`].map((cls) => {
        const path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("class", cls);
        path.dataset.node = String(entry.node);
        path.dataset.act = "fold";
        this.braceLayer.appendChild(path);
        return path;
      });
      this.braces.set(entry.node, paths);
    }
    const inset = 3;
    const d = bracePath(entry.braceX, SYNOPTIC_METRICS.braceWidth, entry.top + inset, entry.bottom - inset, tip);
    for (const path of paths) path.setAttribute("d", d);
  }

  /** A dotted line from the note in focus to each parent it is not drawn under. */
  private drawOtherParents(): void {
    this.linkLayer.replaceChildren();
    const focus = this.hovered >= 0 ? this.hovered : this.selected;
    const from = this.layout?.entryOf.get(focus);
    if (!from || !this.model || !this.layout) return;
    for (const parent of this.otherParents(focus)) {
      // A parent inside a closed brace: point to the brace that hides it.
      let target = parent;
      while (target >= 0 && !this.layout.entryOf.has(target)) target = this.parentOf(target);
      const to = this.layout.entryOf.get(target);
      if (!to || (target !== parent && this.isUnder(focus, target))) continue;
      const x0 = from.x - 2;
      const y0 = this.shownY.get(focus) ?? from.y;
      const x1 = to.x + 14;
      const targetY = this.shownY.get(target) ?? to.y;
      const y1 = targetY + (y0 > targetY ? 1 : -1) * (to.height / 2 - 2);
      const bend = Math.min(130, Math.max(40, Math.abs(y1 - y0) * 0.35));
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("class", "sbg-other-parent");
      path.setAttribute("d", `M${x0} ${y0}C${x0 - bend} ${y0} ${x1} ${y1 + (y0 > y1 ? bend : -bend)} ${x1} ${y1}`);
      this.linkLayer.appendChild(path);
    }
  }

  private drawCard(): void {
    const node = this.hovered >= 0 ? this.hovered : this.explainSelected ? this.selected : -1;
    const row = this.rows.get(node);
    const info = this.model?.nodes[node];
    if (!row || !info || !this.model) {
      this.tooltip.classList.remove("is-visible");
      return;
    }
    this.tooltip.replaceChildren();
    el("div", "sbg-card-title", this.tooltip, this.titleOf(node));
    const facts = [
      info.type,
      info.status,
      `${info.degree} ${info.degree === 1 ? "link" : "links"}`,
      info.mtime ? `edited ${timeAgo(info.mtime, this.now)}` : undefined,
    ];
    if (!info.virtual) el("div", "sbg-card-facts", this.tooltip, facts.filter(Boolean).join(" · "));
    const others = this.otherParents(node).map((p) => this.titleOf(p));
    if (others.length) el("div", "sbg-card-facts", this.tooltip, `Also in ${others.join(", ")}`);
    for (const issue of this.issuesOf(node)) {
      const item = el("div", "sbg-card-issue", this.tooltip);
      item.style.setProperty("--sbg-mark", `var(--sbg-${issue.kind})`);
      el("b", "", item, ISSUE_INFO[issue.kind].name);
      el("p", "", item, issue.text);
    }

    // Under the title, or above it when there is no room; never past the right edge.
    const name = (row.firstElementChild as HTMLElement).getBoundingClientRect();
    const bounds = this.root.getBoundingClientRect();
    const card = this.tooltip.getBoundingClientRect();
    const below = name.bottom - bounds.top + 6;
    const above = name.top - bounds.top - card.height - 6;
    const x = Math.max(8, Math.min(name.left - bounds.left, bounds.width - card.width - 8));
    this.tooltip.style.left = `${x}px`;
    this.tooltip.style.top = `${below + card.height > bounds.height - 8 && above > 8 ? above : below}px`;
    const view = this.scroller.getBoundingClientRect();
    const onScreen = name.bottom > view.top && name.top < view.bottom && name.left < view.right;
    this.tooltip.classList.toggle("is-visible", onScreen);
  }

  private drawPanel(): void {
    if (!this.review || !this.model) return;
    const total = this.review.byNode.size;
    this.reviewButton.textContent = total ? `Review · ${total}` : "Review";
    this.panel.replaceChildren();
    el("h3", "sbg-panel-title", this.panel, "Review");
    if (this.model.mode === "folders") {
      el("p", "sbg-panel-text", this.panel, "This vault has no hubs, so the chart follows its folders. There are no parent links to review.");
      return;
    }
    if (total === 0) {
      el("p", "sbg-panel-text", this.panel, "Nothing to review: every note reaches the root and every parent lists its notes.");
      return;
    }
    for (const kind of ISSUE_KINDS) {
      const count = this.review.counts[kind];
      const on = this.shownKinds.has(kind);
      const button = el("button", `sbg-kind${on ? " is-on" : ""}`, this.panel);
      button.type = "button";
      button.disabled = count === 0;
      button.setAttribute("aria-pressed", String(on));
      button.style.setProperty("--sbg-mark", `var(--sbg-${kind})`);
      const head = el("span", "sbg-kind-head", button);
      el("span", "sbg-kind-name", head, ISSUE_INFO[kind].name);
      el("span", "sbg-kind-count", head, String(count));
      el("span", "sbg-kind-hint", button, ISSUE_INFO[kind].hint);
      button.addEventListener("click", () => {
        if (on) this.shownKinds.delete(kind);
        else this.shownKinds.add(kind);
        this.rebuild();
      });
    }
    const label = el("label", "sbg-only", this.panel);
    const box = el("input", "", label);
    box.type = "checkbox";
    box.checked = this.onlyMarked;
    box.addEventListener("change", () => this.setOnlyMarked(box.checked));
    label.append("Only marked notes");
  }

  private showPanel(show: boolean): void {
    this.panelShown = show;
    this.panel.hidden = !show;
    this.reviewButton.setAttribute("aria-expanded", String(show));
    this.reviewButton.classList.toggle("is-active", show);
  }

  private drawLevels(): void {
    this.levels.replaceChildren();
    el("span", "sbg-levels-name", this.levels, "Levels");
    const deepest = this.tree?.depth ?? 0;
    for (let level = 1; level <= deepest; level++) {
      const last = level === deepest;
      const button = this.barButton(this.levels, last ? "All" : String(level), `Open ${last ? "every level" : `${level} ${level === 1 ? "level" : "levels"}`}`, () =>
        this.setLevel(level),
      );
      button.classList.toggle("is-active", this.isAtLevel(level));
    }
  }

  // ── The tree, by id ───────────────────────────────────────────────────────────────────────────

  private idOf(node: number): string {
    const { model, whole } = this;
    if (!model || !whole) return LOOSE_ID;
    const hub = hubOfGroup(whole, node);
    return hub >= 0 ? OWN_ID + model.nodes[hub].id : (model.nodes[node]?.id ?? LOOSE_ID);
  }

  private indexOf(id: string): number {
    const { model, whole } = this;
    if (!model || !whole) return -1;
    if (id === LOOSE_ID) return whole.loose;
    const isGroup = id.startsWith(OWN_ID);
    const node = model.nodes.findIndex((n) => n.id === (isGroup ? id.slice(OWN_ID.length) : id));
    return isGroup && node >= 0 ? ownGroup(whole, node) : node;
  }

  private rowId(node: number): string {
    return `sbg-row-${node}`;
  }

  private titleOf(node: number): string {
    if (!this.model) return "";
    if (node === this.model.root) return this.rootTitle;
    return this.model.nodes[node]?.title ?? (node === this.whole?.loose ? LOOSE_TITLE : OWN_TITLE);
  }

  private hasChildren(node: number): boolean {
    return (this.tree?.children[node]?.length ?? 0) > 0;
  }

  /** The entry a node hangs from on the chart: its parent, or the group that gathers it. */
  private parentOf(node: number): number {
    return this.whole?.parents[node] ?? -1;
  }

  private otherParents(node: number): number[] {
    const info = this.model?.nodes[node];
    return info && info.parent >= 0 ? info.parents.filter((p) => p !== info.parent) : [];
  }

  private isUnder(node: number, ancestor: number): boolean {
    let v = this.parentOf(node);
    while (v >= 0 && v !== ancestor) v = this.parentOf(v);
    return v >= 0;
  }

  private openToLevel(level: number): Set<string> {
    const open = new Set<string>();
    this.whole?.levels.forEach((depth, v) => {
      if (depth >= 0 && depth < level && this.whole?.children[v].length) open.add(this.idOf(v));
    });
    // The group of notes with no path to the root sits beside the root, and it is usually short.
    if (level > 0) open.add(LOOSE_ID);
    return open;
  }

  private isAtLevel(level: number): boolean {
    if (!this.tree) return false;
    return this.tree.levels.every((depth, v) => {
      if (depth < 0 || !this.hasChildren(v)) return true;
      return this.open.has(this.idOf(v)) === depth < level;
    });
  }

  // ── Text ──────────────────────────────────────────────────────────────────────────────────────

  private alsoText(node: number): string | undefined {
    const others = this.otherParents(node);
    if (others.length === 0) return undefined;
    return `also in ${this.titleOf(others[0])}${others.length > 1 ? ` +${others.length - 1}` : ""}`;
  }

  private foldText(node: number): string {
    const marked = this.markedInside[node];
    return `${this.inside[node]}${marked ? ` · ${marked} marked` : ""}`;
  }

  /** Width of everything on a title's row; it must follow buildRow and the .sbg-row styles. */
  private measure(node: number, depth: number, open: boolean): number {
    const title = this.textWidth(this.titleOf(node), this.fontOf(node, depth));
    let width = (open ? Math.min(title, MAX_OPEN_TITLE) : title) + TITLE_PADDING;
    width += Math.max(0, this.issuesOf(node).length - 1) * DOT_WIDTH;
    const also = this.alsoText(node);
    if (also) width += PART_GAP + this.textWidth(also, SMALL_FONT);
    if (this.hasChildren(node) && !open) width += PART_GAP + 14 + this.textWidth(this.foldText(node), SMALL_FONT);
    return Math.ceil(width);
  }

  private fontOf(node: number, depth: number): string {
    if (node === this.tree?.loose) return HUB_FONTS[1];
    const info = this.model?.nodes[node];
    const fonts = info && isTopic(info) ? HUB_FONTS : NOTE_FONTS;
    return `${info ? "" : "italic "}${fonts[Math.min(depth, fonts.length - 1)]}`;
  }

  private textWidth(text: string, font: string): number {
    const key = `${font}|${text}`;
    let width = this.textWidths.get(key);
    if (width === undefined) {
      this.pen.font = `${font} ${getComputedStyle(this.sheet).fontFamily}`;
      width = this.pen.measureText(text).width;
      this.textWidths.set(key, width);
    }
    return width;
  }

  // ── Moving around ─────────────────────────────────────────────────────────────────────────────

  private toggle(node: number): void {
    if (!this.hasChildren(node) || !this.layout) return;
    const id = this.idOf(node);
    const before = this.layout.entryOf.get(node);
    const screenY = (this.shownY.get(node) ?? before?.y ?? 0) * this.scale - this.scroller.scrollTop;
    if (this.open.has(id)) this.open.delete(id);
    else this.open.add(id);
    this.hovered = -1;
    this.rebuild();

    // Keep the title under the pointer, and as much of what just opened on screen as fits.
    const entry = this.layout.entryOf.get(node);
    if (!entry) return;
    const view = this.scroller.clientHeight;
    const bandTop = entry.top * this.scale;
    const bandBottom = entry.bottom * this.scale + PAD.top + PAD.bottom;
    let scrollTop = entry.y * this.scale - screenY;
    if (entry.braceX !== undefined) scrollTop = Math.min(Math.max(scrollTop, bandBottom - view), bandTop);
    this.scroller.scrollTop = scrollTop;
    if (entry.braceX !== undefined) this.showColumnAfter(entry);
    this.paint();
  }

  /** Scrolls right when the titles a brace just opened would start outside the window. */
  private showColumnAfter(entry: SynopticEntry): void {
    const x = PAD.left + ((entry.braceX ?? 0) + SYNOPTIC_METRICS.braceWidth) * this.scale;
    const wanted = x + Math.min(260 * this.scale, this.scroller.clientWidth * 0.5);
    const hidden = wanted - (this.scroller.scrollLeft + this.scroller.clientWidth);
    if (hidden > 0) this.scroller.scrollLeft += hidden;
  }

  private scrollTo(node: number): void {
    const entry = this.layout?.entryOf.get(node);
    if (!entry) return;
    const { clientWidth, clientHeight, scrollLeft } = this.scroller;
    this.scroller.scrollTop = PAD.top + entry.y * this.scale - clientHeight / 2;
    const x = PAD.left + entry.x * this.scale;
    if (x < scrollLeft + PAD.left || x > scrollLeft + clientWidth * 0.6) this.scroller.scrollLeft = x - clientWidth * 0.3;
  }

  /** Moves the scroll just enough to see a title: for the arrow keys. */
  private nudgeTo(node: number): void {
    const entry = this.layout?.entryOf.get(node);
    if (!entry) return;
    const view = this.scroller;
    const y = PAD.top + entry.y * this.scale;
    const x = PAD.left + entry.x * this.scale;
    const open = entry.braceX !== undefined;
    // An open title slides along with the scroll, so it only has to have its band on screen.
    const top = open ? PAD.top + entry.top * this.scale : y;
    const bottom = open ? PAD.top + entry.bottom * this.scale : y;
    if (bottom < view.scrollTop + 40) view.scrollTop = bottom - 40;
    else if (top > view.scrollTop + view.clientHeight - 40) view.scrollTop = top - view.clientHeight + 40;
    if (x < view.scrollLeft + 10) view.scrollLeft = x - PAD.left;
    else if (x > view.scrollLeft + view.clientWidth * 0.75) view.scrollLeft = x - view.clientWidth * 0.5;
  }

  /** Zooms keeping a point of the window still: the pointer, or the center. */
  private zoomTo(scale: number, at?: { x: number; y: number }): void {
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
    const point = at ?? { x: this.scroller.clientWidth / 2, y: this.scroller.clientHeight / 2 };
    const x = (this.scroller.scrollLeft + point.x - PAD.left) / this.scale;
    const y = (this.scroller.scrollTop + point.y - PAD.top) / this.scale;
    this.scale = next;
    this.resizeSheet();
    this.scroller.scrollLeft = x * next + PAD.left - point.x;
    this.scroller.scrollTop = y * next + PAD.top - point.y;
    this.zoomLabel.textContent = `${Math.round(next * 100)}%`;
    this.paint();
  }

  private resizeSheet(): void {
    if (!this.layout) return;
    this.sizer.style.width = `${PAD.left + this.layout.width * this.scale + PAD.right}px`;
    this.sizer.style.height = `${PAD.top + this.layout.height * this.scale + PAD.bottom}px`;
    this.sheet.style.transform = `translate(${PAD.left}px, ${PAD.top}px) scale(${this.scale})`;
  }

  private barButton(parent: HTMLElement, text: string, label: string, onClick: () => void): HTMLButtonElement {
    const button = el("button", "sbg-button", parent, text);
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", onClick);
    return button;
  }

  // ── Pointer and keyboard ──────────────────────────────────────────────────────────────────────
  // Every listener hangs from an element inside `root`, so removing it is all the cleanup they need.

  private listen(): void {
    const { scroller } = this;
    scroller.addEventListener("scroll", () => this.schedulePaint(), { passive: true });
    scroller.addEventListener(
      "wheel",
      (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        const box = scroller.getBoundingClientRect();
        // A trackpad pinch arrives as many small steps, a mouse wheel as a few big ones.
        const step = Math.max(-60, Math.min(60, event.deltaY));
        this.zoomTo(this.scale * Math.exp(-step * 0.004), { x: event.clientX - box.left, y: event.clientY - box.top });
      },
      { passive: false },
    );

    scroller.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.pointerType === "touch") return;
      this.pan = { x: event.clientX, y: event.clientY, left: scroller.scrollLeft, top: scroller.scrollTop, moved: false };
    });
    scroller.addEventListener("pointermove", (event) => {
      const { pan } = this;
      if (pan && event.buttons & 1) {
        const dx = event.clientX - pan.x;
        const dy = event.clientY - pan.y;
        if (!pan.moved && Math.hypot(dx, dy) > 5) {
          pan.moved = true;
          scroller.setPointerCapture(event.pointerId);
          scroller.classList.add("is-panning");
        }
        if (pan.moved) scroller.scrollTo(pan.left - dx, pan.top - dy);
        return;
      }
      const row = (event.target as Element).closest<HTMLElement>(".sbg-row");
      this.hover(row ? Number(row.dataset.node) : -1);
    });
    scroller.addEventListener("pointerleave", () => this.hover(-1));
    const endPan = () => scroller.classList.remove("is-panning");
    scroller.addEventListener("pointerup", endPan);
    scroller.addEventListener("pointercancel", endPan);
    scroller.addEventListener("click", (event) => {
      const moved = this.pan?.moved ?? false;
      this.pan = undefined;
      if (!moved) this.click(event);
    });
    this.root.addEventListener("keydown", (event) => {
      if (event.key === "/" && event.target !== this.search.input) {
        event.preventDefault();
        this.search.focus();
      }
    });
    scroller.addEventListener("keydown", (event) => this.onKey(event));
  }

  private hover(node: number): void {
    if (node === this.hovered) return;
    this.hovered = node;
    this.drawOtherParents();
    this.drawCard();
  }

  private click(event: MouseEvent): void {
    const target = (event.target as Element).closest<HTMLElement | SVGElement>("[data-act]");
    const holder = target?.closest<HTMLElement | SVGElement>("[data-node]");
    if (!target || !holder) {
      if (this.selected >= 0) this.select(-1, false);
      return;
    }
    const node = Number(holder.dataset.node);
    if (target.dataset.act === "fold") this.toggle(node);
    else if (target.dataset.act === "also") this.select(this.otherParents(node)[0], true);
    else this.openNote(node, event.ctrlKey || event.metaKey);
  }

  private openNote(node: number, newTab: boolean): void {
    const path = this.model?.nodes[node]?.path;
    if (!path) return;
    this.select(node, false);
    this.callbacks.onOpen(path, newTab);
  }

  private onKey(event: KeyboardEvent): void {
    if (!this.layout || !this.tree || event.altKey) return;
    const { entries, entryOf } = this.layout;
    const current = entryOf.get(this.selected);
    const go = (node: number | undefined) => {
      if (node === undefined || node < 0) return;
      this.hovered = -1;
      this.select(node, false);
      this.explainSelected = true;
      this.nudgeTo(node);
      this.paint();
    };
    const step = (by: number) => go(current ? entries[entries.indexOf(current) + by]?.node : entries[0]?.node);
    const zoom = event.ctrlKey || event.metaKey;

    switch (event.key) {
      case "ArrowDown":
        step(1);
        break;
      case "ArrowUp":
        step(-1);
        break;
      case "ArrowRight":
        if (!current) step(0);
        else if (current.braceX !== undefined) go(this.tree.children[current.node][0]);
        else this.toggle(current.node);
        break;
      case "ArrowLeft":
        if (!current) step(0);
        else if (current.braceX !== undefined) this.toggle(current.node);
        else go(current.parent);
        break;
      case " ":
        if (current) this.toggle(current.node);
        break;
      case "Enter":
        if (current) this.openNote(current.node, zoom);
        break;
      case "Escape":
        this.search.clear();
        this.select(-1, false);
        break;
      case "+":
      case "=":
        this.zoomTo(this.scale * 1.2);
        break;
      case "-":
        this.zoomTo(this.scale / 1.2);
        break;
      case "0":
        this.zoomTo(1);
        break;
      default:
        return;
    }
    event.preventDefault();
  }
}
