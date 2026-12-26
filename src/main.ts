import { Plugin, WorkspaceLeaf } from "obsidian";
import { VIEW_MODES, type ViewMode } from "./render/chrome";
import { GalaxyView, VIEW_TYPE_GALAXY } from "./view";

export interface GalaxySettings {
  /** How the view draws the vault: a spiral galaxy, a brain or a synoptic chart. */
  mode: ViewMode;
}

const DEFAULT_SETTINGS: GalaxySettings = { mode: "galaxy" };

export default class VaultscapesPlugin extends Plugin {
  galaxySettings: GalaxySettings = { ...DEFAULT_SETTINGS };

  override async onload(): Promise<void> {
    const saved = (await this.loadData()) as Partial<GalaxySettings> | null;
    const known = VIEW_MODES.find((v) => v.mode === saved?.mode);
    this.galaxySettings = { mode: known?.mode ?? DEFAULT_SETTINGS.mode };

    this.registerView(VIEW_TYPE_GALAXY, (leaf) => new GalaxyView(leaf, this));

    this.addRibbonIcon("sparkles", "Open Vaultscapes", () => {
      void this.openGalaxy();
    });

    for (const { mode, name } of VIEW_MODES) {
      this.addCommand({
        id: `open-${mode}-view`,
        name: `Open ${name.toLowerCase()} view`,
        callback: () => {
          void this.openGalaxy(mode);
        },
      });
    }
    this.addCommand({
      id: "next-view",
      name: "Switch to the next view",
      callback: () => {
        const current = VIEW_MODES.findIndex((v) => v.mode === this.galaxySettings.mode);
        void this.setMode(VIEW_MODES[(current + 1) % VIEW_MODES.length].mode);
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

  /** Reuses the plugin's tab when one is open, so the GPU never renders two galaxies at once. */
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
