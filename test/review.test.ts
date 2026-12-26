import { describe, expect, it } from "vitest";
import { demoVaultNotes, generateDemoVault } from "../scripts/demo-vault.mjs";
import { buildGalaxyModel } from "../src/model/build";
import { MIXED_HUB } from "../src/model/own-notes";
import { CROWDED_HUB, reviewTree, type IssueKind } from "../src/model/review";
import type { VaultNote } from "../src/model/types";
import { note } from "./fixtures";

/** root → hub_a (a1…a4) and hub_b (b1…b4), every parent listing its notes: nothing to review. */
function healthy(): VaultNote[] {
  const area = (x: string) => {
    const notes = [1, 2, 3, 4].map((i) => note(`${x}/${x}${i}.md`, { up: [`${x}/hub_${x}.md`] }));
    return [note(`${x}/hub_${x}.md`, { type: "hub", up: ["root.md"], links: notes.map((n) => n.path) }), ...notes];
  };
  return [note("root.md", { type: "hub", links: ["a/hub_a.md", "b/hub_b.md"] }), ...area("a"), ...area("b")];
}
const edit = (notes: VaultNote[], path: string, fields: Partial<VaultNote>) =>
  notes.map((n) => (n.path === path ? { ...n, ...fields } : n));

function issues(notes: VaultNote[]): Record<string, IssueKind[]> {
  const model = buildGalaxyModel(notes);
  return Object.fromEntries(
    [...reviewTree(model).byNode].map(([v, list]) => [model.nodes[v].path, list.map((i) => i.kind)]),
  );
}
const textOf = (notes: VaultNote[], path: string) => {
  const model = buildGalaxyModel(notes);
  return reviewTree(model).byNode.get(model.nodes.findIndex((n) => n.path === path))?.[0].text ?? "";
};

