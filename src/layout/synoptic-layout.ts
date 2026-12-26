import { isTopic, ownNotes } from "../model/own-notes";
import type { GalaxyModel } from "../model/types";

/**
 * Lays the vault out as a synoptic chart: a title, a brace, the titles it embraces, and so on to the right.
 *
 * Every note owns a horizontal band that nothing else enters, as tall as everything open inside it. That
 * is why a title without an open brace can run as long as it needs: braces line up with the longest open
 * title among siblings, not with every title of their level. Pure and deterministic; the renderer measures the text and says which braces are open.
 */
export interface SynopticTree {
  /** The root and, when some notes have no path to it, the "not connected" group. */
  roots: number[];
  /** Children per entry: sub-hubs first, then notes with children of their own, then the rest, in folder order. */
  children: number[][];
  /** The entry each one hangs from; −1 for the roots and for what is not on the chart. */
  parents: number[];
  /** Levels below the root; −1 for the "not connected" group and its notes. */
  levels: number[];
  /** The entry of the "not connected" group: one past the last node, so it never clashes with a note. */
  loose: number;
  /** Levels below the root, counting only what the tree holds. */
  depth: number;
}

/** The entry that gathers a hub's own notes. It depends only on the hub, so filtering the chart doesn't move it. */
export function ownGroup(tree: Pick<SynopticTree, "loose">, hub: number): number {
  return tree.loose + 1 + hub;
}

/** The hub whose own notes an entry gathers, or −1 when the entry is something else. */
export function hubOfGroup(tree: Pick<SynopticTree, "loose">, entry: number): number {
  return entry > tree.loose ? entry - tree.loose - 1 : -1;
}

/**
 * The model's tree as the chart draws it. With `keep`, only those nodes; the caller includes their ancestors.
 *
 * A hub with sub-hubs and many notes of its own gets one more entry, after the sub-hubs, that gathers those
 * notes: side by side they would all look like topics of the same rank.
 */
export function synopticTree(model: GalaxyModel, keep?: ReadonlySet<number>): SynopticTree {
  const { nodes } = model;
  const kept = (v: number) => !keep || keep.has(v);
  const branchesFirst = (list: number[]) => {
    const visible = list.filter(kept);
    const rank = (v: number) => (isTopic(nodes[v]) ? 0 : nodes[v].children.length > 0 ? 1 : 2);
    return [0, 1, 2].flatMap((r) => visible.filter((v) => rank(v) === r));
  };
  const loose = nodes.length;
  const children = nodes.map((n) => branchesFirst(n.children));
  children.push(branchesFirst(nodes.filter((n) => n.depth < 0).map((n) => n.index)));
  for (const node of nodes) {
    const own = branchesFirst(ownNotes(model, node));
    children.push(own); // at ownGroup(node)
    if (own.length === 0) continue;
    const gathered = new Set(own);
    children[node.index] = [...children[node.index].filter((v) => !gathered.has(v)), ownGroup({ loose }, node.index)];
  }
  const roots = kept(model.root) ? [model.root] : [];
  if (children[loose].length > 0) roots.push(loose);

  const parents = children.map(() => -1);
  const levels = children.map(() => -1);
  for (const v of children[loose]) parents[v] = loose;
  let depth = 0;
  const queue = roots.filter((r) => r !== loose);
  for (const r of queue) levels[r] = 0;
  for (let q = 0; q < queue.length; q++) {
    const v = queue[q];
    depth = Math.max(depth, levels[v]);
    for (const c of children[v]) {
      parents[c] = v;
      levels[c] = levels[v] + 1;
      queue.push(c);
    }
  }
  return { roots, children, parents, levels, loose, depth };
}

/** The nodes in `marked` and everything above them: what "only marked notes" leaves on the chart. */
export function withAncestors(model: GalaxyModel, marked: Iterable<number>): Set<number> {
  const keep = new Set<number>([model.root]);
  for (const start of marked) {
    for (let v = start; v >= 0 && !keep.has(v); v = model.nodes[v].parent) keep.add(v);
  }
  return keep;
}

export interface SynopticMetrics {
  /** Height of a title by depth; the last value repeats. */
  rowHeights: readonly number[];
  /** Air after an open brace, before the next title, by the depth of the titles it separates. */
  groupGaps: readonly number[];
  braceWidth: number;
  /** Between a title and its brace, and between the brace and the titles it embraces. */
  braceGap: number;
  /** Between the root's chart and the "not connected" group. */
  rootGap: number;
}

export const SYNOPTIC_METRICS: SynopticMetrics = {
  rowHeights: [44, 32, 27, 23],
  groupGaps: [0, 18, 12, 8],
  braceWidth: 18,
  braceGap: 9,
  rootGap: 40,
};

