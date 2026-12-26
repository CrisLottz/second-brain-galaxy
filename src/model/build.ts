import type { GalaxyArm, GalaxyModel, GalaxyNode, ModelOptions, VaultNote } from "./types";

/**
 * Turns the vault's notes into the galaxy's tree: a root, one arm per area, clusters, a core and a halo.
 *
 * Hubs mode (the second-brain structure): the root is a hub with no `up`; every note hangs from the first
 * parent in its `up` that leads to the root; the root's hub children are the arms. Notes that never reach
 * the root (inbox captures, broken `up`, cycles) float in the halo.
 *
 * Folders mode (any other vault): the folder tree plays the same role, with folders as invisible anchors.
 *
 * Pure and deterministic: notes are sorted by path first, so the same vault always gives the same model.
 */
export function buildGalaxyModel(input: VaultNote[], options: ModelOptions = {}): GalaxyModel {
  const excluded = (options.excludedFolders ?? []).map(normalizeFolder).filter((f) => f.length > 0);
  const notes = input
    .filter((n) => !isTemplate(n) && !isInFolders(n.path, excluded))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const indexOf = new Map(notes.map((n, i) => [n.path, i]));

  const nodes: GalaxyNode[] = notes.map((n, i) => ({
    index: i,
    id: n.path,
    title: n.title,
    path: n.path,
    virtual: false,
    type: n.type,
    status: n.status,
    parent: -1,
    parents: [],
    brokenUp: n.brokenUp ?? [],
    children: [],
    depth: -1,
    arm: -1,
    region: "halo",
    isHub: n.type === "hub",
    backlinks: 0,
    degree: 0,
    linksTo: [],
    mtime: n.mtime,
    brainRegion: n.brainRegion,
  }));

  // Parents named in `up` that exist (after exclusions) and are not the note itself, in order.
  const ups = notes.map((n, i) =>
    n.up.map((p) => indexOf.get(p)).filter((p): p is number => p !== undefined && p !== i),
  );
  nodes.forEach((node, i) => (node.parents = ups[i]));

  const grouping = options.grouping ?? "auto";
  const rootNote = grouping === "folders" ? -1 : findRoot(notes, ups, indexOf, options.rootPath);

  let model: Pick<GalaxyModel, "mode" | "root" | "arms">;
  if (rootNote >= 0) {
    attachByUp(nodes, ups, rootNote);
    model = { mode: "hubs", root: rootNote, arms: assignArms(nodes, rootNote) };
  } else {
    const root = attachByFolders(nodes, notes);
    model = { mode: "folders", root, arms: assignArms(nodes, root) };
  }

  const { edges, neighbors } = linkNotes(nodes, notes, ups, indexOf);
  return { ...model, nodes, edges, neighbors };
}

/** The root: the configured note, or the hub with no parent that has the most notes hanging from it. */
function findRoot(
  notes: VaultNote[],
  ups: number[][],
  indexOf: Map<string, number>,
  rootPath: string | undefined,
): number {
  if (rootPath) {
    const configured = indexOf.get(rootPath);
    if (configured !== undefined) return configured;
  }
  const childCount = new Array<number>(notes.length).fill(0);
  for (const parents of ups) for (const p of new Set(parents)) childCount[p] += 1;

  let best = -1;
  notes.forEach((note, i) => {
    if (note.type !== "hub" || ups[i].length > 0 || childCount[i] < 2) return;
    if (best < 0 || childCount[i] > childCount[best]) best = i; // ties keep the first path
  });
  return best;
}

/**
 * Gives every note the first parent in its `up` that leads to the root.
 * A parent still being resolved means a cycle, so that candidate is skipped and the next one is tried.
 * Passes repeat until nothing changes, so a note whose first choice was cut by a cycle in one pass
 * can still attach once the rest of its chain has.
 */
function attachByUp(nodes: GalaxyNode[], ups: number[][], root: number): void {
  const n = nodes.length;
  const attached = new Uint8Array(n);
  const parent = new Int32Array(n).fill(-1);
  attached[root] = 1;

  let changed = true;
  while (changed) {
    changed = false;
    const state = new Uint8Array(n); // 0 = not seen this pass, 1 = resolving, 2 = resolved
    const visit = (v: number): boolean => {
      if (attached[v]) return true;
      if (state[v] !== 0) return false;
      state[v] = 1;
      for (const p of ups[v]) {
        if (visit(p)) {
          parent[v] = p;
          attached[v] = 1;
          changed = true;
          break;
        }
      }
      state[v] = 2;
      return attached[v] === 1;
    };
    for (let v = 0; v < n; v++) visit(v);
  }

  for (let v = 0; v < n; v++) {
    nodes[v].parent = parent[v];
    if (parent[v] >= 0) nodes[parent[v]].children.push(v);
  }
  setDepths(nodes, root);
}