describe("reviewTree", () => {
  it("finds nothing in a healthy vault", () => {
    expect(issues(healthy())).toEqual({});
  });

  it("marks notes with no parent, a missing one or a loop", () => {
    const notes = [
      ...healthy(),
      note("alone.md"),
      note("renamed.md", { brokenUp: ["hub_old"] }),
      note("x.md", { up: ["y.md"], links: ["y.md"] }),
      note("y.md", { up: ["x.md"], links: ["x.md"] }),
    ];
    expect(issues(notes)).toEqual({
      "alone.md": ["disconnected"],
      "renamed.md": ["disconnected"],
      "x.md": ["disconnected"],
      "y.md": ["disconnected"],
    });
    expect(textOf(notes, "renamed.md")).toContain("hub_old");
  });

  it("marks a missing parent even when another one works", () => {
    expect(issues(edit(healthy(), "a/a1.md", { brokenUp: ["gone"] }))).toEqual({ "a/a1.md": ["disconnected"] });
  });

  it("leaves the inbox and the files tools read at the top of the vault alone", () => {
    const notes = [...healthy(), note("01_inbox/idea.md"), note("later.md", { type: "inbox" }), note("README.md"), note("AGENTS.md")];
    expect(issues(notes)).toEqual({});
  });

  it("marks a parent listed next to its own ancestor, and says when it moves the note up", () => {
    const after = edit(healthy(), "a/a1.md", { up: ["a/hub_a.md", "root.md"] }).map((n) =>
      n.path === "root.md" ? { ...n, links: [...n.links, "a/a1.md"] } : n,
    );
    expect(issues(after)).toEqual({ "a/a1.md": ["redundant"] });
    expect(textOf(after, "a/a1.md")).toBe("Lists root as a parent, but hub_a already leads there.");
    const before = edit(after, "a/a1.md", { up: ["root.md", "a/hub_a.md"] });
    expect(textOf(before, "a/a1.md")).toContain("one level too high");
  });

  it("accepts two parents that don't contain each other", () => {
    const notes = edit(healthy(), "a/a1.md", { up: ["a/hub_a.md", "b/hub_b.md"] }).map((n) =>
      n.path === "b/hub_b.md" ? { ...n, links: [...n.links, "a/a1.md"] } : n,
    );
    expect(issues(notes)).toEqual({});
  });

  it("marks a note its parent doesn't link to", () => {
    const notes = edit(healthy(), "a/hub_a.md", { links: ["a/a1.md", "a/a2.md", "a/a3.md"] });
    expect(issues(notes)).toEqual({ "a/a4.md": ["unlisted"] });
  });

  it("marks hubs with almost nothing and hubs with too much", () => {
    const many = Array.from({ length: CROWDED_HUB + 1 }, (_, i) => note(`big/n${i}.md`, { up: ["big/hub_big.md"] }));
    const notes = [
      ...edit(healthy(), "root.md", { links: ["a/hub_a.md", "b/hub_b.md", "empty/hub_empty.md", "big/hub_big.md"] }),
      note("empty/hub_empty.md", { type: "hub", up: ["root.md"] }),
      note("big/hub_big.md", { type: "hub", up: ["root.md"], links: many.map((n) => n.path) }),
      ...many,
    ];
    expect(issues(notes)).toEqual({ "empty/hub_empty.md": ["sparse"], "big/hub_big.md": ["crowded"] });
  });

  it("marks a hub whose own notes hide its sub-hubs, and only then", () => {
    const withOwn = (count: number, subHub: boolean) => {
      const own = Array.from({ length: count }, (_, i) => note(`c/own${i}.md`, { up: ["c/hub_c.md"] }));
      const inside = [1, 2, 3].map((i) => note(`c/s/s${i}.md`, { up: ["c/s/hub_s.md"] }));
      const sub = note("c/s/hub_s.md", { type: "hub", up: ["c/hub_c.md"], links: inside.map((n) => n.path) });
      const beside = subHub ? [sub, ...inside] : [];
      const links = [...own.map((n) => n.path), ...(subHub ? [sub.path] : [])];
      return [
        ...edit(healthy(), "root.md", { links: ["a/hub_a.md", "b/hub_b.md", "c/hub_c.md"] }),
        note("c/hub_c.md", { type: "hub", up: ["root.md"], links }),
        ...own,
        ...beside,
      ];
    };
    expect(issues(withOwn(MIXED_HUB + 1, true))).toEqual({ "c/hub_c.md": ["mixed"] });
    expect(textOf(withOwn(MIXED_HUB + 1, true), "c/hub_c.md")).toContain("6 notes hang directly from it, beside its only sub-hub");
    expect(issues(withOwn(MIXED_HUB, true))).toEqual({});
    expect(issues(withOwn(MIXED_HUB + 1, false))).toEqual({});
  });

  it("marks a note that links mostly to another area, unless a second parent already says so", () => {
    const links = ["b/b1.md", "b/b2.md", "b/b3.md", "b/b4.md"];
    const notes = edit(healthy(), "a/a1.md", { links });
    expect(issues(notes)).toEqual({ "a/a1.md": ["elsewhere"] });
    expect(textOf(notes, "a/a1.md")).toContain("4 of its 4 links go to hub_b");
    const both = edit(notes, "a/a1.md", { up: ["a/hub_a.md", "b/hub_b.md"] }).map((n) =>
      n.path === "b/hub_b.md" ? { ...n, links: [...n.links, "a/a1.md"] } : n,
    );
    expect(issues(both)).toEqual({});
  });

  it("has nothing to say about a vault read by folders", () => {
    expect(issues([note("a/one.md"), note("a/two.md"), note("b/three.md")])).toEqual({});
  });

  it("finds every flaw planted in the demo vault", () => {
    const { notes } = generateDemoVault({ today: "2026-12-18", flaws: true });
    const { counts } = reviewTree(buildGalaxyModel(demoVaultNotes(notes)));
    expect(counts).toEqual({ disconnected: 2, redundant: 5, unlisted: 3, sparse: 2, crowded: 7, mixed: 2, elsewhere: 1 });
  });
});

describe("templates", () => {
  it("are not notes", () => {
    const model = buildGalaxyModel([
      ...healthy(),
      note("templates/tpl_note.md", { title: "{{title}}", up: ["a/hub_a.md"] }),
      note("templates/tpl_day.md", { title: "<% tp.file.title %>" }),
    ]);
    expect(model.nodes.some((n) => n.path?.startsWith("templates/"))).toBe(false);
  });
});
