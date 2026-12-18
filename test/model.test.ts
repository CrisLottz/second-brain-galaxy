import { describe, expect, it } from "vitest";
import { buildGalaxyModel } from "../src/model/build";
import { linkTarget } from "../src/model/obsidian-source";
import { demoNotes, note } from "./fixtures";

const byPath = (model: ReturnType<typeof buildGalaxyModel>, path: string) => {
  const node = model.nodes.find((n) => n.path === path);
  if (!node) throw new Error(`no node ${path}`);
  return node;
};

describe("hubs mode on the demo vault", () => {
  const notes = demoNotes();
  const model = buildGalaxyModel(notes);

  it("finds the root hub and one arm per area, in folder order", () => {
    expect(model.mode).toBe("hubs");
    expect(model.nodes[model.root].path).toBe("00_home.md");
    expect(model.arms.map((a) => a.name)).toEqual(["Work", "Projects", "Knowledge", "Life", "Media", "Personal"]);
  });

  it("keeps system notes in the core and unprocessed captures in the halo", () => {
    expect(byPath(model, "00_system/vault_conventions.md").region).toBe("core");
    const inbox = model.nodes.filter((n) => n.path?.startsWith("01_inbox/"));
    expect(inbox.length).toBeGreaterThan(0);
    for (const n of inbox) {
      expect(n.region).toBe("halo");
      expect(n.parent).toBe(-1);
      expect(n.depth).toBe(-1);
    }
  });

  it("hangs every attached note from the first parent in its up", () => {
    for (const n of model.nodes) {
      if (n.parent < 0) continue;
      const source = notes.find((s) => s.path === n.path);
      expect(source?.up[0]).toBe(model.nodes[n.parent].path);
    }
  });

  it("computes depth and arm down the hub tree", () => {
    const ai = byPath(model, "04_knowledge/computer_science/hub_ai.md");
    const knowledgeArm = model.arms.findIndex((a) => a.name === "Knowledge");
    expect(ai.depth).toBe(3);
    expect(ai.arm).toBe(knowledgeArm);
    expect(ai.isHub).toBe(true);
    const child = model.nodes[ai.children[0]];
    expect(child.depth).toBe(4);
    expect(child.arm).toBe(knowledgeArm);
  });

  it("builds unique, symmetric edges", () => {
    const seen = new Set<string>();
    for (const [a, b] of model.edges) {
      expect(a).toBeLessThan(b);
      const key = `${a}-${b}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      expect(model.neighbors[a]).toContain(b);
      expect(model.neighbors[b]).toContain(a);
    }
    for (const n of model.nodes) expect(n.degree).toBe(model.neighbors[n.index].length);
  });

  it("counts a hub's children as backlinks through up", () => {
    const ai = byPath(model, "04_knowledge/computer_science/hub_ai.md");
    expect(ai.backlinks).toBeGreaterThanOrEqual(ai.children.length);
  });

  it("is deterministic and independent of input order", () => {
    const shuffled = [...notes].reverse();
    expect(JSON.stringify(buildGalaxyModel(shuffled))).toBe(JSON.stringify(model));
  });
});

describe("options", () => {
  it("leaves excluded folders out, with their links", () => {
    const model = buildGalaxyModel(demoNotes(), { excludedFolders: ["07_personal/"] });
    expect(model.nodes.some((n) => n.path?.startsWith("07_personal/"))).toBe(false);
    expect(model.arms.map((a) => a.name)).not.toContain("Personal");
  });

  it("uses a configured root note", () => {
    const model = buildGalaxyModel(demoNotes(), { rootPath: "04_knowledge/hub_knowledge.md" });
    expect(model.nodes[model.root].path).toBe("04_knowledge/hub_knowledge.md");
    expect(model.arms.map((a) => a.name)).toContain("Computer science");
  });

  it("can be forced to group by folders", () => {
    const model = buildGalaxyModel(demoNotes(), { grouping: "folders" });
    expect(model.mode).toBe("folders");
    expect(model.arms.map((a) => a.name)).toEqual([
      "00_system",
      "01_inbox",
      "02_work",
      "03_projects",
      "04_knowledge",
      "05_life",
      "06_media",
      "07_personal",
    ]);
  });
});

describe("edge cases", () => {
  it("puts notes caught in an up cycle in the halo", () => {
    const model = buildGalaxyModel([
      note("root.md", { type: "hub" }),
      note("hub_a.md", { type: "hub", up: ["root.md"] }),
      note("hub_b.md", { type: "hub", up: ["root.md"] }),
      note("a/one.md", { up: ["hub_a.md"] }),
      note("b/two.md", { up: ["hub_b.md"] }),
      note("x.md", { up: ["y.md"] }),
      note("y.md", { up: ["x.md"] }),
    ]);
    expect(model.mode).toBe("hubs");
    expect(byPath(model, "x.md").region).toBe("halo");
    expect(byPath(model, "y.md").region).toBe("halo");
  });

  it("escapes a cycle through a later parent", () => {
    const model = buildGalaxyModel([
      note("root.md", { type: "hub" }),
      note("hub_a.md", { type: "hub", up: ["root.md"] }),
      note("hub_b.md", { type: "hub", up: ["root.md"] }),
      note("a/one.md", { up: ["hub_a.md"] }),
      note("b/two.md", { up: ["hub_b.md"] }),
      note("c.md", { up: ["d.md", "hub_a.md"] }),
      note("d.md", { up: ["c.md"] }),
    ]);
    expect(model.nodes[byPath(model, "c.md").parent].path).toBe("hub_a.md");
    expect(model.nodes[byPath(model, "d.md").parent].path).toBe("c.md");
    expect(byPath(model, "d.md").region).toBe("arm");
  });

  it("needs a root with at least two children before trusting the hub structure", () => {
    const model = buildGalaxyModel([note("lonely.md", { type: "hub" }), note("x.md", { up: ["lonely.md"] })]);
    expect(model.mode).toBe("folders");
  });

  it("falls back to folders in a vault without hubs", () => {
    const model = buildGalaxyModel([
      note("readme.md"),
      note("work/a.md", { links: ["work/b.md"] }),
      note("work/b.md"),
      note("work/clients/c.md", { links: ["readme.md"] }),
      note("study/d.md"),
    ]);
    expect(model.mode).toBe("folders");
    expect(model.nodes[model.root].virtual).toBe(true);
    expect(model.arms.map((a) => a.name)).toEqual(["study", "work"]);
    expect(byPath(model, "readme.md").region).toBe("core");
    const c = byPath(model, "work/clients/c.md");
    expect(model.nodes[c.parent].id).toBe("folder:work/clients");
    expect(c.arm).toBe(1);
    for (const [a, b] of model.edges) {
      expect(model.nodes[a].virtual).toBe(false);
      expect(model.nodes[b].virtual).toBe(false);
    }
  });

  it("ignores up links to missing notes and to itself", () => {
    const model = buildGalaxyModel([
      note("root.md", { type: "hub" }),
      note("hub.md", { type: "hub", up: ["root.md"] }),
      note("other.md", { type: "hub", up: ["root.md"] }),
      note("n.md", { up: ["gone.md", "n.md", "hub.md"] }),
      note("m.md", { up: ["other.md"] }),
    ]);
    expect(model.mode).toBe("hubs");
    expect(model.nodes[byPath(model, "n.md").parent].path).toBe("hub.md");
  });
});

describe("linkTarget", () => {
  it("reads wikilinks, aliases, headings and plain names", () => {
    expect(linkTarget("[[hub_work]]")).toBe("hub_work");
    expect(linkTarget("[[hub_work|Work]]")).toBe("hub_work");
    expect(linkTarget("[[hub_work#Active]]")).toBe("hub_work");
    expect(linkTarget("hub_work")).toBe("hub_work");
    expect(linkTarget("")).toBeUndefined();
    expect(linkTarget(42)).toBeUndefined();
  });
});
