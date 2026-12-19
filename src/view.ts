import { ItemView, TFile, WorkspaceLeaf, debounce } from "obsidian";
import { computeBrainLayout } from "./layout/brain-layout";
import { computeLayout } from "./layout/galaxy-layout";
import type SecondBrainGalaxyPlugin from "./main";
import { buildGalaxyModel } from "./model/build";
import { readVault } from "./model/obsidian-source";
import { GalaxyRenderer } from "./render/galaxy-renderer";

export const VIEW_TYPE_GALAXY = "second-brain-galaxy";

/** The Obsidian tab: reads the vault, builds the model and layout, and hands them to the renderer. */
export class GalaxyView extends ItemView {
  private renderer?: GalaxyRenderer;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly plugin: SecondBrainGalaxyPlugin,
  ) {
    super(leaf);
  }

  override getViewType(): string {
    return VIEW_TYPE_GALAXY;
  }

  override getDisplayText(): string {
    return this.plugin.galaxySettings.mode === "brain" ? "Brain" : "Galaxy";
  }

  override getIcon(): string {
    return this.plugin.galaxySettings.mode === "brain" ? "brain" : "sparkles";
  }

  /** Called after the mode changes. */
  redraw(): void {
    this.refresh();
  }

  override async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("sbg-view");
    const stage = this.contentEl.createDiv();
    this.renderer = new GalaxyRenderer(stage, {
      onOpen: (path, newTab) => this.openNote(path, newTab),
      onMode: (mode) => void this.plugin.setMode(mode),
    });

    // Obsidian fires "resolved" once the link index is complete and again after every change,
    // so this both waits for startup and keeps the galaxy live while you write.
    const refresh = debounce(() => this.refresh(), 1200, true);
    this.registerEvent(this.app.metadataCache.on("resolved", refresh));
    this.app.workspace.onLayoutReady(() => this.refresh());
  }

  override async onClose(): Promise<void> {
    this.renderer?.dispose();
    this.renderer = undefined;
    this.contentEl.empty();
  }

  private refresh(): void {
    if (!this.renderer) return;
    const notes = readVault(this.app);
    const model = buildGalaxyModel(notes);
    const layout = this.plugin.galaxySettings.mode === "brain" ? computeBrainLayout(model) : computeLayout(model);
    const root = model.nodes[model.root];
    const rootTitle = model.mode === "hubs" ? root.title : this.app.vault.getName();
    this.renderer.setGalaxy(model, layout, { rootTitle, now: Date.now() });
  }

  /** Opens a note in the last Markdown tab (so the galaxy stays open), or a new tab with Ctrl/Cmd. */
  private openNote(path: string, newTab: boolean): void {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return;
    const reuse = newTab ? undefined : this.app.workspace.getLeavesOfType("markdown")[0];
    const leaf = reuse ?? this.app.workspace.getLeaf("tab");
    void leaf.openFile(file, { active: true });
  }
}