/** Builds invisible folder nodes and hangs every note from its folder. Returns the root's index. */
function attachByFolders(nodes: GalaxyNode[], notes: VaultNote[]): number {
  const folderIndex = new Map<string, number>();
  const addFolder = (folder: string): number => {
    const known = folderIndex.get(folder);
    if (known !== undefined) return known;
    const slash = folder.lastIndexOf("/");
    const parent = folder === "" ? -1 : addFolder(slash < 0 ? "" : folder.slice(0, slash));
    const index = nodes.length;
    nodes.push({
      index,
      id: folder === "" ? "folder:/" : `folder:${folder}`,
      title: folder === "" ? "Vault" : folder.slice(slash + 1),
      virtual: true,
      parent,
      parents: [],
      brokenUp: [],
      children: [],
      depth: -1,
      arm: -1,
      region: "core",
      isHub: true,
      backlinks: 0,
      degree: 0,
      linksTo: [],
      mtime: 0,
    });
    if (parent >= 0) nodes[parent].children.push(index);
    folderIndex.set(folder, index);
    return index;
  };

  const root = addFolder("");
  notes.forEach((note, i) => {
    const slash = note.path.lastIndexOf("/");
    const folder = addFolder(slash < 0 ? "" : note.path.slice(0, slash));
    nodes[i].parent = folder;
    nodes[folder].children.push(i);
  });
  setDepths(nodes, root);
  return root;
}

function setDepths(nodes: GalaxyNode[], root: number): void {
  const queue = [root];
  nodes[root].depth = 0;
  nodes[root].region = "core";
  for (let q = 0; q < queue.length; q++) {
    const v = queue[q];
    for (const c of nodes[v].children) {
      nodes[c].depth = nodes[v].depth + 1;
      queue.push(c);
    }
  }
  for (const node of nodes) if (node.children.length > 0) node.isHub = true;
}

/**
 * The root's children that have notes under them become the arms, ordered by path so
 * numbered area folders (02_work, 03_projects…) keep their order. Everything under an arm head joins
 * its arm; the root's other children stay in the core.
 */
function assignArms(nodes: GalaxyNode[], root: number): GalaxyArm[] {
  const heads = nodes[root].children
    .filter((c) => nodes[c].children.length > 0)
    .sort((a, b) => (nodes[a].id < nodes[b].id ? -1 : nodes[a].id > nodes[b].id ? 1 : 0));

  heads.forEach((head, arm) => {
    const stack = [head];
    while (stack.length) {
      const v = stack.pop() as number;
      nodes[v].arm = arm;
      nodes[v].region = "arm";
      stack.push(...nodes[v].children);
    }
  });
  for (const c of nodes[root].children) if (nodes[c].arm < 0) nodes[c].region = "core";

  return heads.map((head) => ({ head, name: nodes[head].title }));
}

/** Undirected edges from body links and `up`, plus distinct backlinks and degree per note. */
function linkNotes(
  nodes: GalaxyNode[],
  notes: VaultNote[],
  ups: number[][],
  indexOf: Map<string, number>,
): Pick<GalaxyModel, "edges" | "neighbors"> {
  const pairs = new Set<number>();
  const edges: Array<[number, number]> = [];
  const neighbors: number[][] = nodes.map(() => []);
  const total = nodes.length;

  notes.forEach((note, i) => {
    const targets = new Set<number>(ups[i]);
    for (const link of note.links) {
      const t = indexOf.get(link);
      if (t === undefined || t === i) continue;
      targets.add(t);
      nodes[i].linksTo.push(t);
    }
    for (const t of targets) {
      nodes[t].backlinks += 1;
      const a = Math.min(i, t);
      const b = Math.max(i, t);
      const key = a * total + b;
      if (pairs.has(key)) continue;
      pairs.add(key);
      edges.push([a, b]);
      neighbors[a].push(b);
      neighbors[b].push(a);
    }
  });
  for (const node of nodes) node.degree = neighbors[node.index].length;
  return { edges, neighbors };
}

/** A template's title is still a placeholder: {{title}} (Obsidian's Templates) or <% … %> (Templater). */
function isTemplate(note: VaultNote): boolean {
  return /\{\{.*\}\}|<%.*%>/.test(note.title);
}

function normalizeFolder(folder: string): string {
  return folder.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

function isInFolders(path: string, folders: string[]): boolean {
  return folders.some((f) => path === f || path.startsWith(`${f}/`));
}
