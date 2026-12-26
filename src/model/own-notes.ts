import type { GalaxyModel, GalaxyNode } from "./types";

/** A hub with sub-hubs and more notes of its own than this mixes two levels: its topics get lost among them. */
export const MIXED_HUB = 5;

/** A hub note, or a folder when the vault is read by folders. A note with notes under it is still a note. */
export function isTopic(node: GalaxyNode): boolean {
  return node.type === "hub" || node.virtual;
}

/**
 * The notes that hang directly from a hub, beside its sub-hubs, when there are enough of them to hide
 * those sub-hubs. Empty when the hub has no sub-hubs or only a few notes of its own.
 */
export function ownNotes(model: GalaxyModel, node: GalaxyNode): number[] {
  const own = node.children.filter((c) => !isTopic(model.nodes[c]));
  return own.length > MIXED_HUB && own.length < node.children.length ? own : [];
}
