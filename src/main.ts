import { Plugin, WorkspaceLeaf } from "obsidian";
import type { ViewMode } from "./render/hud";
import { GalaxyView, VIEW_TYPE_GALAXY } from "./view";

export interface GalaxySettings {
  /** How the view draws the vault: a spiral galaxy or a brain. */
  mode: ViewMode;
}

const DEFAULT_SETTINGS: GalaxySettings = { mode: "galaxy" };

export default class SecondBrainGalaxyPlugin extends Plugin {
  galaxySettings: GalaxySettings = { ...DEFAULT_SETTINGS };

  override async onload(): Promise<void> {
    const saved = (await this.loadData()) as Partial<GalaxySettings> | null;
    this.galaxySettings = { mode: saved?.mode === "brain" ? "brain" : "galaxy" };

    this.registerView(VIEW_TYPE_GALAXY, (leaf) => new GalaxyView(leaf, this));

    this.addRibbonIcon("sparkles", "Open galaxy view", () => {
      void this.openGalaxy();
    });

    this.addCommand({
      id: "open-galaxy-view",
      name: "Open galaxy view",
      callback: () => {
        void this.openGalaxy("galaxy");
      },
    });
    this.addCommand({
      id: "open-brain-view",
      name: "Open brain view",
      callback: () => {
        void this.openGalaxy("brain");
      },
    });
    this.addCommand({
      id: "toggle-galaxy-brain",
      name: "Switch between galaxy and brain",
      callback: () => {
        void this.setMode(this.galaxySettings.mode === "brain" ? "galaxy" : "brain");
      },
    });
  }

  /** Saves the mode and redraws every open view with it. */
  async setMode(mode: ViewMode): Promise<void> {
    if (mode === this.galaxySettings.mode) return;
    this.galaxySettings.mode = mode;
    await this.saveData(this.galaxySettings);
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_GALAXY)) {
      if (leaf.view instanceof GalaxyView) leaf.view.redraw();
    }
  }

  /** Reuses the galaxy tab when one is open, so the GPU never renders two galaxies at once. */
  private async openGalaxy(mode?: ViewMode): Promise<void> {
    if (mode) await this.setMode(mode);
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIEW_TYPE_GALAXY)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE_GALAXY, active: true });
    }
    await workspace.revealLeaf(leaf);
  }
}
