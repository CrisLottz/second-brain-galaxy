import { isTopic, ownNotes } from "./own-notes";
import type { GalaxyModel, GalaxyNode } from "./types";

/**
 * Looks for weak spots in the tree of parent links, so the synoptic view can mark them.
 *
 * They are suggestions to look at, not errors to obey: a hub can be small on purpose, and a colleague's
 * note links to work more than to people. Pure and deterministic, like the model.
 */
export type IssueKind = "disconnected" | "redundant" | "unlisted" | "sparse" | "crowded" | "mixed" | "elsewhere";

/** From the most to the least serious: a note with several issues takes the color of the first one. */
export const ISSUE_KINDS: readonly IssueKind[] = [
  "disconnected",
  "redundant",
  "unlisted",
  "sparse",
  "crowded",
  "mixed",
  "elsewhere",
];

export interface Issue {
  kind: IssueKind;
  /** What is wrong and what would fix it, in one or two sentences. */
  text: string;
}

export interface Review {
  /** Issues per node index, most serious first. Only nodes with issues have an entry. */
  byNode: Map<number, Issue[]>;
  /** How many notes have each kind of issue. */
  counts: Record<IssueKind, number>;
}

/** A hub with this many notes or fewer says little that its parent couldn't. */
export const SPARSE_HUB = 2;
/** A hub with more notes than this is hard to scan: some of them probably share a topic. */
export const CROWDED_HUB = 30;
/** "Linked mostly elsewhere" needs this many links to other notes… */
export const ELSEWHERE_LINKS = 4;
/** …and this share of them in a single other area. */
export const ELSEWHERE_SHARE = 0.7;

/** Notes that link everywhere by nature, so their links say nothing about where a note belongs. */
const LINKS_EVERYWHERE = new Set(["hub", "log", "journal", "inbox"]);

export function reviewTree(model: GalaxyModel): Review {
  const byNode = new Map<number, Issue[]>();
  const counts = Object.fromEntries(ISSUE_KINDS.map((k) => [k, 0])) as Record<IssueKind, number>;
  // A vault read by folders has no parent links to review.
  if (model.mode === "folders") return { byNode, counts };

  const { nodes } = model;
  const listedBy = nodes.map(() => 0); // notes that name this one as a parent
  for (const node of nodes) for (const p of node.parents) listedBy[p] += 1;
  const ancestors = ancestorFinder(nodes);

  for (const node of nodes) {
    if (node.virtual) continue;
    const found = [
      disconnected(model, node),
      redundant(model, node, ancestors),
      unlisted(model, node),
      hubSize(model, node, listedBy[node.index]),
      elsewhere(model, node),
    ].filter((issue): issue is Issue => issue !== undefined);
    if (found.length === 0) continue;
    byNode.set(node.index, found);
    for (const issue of found) counts[issue.kind] += 1;
  }
  return { byNode, counts };
}

/** No path to the root, or a parent link that points to nothing. */
function disconnected(model: GalaxyModel, node: GalaxyNode): Issue | undefined {
  if (node.index === model.root) return undefined;
  const missing = node.brokenUp.map((name) => `“${name}”`).join(", ");
  if (node.parent >= 0) {
    if (!missing) return undefined;
    return { kind: "disconnected", text: `Names a parent that doesn't exist: ${missing}. Rename or remove that link.` };
  }
  if (isWaitingInInbox(node) || isToolFile(node)) return undefined;
  if (missing) return { kind: "disconnected", text: `Its parent doesn't exist: ${missing}. Point it to a real note.` };
  if (node.parents.length === 0) return { kind: "disconnected", text: "Has no parent. Give it the hub that lists it." };
  const parents = titles(model, node.parents);
  return { kind: "disconnected", text: `Never reaches the root: its parent, ${parents}, is disconnected or points back to it.` };
}

/** Lists a parent and also an ancestor of that parent, so one of the two links says nothing new. */
function redundant(model: GalaxyModel, node: GalaxyNode, ancestors: (v: number) => Set<number>): Issue | undefined {
  const extra: number[] = [];
  let closer = -1;
  for (const a of node.parents) {
    const below = node.parents.find((b) => b !== a && ancestors(b).has(a) && !ancestors(a).has(b));
    if (below === undefined) continue;
    extra.push(a);
    if (closer < 0 || ancestors(below).has(closer)) closer = below;
  }
  if (extra.length === 0) return undefined;
  const drawnTooHigh = extra.includes(node.parent) ? " It is drawn one level too high because of it." : "";
  return {
    kind: "redundant",
    text: `Lists ${titles(model, extra)} as a parent, but ${model.nodes[closer].title} already leads there.${drawnTooHigh}`,
  };
}

