import { Plugin, WorkspaceLeaf } from "obsidian";
import { GalaxyView, VIEW_TYPE_GALAXY } from "./view";

export default class SecondBrainGalaxyPlugin extends Plugin {
  override async onload(): Promise<void> {
    this.registerView(VIEW_TYPE_GALAXY, (leaf) => new GalaxyView(leaf));

    this.addRibbonIcon("sparkles", "Open galaxy view", () => {
      void this.openGalaxy();
    });

    this.addCommand({
      id: "open-galaxy-view",
      name: "Open galaxy view",
      callback: () => {
        void this.openGalaxy();
      },
    });
  }

  /** Reuses the galaxy tab when one is open, so the GPU never renders two galaxies at once. */
  private async openGalaxy(): Promise<void> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIEW_TYPE_GALAXY)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE_GALAXY, active: true });
    }
    await workspace.revealLeaf(leaf);
  }
}
