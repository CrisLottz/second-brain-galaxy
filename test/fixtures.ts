// The fictitious demo vault as the plugin's input, plus a helper for tiny hand-written vaults.
import { demoVaultNotes, generateDemoVault } from "../scripts/demo-vault.mjs";
import type { VaultNote } from "../src/model/types";

export function demoNotes(seed = 7): VaultNote[] {
  return demoVaultNotes(generateDemoVault({ seed, today: "2026-12-18" }).notes);
}

/** A tiny vault written by hand for edge cases. */
export function note(path: string, fields: Partial<VaultNote> = {}): VaultNote {
  return { path, title: path.replace(/^.*\//, "").replace(/\.md$/, ""), up: [], links: [], mtime: 0, ...fields };
}
