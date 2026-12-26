import { ItemView, TFile, WorkspaceLeaf, debounce } from "obsidian";
import { computeBrainLayout } from "./layout/brain-layout";
import { computeLayout } from "./layout/galaxy-layout";
import type VaultscapesPlugin from "./main";
import { buildGalaxyModel } from "./model/build";
import { readVault } from "./model/obsidian-source";
import { VIEW_MODES, type ViewMode } from "./render/chrome";
import { GalaxyRenderer } from "./render/galaxy-renderer";
import { SynopticRenderer } from "./render/synoptic-renderer";

export const VIEW_TYPE_GALAXY = "vaultscapes";

const ICONS: Record<ViewMode, string> = { galaxy: "sparkles", brain: "brain", synoptic: "braces" };

/** The Obsidian tab: reads the vault, builds the model and layout, and hands them to the renderer. */
export class GalaxyView extends ItemView {
  /** One renderer at a time: leaving the 3D views frees the GPU, and coming back starts them again. */
  private scene?: GalaxyRenderer;
  private chart?: SynopticRenderer;
  private isOpen = false;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly plugin: VaultscapesPlugin,
  ) {
    super(leaf);
  }

  override getViewType(): string {
    return VIEW_TYPE_GALAXY;
  }

  override getDisplayText(): string {
    return VIEW_MODES.find((v) => v.mode === this.plugin.galaxySettings.mode)?.name ?? "Vaultscapes";
  }

  override getIcon(): string {
    return ICONS[this.plugin.galaxySettings.mode];
  }

  /** Called after the mode changes. */
  redraw(): void {
    this.refresh();
  }

  override async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("sbg-view");
    this.isOpen = true;

    // Obsidian fires "resolved" once the link index is complete and again after every change,
    // so this both waits for startup and keeps the view live while you write.
    const refresh = debounce(() => this.refresh(), 1200, true);
    this.registerEvent(this.app.metadataCache.on("resolved", refresh));
    this.app.workspace.onLayoutReady(() => this.refresh());
  }

  override async onClose(): Promise<void> {
    this.isOpen = false;
    this.clearScene();
    this.clearChart();
    this.contentEl.empty();
  }

  private refresh(): void {
    if (!this.isOpen) return;
    const notes = readVault(this.app);
    const model = buildGalaxyModel(notes);
    const root = model.nodes[model.root];
    const rootTitle = model.mode === "hubs" ? root.title : this.app.vault.getName();
    const options = { rootTitle, now: Date.now() };
    const callbacks = {
      onOpen: (path: string, newTab: boolean) => this.openNote(path, newTab),
      onMode: (mode: ViewMode) => void this.plugin.setMode(mode),
    };

    const { mode } = this.plugin.galaxySettings;
    if (mode === "synoptic") {
      this.clearScene();
      this.chart ??= new SynopticRenderer(this.contentEl.createDiv(), callbacks);
      this.chart.setModel(model, options);
    } else {
      this.clearChart();
      this.scene ??= new GalaxyRenderer(this.contentEl.createDiv(), callbacks);
      this.scene.setGalaxy(model, mode === "brain" ? computeBrainLayout(model) : computeLayout(model), options);
    }
  }

  private clearScene(): void {
    this.scene?.dispose();
    this.scene = undefined;
  }

  private clearChart(): void {
    this.chart?.dispose();
    this.chart = undefined;
  }

  /** Opens a note in the last Markdown tab (so the view stays open), or a new tab with Ctrl/Cmd. */
  private openNote(path: string, newTab: boolean): void {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return;
    const reuse = newTab ? undefined : this.app.workspace.getLeavesOfType("markdown")[0];
    const leaf = reuse ?? this.app.workspace.getLeaf("tab");
    void leaf.openFile(file, { active: true });
  }
}
