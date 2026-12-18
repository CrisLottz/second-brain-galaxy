import { ItemView, WorkspaceLeaf } from "obsidian";

export const VIEW_TYPE_GALAXY = "second-brain-galaxy";

export class GalaxyView extends ItemView {
  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
  }

  override getViewType(): string {
    return VIEW_TYPE_GALAXY;
  }

  override getDisplayText(): string {
    return "Galaxy";
  }

  override getIcon(): string {
    return "sparkles";
  }

  override async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("sbg-view");
  }

  override async onClose(): Promise<void> {
    this.contentEl.empty();
  }
}
