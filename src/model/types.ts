/** One Markdown note, as the plugin reads it from Obsidian's metadata cache (never from the note body). */
export interface VaultNote {
  /** Vault-relative path, e.g. "04_knowledge/ai/transformers.md". Unique. */
  path: string;
  /** Display name: the frontmatter `title`, or the file name. */
  title: string;
  type?: string;
  status?: string;
  /** Paths of the parent notes listed in `up`, in frontmatter order, already resolved to files. */
  up: string[];
  /** Link targets in `up` that match no note, as written: a renamed or deleted parent. */
  brokenUp?: string[];
  /** Paths of the notes this one links to (body and frontmatter), resolved and unique. */
  links: string[];
  /** Last modification time, ms since epoch. */
  mtime: number;
  /** Frontmatter `brain_region`: the brain region a hub chooses in brain mode (see brain-regions). */
  brainRegion?: string;
}

export type Grouping = "auto" | "hubs" | "folders";

export interface ModelOptions {
  /** Path of the root note. Empty: detected (a hub with no `up` and the most children). */
  rootPath?: string;
  /** Folder prefixes left out entirely, e.g. ["07_personal"]. Their notes and links disappear. */
  excludedFolders?: string[];
  /** "hubs" follows `up`; "folders" uses the folder tree; "auto" picks hubs when a root is found. */
  grouping?: Grouping;
}

/** Where a node sits in the galaxy. */
export type Region = "core" | "arm" | "halo";

export interface GalaxyNode {
  index: number;
  /** The note path, or "folder:<path>" / "folder:/" for the nodes of the folder tree. */
  id: string;
  title: string;
  /** Set for notes; undefined for folder nodes, which are layout anchors and are not drawn as stars. */
  path?: string;
  virtual: boolean;
  type?: string;
  status?: string;
  /** Parent in the galaxy tree; -1 for the root and for halo notes. */
  parent: number;
  /** Every parent in `up` that exists, in order; the tree uses only one of them (`parent`). */
  parents: number[];
  /** Parents in `up` that match no note, as written. */
  brokenUp: string[];
  children: number[];
  /** 0 for the root, 1 for arm heads and core notes, and so on; -1 for halo notes. */
  depth: number;
  /** Index into GalaxyModel.arms; -1 in the core and the halo. */
  arm: number;
  region: Region;
  /** A hub note or any node with children: drawn bigger and labeled. */
  isHub: boolean;
  /** Distinct notes that link here. */
  backlinks: number;
  /** Distinct notes linked either way, including `up`. */
  degree: number;
  /** Notes this one links to, body and frontmatter (not counting `up`, unless it is also linked). */
  linksTo: number[];
  mtime: number;
  /** The note's `brain_region`, if it has one. */
  brainRegion?: string;
}

export interface GalaxyArm {
  /** Node index of the arm's head (an area hub or a top-level folder). */
  head: number;
  name: string;
}

export interface GalaxyModel {
  mode: "hubs" | "folders";
  nodes: GalaxyNode[];
  /** Index of the root node (a note in hubs mode, the virtual "folder:/" node in folders mode). */
  root: number;
  arms: GalaxyArm[];
  /** Unique undirected pairs of linked notes, as node indices (a < b). */
  edges: Array<[number, number]>;
  /** Neighbors of every node through edges; empty for folder nodes. */
  neighbors: number[][];
}
