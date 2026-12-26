export interface DemoNote {
  path: string;
  name: string;
  title: string;
  type: string;
  status: string;
  created: string;
  updated: string;
  mtime: number;
  up: string[];
  links: string[];
  summary?: string;
}
export function mulberry32(seed: number): () => number;
export function generateDemoVault(options?: {
  seed?: number;
  today?: Date | string;
  flaws?: boolean;
}): { notes: DemoNote[] };
export function demoNoteToMarkdown(note: DemoNote): string;
export function demoVaultNotes(notes: DemoNote[]): import("../src/model/types").VaultNote[];