/** Links go both ways: a note names its parent, and the parent lists the note. */
function unlisted(model: GalaxyModel, node: GalaxyNode): Issue | undefined {
  const silent = node.parents.filter((p) => !model.nodes[p].linksTo.includes(node.index));
  if (silent.length === 0) return undefined;
  return { kind: "unlisted", text: `${titles(model, silent)} doesn't link to it. Add it to that note's list.` };
}

function hubSize(model: GalaxyModel, node: GalaxyNode, count: number): Issue | undefined {
  if (node.type !== "hub" || node.index === model.root) return undefined;
  if (count === 0) return { kind: "sparse", text: "An empty hub: no note names it as a parent." };
  if (count <= SPARSE_HUB) {
    return { kind: "sparse", text: `A hub with only ${count} ${count === 1 ? "note" : "notes"}. Its parent could list them.` };
  }
  if (count > CROWDED_HUB) {
    return { kind: "crowded", text: `${count} notes hang directly from this hub. Some may share a topic worth its own hub.` };
  }
  const own = ownNotes(model, node).length;
  if (own > 0) {
    const topics = node.children.filter((c) => isTopic(model.nodes[c])).length;
    const beside = topics === 1 ? "its only sub-hub" : `its ${topics} sub-hubs`;
    return {
      kind: "mixed",
      text: `${own} notes hang directly from it, beside ${beside}. Move each one into a sub-hub, or give them one of their own.`,
    };
  }
  return undefined;
}

/** Most of its links go to one other area. Links to hubs, logs and its own family don't count. */
function elsewhere(model: GalaxyModel, node: GalaxyNode): Issue | undefined {
  if (node.arm < 0 || (node.type && LINKS_EVERYWHERE.has(node.type))) return undefined;
  const { nodes } = model;
  const perArm = new Map<number, number>();
  let total = 0;
  for (const n of model.neighbors[node.index]) {
    const other = nodes[n];
    if (other.arm < 0 || (other.type && LINKS_EVERYWHERE.has(other.type))) continue;
    if (node.parents.includes(n) || other.parents.includes(node.index)) continue;
    total += 1;
    perArm.set(other.arm, (perArm.get(other.arm) ?? 0) + 1);
  }
  if (total < ELSEWHERE_LINKS) return undefined;
  const [arm, count] = [...perArm].reduce((best, entry) => (entry[1] > best[1] ? entry : best));
  if (arm === node.arm || count / total < ELSEWHERE_SHARE) return undefined;
  // A second parent in that area already says it belongs to both.
  if (node.parents.some((p) => nodes[p].arm === arm)) return undefined;
  return {
    kind: "elsewhere",
    text: `${count} of its ${total} links go to ${model.arms[arm].name}. It may belong there, or need a second parent.`,
  };
}

/** Every note above `v` through any of its parents, remembered. A cycle ends where it began. */
function ancestorFinder(nodes: GalaxyNode[]): (v: number) => Set<number> {
  const known = new Map<number, Set<number>>();
  return (v) => {
    let above = known.get(v);
    if (!above) {
      above = new Set<number>();
      const stack = [...nodes[v].parents];
      while (stack.length) {
        const p = stack.pop() as number;
        if (above.has(p)) continue;
        above.add(p);
        stack.push(...nodes[p].parents);
      }
      known.set(v, above);
    }
    return above;
  };
}

/** Captures have no parent until someone files them: that is what an inbox is for. */
function isWaitingInInbox(node: GalaxyNode): boolean {
  return node.type === "inbox" || /^[^/]*inbox[^/]*\//i.test(node.path ?? "");
}

/** README.md, CLAUDE.md, AGENTS.md… at the top of the vault are read by tools, not part of the notes. */
function isToolFile(node: GalaxyNode): boolean {
  return /^[A-Z][A-Z_-]+\.md$/.test(node.path ?? "");
}

function titles(model: GalaxyModel, indices: number[]): string {
  const names = indices.map((i) => model.nodes[i].title);
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