export interface SynopticEntry {
  node: number;
  /** The entry this one hangs from; −1 for the roots. */
  parent: number;
  depth: number;
  /** Left edge of the title. */
  x: number;
  /** Middle of the title when nothing pushes it; it may slide inside its band. */
  y: number;
  height: number;
  /** The band that belongs to this entry and everything open inside it. */
  top: number;
  bottom: number;
  /** Left edge of its brace, only when it is open. */
  braceX?: number;
}

export interface SynopticLayout {
  /** Every visible entry, from top to bottom and from left to right. */
  entries: SynopticEntry[];
  entryOf: Map<number, SynopticEntry>;
  width: number;
  height: number;
}

/**
 * @param isOpen whether an entry's brace is open; ignored for entries without children
 * @param measure width of a title in pixels, with everything drawn next to it
 */
export function computeSynoptic(
  tree: SynopticTree,
  isOpen: (node: number) => boolean,
  measure: (node: number, depth: number, open: boolean) => number,
  metrics: SynopticMetrics = SYNOPTIC_METRICS,
): SynopticLayout {
  const entries: SynopticEntry[] = [];
  const entryOf = new Map<number, SynopticEntry>();
  const openWidth = new Map<number, number>(); // widest open title among the children of each entry

  const place = (node: number, parent: number, depth: number, top: number): SynopticEntry => {
    const height = at(metrics.rowHeights, depth);
    const entry: SynopticEntry = { node, parent, depth, x: 0, y: top + height / 2, height, top, bottom: top + height };
    entries.push(entry);
    entryOf.set(node, entry);

    const children = tree.children[node];
    if (children.length === 0 || !isOpen(node)) return entry;
    openWidth.set(parent, Math.max(openWidth.get(parent) ?? 0, measure(node, depth, true)));
    entry.braceX = 0; // known once all its siblings are measured

    const first = entries.length;
    const gap = at(metrics.groupGaps, depth + 1);
    let y = top;
    let previousOpen = false;
    children.forEach((child, i) => {
      const willOpen = tree.children[child].length > 0 && isOpen(child);
      if (i > 0 && (previousOpen || willOpen)) y += gap;
      y = place(child, node, depth + 1, y).bottom;
      previousOpen = willOpen;
    });
    if (y - top < height) {
      // The children are shorter than the title: center them on it.
      const shift = (height - (y - top)) / 2;
      for (let i = first; i < entries.length; i++) {
        entries[i].y += shift;
        entries[i].top += shift;
        entries[i].bottom += shift;
      }
      y = top + height;
    }
    entry.bottom = y;
    entry.y = (top + y) / 2;
    return entry;
  };

  let bottom = 0;
  tree.roots.forEach((root, i) => {
    bottom = place(root, -1, 0, i === 0 ? 0 : bottom + metrics.rootGap).bottom;
  });

  // Parents come before their children, so each column is ready when it is needed.
  let width = 0;
  for (const entry of entries) {
    const above = entryOf.get(entry.parent);
    entry.x = above?.braceX === undefined ? 0 : above.braceX + metrics.braceWidth + metrics.braceGap;
    const open = entry.braceX !== undefined;
    if (open) entry.braceX = entry.x + (openWidth.get(entry.parent) ?? 0) + metrics.braceGap;
    width = Math.max(width, entry.x + measure(entry.node, entry.depth, open));
  }
  return { entries, entryOf, width, height: bottom };
}

/**
 * Where an open title sits: the middle of its band while that is on screen, otherwise as close to it as
 * the screen allows. Scrolling through a long brace, its title comes along.
 */
export function titleY(entry: SynopticEntry, viewTop: number, viewBottom: number): number {
  if (entry.braceX === undefined) return entry.y;
  const half = entry.height / 2;
  const y = Math.max(viewTop + half, Math.min(entry.y, viewBottom - half));
  return Math.max(entry.top + half, Math.min(y, entry.bottom - half));
}

/** SVG path of a curly brace from (x + width, top) to (x + width, bottom) with its tip at (x, tip). */
export function bracePath(x: number, width: number, top: number, bottom: number, tip: number): string {
  const spine = x + width * 0.5;
  const right = x + width;
  // Corners as round as the space allows, so a one-line brace and a tip near an end still look right.
  const upper = Math.min(width * 0.6, Math.max(0, tip - top) / 2);
  const lower = Math.min(width * 0.6, Math.max(0, bottom - tip) / 2);
  const n = (v: number) => Math.round(v * 10) / 10;
  return [
    `M${n(right)} ${n(top)}`,
    `Q${n(spine)} ${n(top)} ${n(spine)} ${n(top + upper)}`,
    `V${n(tip - upper)}`,
    `Q${n(spine)} ${n(tip)} ${n(x)} ${n(tip)}`,
    `Q${n(spine)} ${n(tip)} ${n(spine)} ${n(tip + lower)}`,
    `V${n(bottom - lower)}`,
    `Q${n(spine)} ${n(bottom)} ${n(right)} ${n(bottom)}`,
  ].join("");
}

function at(values: readonly number[], index: number): number {
  return values[Math.min(index, values.length - 1)];
}
