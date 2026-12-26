import type { GalaxyModel } from "../model/types";
import { searchTitles } from "./format";

/** The controls every view shares: the view switch and the search box. */
export type ViewMode = "galaxy" | "brain" | "synoptic";
/** The views drawn in 3D by GalaxyRenderer. */
export type SceneMode = Exclude<ViewMode, "synoptic">;

export const VIEW_MODES: ReadonlyArray<{ mode: ViewMode; name: string }> = [
  { mode: "galaxy", name: "Galaxy" },
  { mode: "brain", name: "Brain" },
  { mode: "synoptic", name: "Synoptic" },
];

/** Creates an element in its parent's document, so a view moved to its own window keeps working. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  parent: HTMLElement,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = parent.ownerDocument.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  parent.appendChild(node);
  return node;
}

/** The same for the parts of a drawing. */
export function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, parent: Element): SVGElementTagNameMap[K] {
  return parent.appendChild(parent.ownerDocument.createElementNS("http://www.w3.org/2000/svg", tag));
}

/** The Galaxy / Brain / Synoptic switch. */
export class ModeSwitch {
  private readonly buttons = new Map<ViewMode, HTMLButtonElement>();
  private current?: ViewMode;

  constructor(container: HTMLElement, onMode: (mode: ViewMode) => void) {
    const box = el("div", "sbg-modes", container);
    for (const { mode, name } of VIEW_MODES) {
      const button = el("button", "sbg-mode", box, name);
      button.type = "button";
      button.addEventListener("click", () => {
        if (mode !== this.current) onMode(mode);
      });
      this.buttons.set(mode, button);
    }
  }

  set(mode: ViewMode): void {
    this.current = mode;
    for (const [m, button] of this.buttons) {
      button.classList.toggle("is-active", m === mode);
      button.setAttribute("aria-pressed", String(m === mode));
    }
  }
}

/** Finds a note by title or path; arrows move through the results, Enter picks one. */
export class SearchBox {
  readonly input: HTMLInputElement;
  private readonly results: HTMLElement;
  private model?: GalaxyModel;
  private matches: number[] = [];
  private active = -1;

  constructor(
    container: HTMLElement,
    private readonly callbacks: { onPick(node: number): void; onClear(): void },
  ) {
    const box = el("div", "sbg-search", container);
    this.input = el("input", "sbg-search-input", box);
    this.input.type = "search";
    this.input.placeholder = "Search notes   /";
    this.input.spellcheck = false;
    this.results = el("div", "sbg-results", box);
    this.input.addEventListener("input", () => this.update());
    this.input.addEventListener("keydown", (event) => this.onKey(event));
    this.input.addEventListener("blur", () => window.setTimeout(() => this.hide(), 150));
  }

  setModel(model: GalaxyModel): void {
    this.model = model;
    this.update();
  }

  focus(): void {
    this.input.focus();
    this.input.select();
  }

  clear(): void {
    this.input.value = "";
    this.hide();
  }

  private update(): void {
    if (!this.model) return;
    const items = this.model.nodes.filter((n) => !n.virtual);
    this.matches = searchTitles(items, this.input.value);
    this.active = this.matches.length ? 0 : -1;
    this.results.replaceChildren();
    for (const [i, index] of this.matches.entries()) {
      const node = this.model.nodes[index];
      const row = el("div", "sbg-result", this.results);
      el("span", "sbg-result-title", row, node.title);
      const area = node.arm >= 0 ? this.model.arms[node.arm]?.name : "";
      if (area) el("span", "sbg-result-area", row, area);
      row.classList.toggle("is-active", i === this.active);
      row.addEventListener("mousedown", (event) => {
        event.preventDefault();
        this.pick(index);
      });
    }
    this.results.classList.toggle("is-visible", this.matches.length > 0);
  }

  private onKey(event: KeyboardEvent): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!this.matches.length) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      this.active = (this.active + step + this.matches.length) % this.matches.length;
      Array.from(this.results.children).forEach((row, i) => row.classList.toggle("is-active", i === this.active));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (this.active >= 0) this.pick(this.matches[this.active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      this.clear();
      this.input.blur();
      this.callbacks.onClear();
    }
    event.stopPropagation();
  }

  private pick(index: number): void {
    this.hide();
    this.input.blur();
    this.callbacks.onPick(index);
  }

  private hide(): void {
    this.results.classList.remove("is-visible");
  }
}
