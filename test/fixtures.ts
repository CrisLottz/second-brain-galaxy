// Turns the fictitious demo vault into the plugin's input, resolving note names to paths the way
// Obsidian's metadata cache would.
import { generateDemoVault } from "../scripts/demo-vault.mjs";
import type { VaultNote } from "../src/model/types";

export function demoNotes(seed = 7): VaultNote[] {
  const { notes } = generateDemoVault({ seed, today: "2026-12-18" });
  const pathOf = new Map(notes.map((n) => [n.name, n.path]));
  const resolve = (names: string[]) => names.map((n) => pathOf.get(n)).filter((p): p is string => !!p);
  return notes.map((n) => ({
    path: n.path,
    title: n.title,
    type: n.type,
    status: n.status,
    up: resolve(n.up),
    links: resolve(n.links),
    mtime: n.mtime,
  }));
}

/** A tiny vault written by hand for edge cases. */
export function note(path: string, fields: Partial<VaultNote> = {}): VaultNote {
  return { path, title: path.replace(/^.*\//, "").replace(/\.md$/, ""), up: [], links: [], mtime: 0, ...fields };
}
