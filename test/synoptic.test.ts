import { describe, expect, it } from "vitest";
import {
  SYNOPTIC_METRICS,
  bracePath,
  computeSynoptic,
  hubOfGroup,
  ownGroup,
  synopticTree,
  titleY,
  withAncestors,
} from "../src/layout/synoptic-layout";
import { buildGalaxyModel } from "../src/model/build";
import { demoNotes, note } from "./fixtures";

const small = () =>
  buildGalaxyModel([
    note("root.md", { type: "hub" }),
    note("a/hub_a.md", { type: "hub", up: ["root.md"] }),
    note("a/one.md", { up: ["a/hub_a.md"] }),
    note("a/two.md", { up: ["a/hub_a.md"] }),
    note("a/sub/hub_sub.md", { type: "hub", up: ["a/hub_a.md"] }),
    note("a/sub/deep.md", { up: ["a/sub/hub_sub.md"] }),
    note("b/hub_b.md", { type: "hub", up: ["root.md"] }),
    note("b/three.md", { up: ["b/hub_b.md"] }),
    note("stray.md"),
  ]);
const at = (model: ReturnType<typeof small>, path: string) => model.nodes.findIndex((n) => n.path === path);
const width = () => 100;

describe("the chart's tree", () => {
  it("puts sub-hubs first and the rest after, in folder order", () => {
    const model = small();
    const tree = synopticTree(model);
    const names = tree.children[at(model, "a/hub_a.md")].map((v) => model.nodes[v].path);
    expect(names).toEqual(["a/sub/hub_sub.md", "a/one.md", "a/two.md"]);
  });

  it("gathers the notes with no path to the root in a group of their own", () => {
    const model = small();
    const tree = synopticTree(model);
    expect(tree.roots).toEqual([model.root, tree.loose]);
    expect(tree.children[tree.loose]).toEqual([at(model, "stray.md")]);
  });

  it("can keep only some notes and the path to them", () => {
    const model = small();
    const deep = at(model, "a/sub/deep.md");
    const keep = withAncestors(model, [deep]);
    expect([...keep].map((v) => model.nodes[v].path).sort()).toEqual([
      "a/hub_a.md",
      "a/sub/deep.md",
      "a/sub/hub_sub.md",
      "root.md",
    ]);
    const tree = synopticTree(model, keep);
    expect(tree.roots).toEqual([model.root]);
    expect(tree.children[at(model, "a/hub_a.md")]).toEqual([at(model, "a/sub/hub_sub.md")]);
  });
});

describe("a hub with sub-hubs and many notes of its own", () => {
  /** root → hub_c → one sub-hub, `own` notes and, last by name, a note with a note under it. */
  const mixed = (own: number) =>
    buildGalaxyModel([
      note("root.md", { type: "hub" }),
      note("c/hub_c.md", { type: "hub", up: ["root.md"] }),
      note("d/hub_d.md", { type: "hub", up: ["root.md"] }),
      ...Array.from({ length: own - 1 }, (_, i) => note(`c/own${i}.md`, { up: ["c/hub_c.md"] })),
      note("c/z_thick.md", { up: ["c/hub_c.md"] }),
      note("c/z_thick_part.md", { up: ["c/z_thick.md"] }),
      note("c/sub/hub_sub.md", { type: "hub", up: ["c/hub_c.md"] }),
      note("c/sub/deep.md", { up: ["c/sub/hub_sub.md"] }),
    ]);

  it("gathers them after the sub-hubs, one level lower", () => {
    const model = mixed(6);
    const tree = synopticTree(model);
    const hub = at(model, "c/hub_c.md");
    const group = ownGroup(tree, hub);
    expect(hubOfGroup(tree, group)).toBe(hub);
    expect(tree.children[hub]).toEqual([at(model, "c/sub/hub_sub.md"), group]);
    expect(tree.children[group].map((v) => model.nodes[v].path)).toEqual([
      "c/z_thick.md",
      "c/own0.md",
      "c/own1.md",
      "c/own2.md",
      "c/own3.md",
      "c/own4.md",
    ]);
    const own = at(model, "c/own0.md");
    expect(tree.parents[own]).toBe(group);
    expect(tree.parents[group]).toBe(hub);
    expect(tree.levels[own]).toBe(3);
    expect(tree.levels[at(model, "c/z_thick_part.md")]).toBe(4);
    expect(tree.depth).toBe(4);
  });

  it("leaves a few of them beside the sub-hubs, below them", () => {
    const model = mixed(5);
    const tree = synopticTree(model);
    const names = tree.children[at(model, "c/hub_c.md")].map((v) => model.nodes[v]?.path);
    expect(names.slice(0, 2)).toEqual(["c/sub/hub_sub.md", "c/z_thick.md"]);
    expect(names).toHaveLength(6);
  });

  it("keeps the group when the chart is filtered down to one of them", () => {
    const model = mixed(6);
    const own = at(model, "c/own3.md");
    const hub = at(model, "c/hub_c.md");
    const tree = synopticTree(model, withAncestors(model, [own]));
    expect(tree.children[hub]).toEqual([ownGroup(tree, hub)]);
    expect(tree.children[ownGroup(tree, hub)]).toEqual([own]);
  });
});

describe("the brace layout", () => {
  it("shows only what is under open braces", () => {
    const model = small();
    const tree = synopticTree(model);
    const layout = computeSynoptic(tree, (v) => v === model.root, width);
    expect(layout.entries.map((e) => model.nodes[e.node]?.path)).toEqual([
      "root.md",
      "a/hub_a.md",
      "b/hub_b.md",
      undefined, // the "not connected" group, closed
    ]);
  });

  it("gives every note its own band: siblings never overlap and children stay inside their parent's", () => {
    const model = buildGalaxyModel(demoNotes());
    const tree = synopticTree(model);
    const layout = computeSynoptic(tree, () => true, width);
    const groups = tree.children.filter((list, v) => hubOfGroup(tree, v) >= 0 && list.length > 0).length;
    expect(groups).toBeGreaterThan(0);
    expect(layout.entries.length).toBe(model.nodes.length + 1 + groups);
    for (const entry of layout.entries) {
      expect(entry.y - entry.height / 2).toBeGreaterThanOrEqual(entry.top - 0.001);
      expect(entry.y + entry.height / 2).toBeLessThanOrEqual(entry.bottom + 0.001);
      let previous = entry.top;
      for (const child of tree.children[entry.node]) {
        const c = layout.entryOf.get(child);
        if (!c) throw new Error("missing child");
        expect(c.top).toBeGreaterThanOrEqual(previous - 0.001);
        expect(c.bottom).toBeLessThanOrEqual(entry.bottom + 0.001);
        previous = c.bottom;
      }
    }
  });

  it("lines up the braces of siblings after the longest open one, ignoring closed titles", () => {
    const model = small();
    const tree = synopticTree(model);
    const a = at(model, "a/hub_a.md");
    const b = at(model, "b/hub_b.md");
    const widths = new Map([[a, 80], [b, 140], [at(model, "a/one.md"), 900]]);
    const measure = (v: number) => widths.get(v) ?? 50;
    const both = computeSynoptic(tree, () => true, measure);
    expect(both.entryOf.get(a)?.braceX).toBe(both.entryOf.get(b)?.braceX);
    const onlyA = computeSynoptic(tree, (v) => v !== b, measure);
    const entry = onlyA.entryOf.get(a);
    expect(entry?.braceX).toBe((entry?.x ?? 0) + 80 + SYNOPTIC_METRICS.braceGap);
    // The long closed title still counts for the size of the page.
    expect(onlyA.width).toBeGreaterThan(900);
  });

  it("slides an open title along its band, and never out of it", () => {
    const model = small();
    const layout = computeSynoptic(synopticTree(model), () => true, width);
    const root = layout.entryOf.get(model.root);
    if (!root) throw new Error("no root");
    expect(titleY(root, -1000, 1000)).toBe(root.y);
    expect(titleY(root, root.y + 20, root.y + 500)).toBeGreaterThan(root.y);
    expect(titleY(root, 9000, 9500)).toBe(root.bottom - root.height / 2);
    const leaf = layout.entryOf.get(at(model, "a/one.md"));
    if (!leaf) throw new Error("no leaf");
    expect(titleY(leaf, 9000, 9500)).toBe(leaf.y);
  });

  it("draws a brace whose tip can sit anywhere between its ends", () => {
    for (const tip of [0, 3, 50, 100]) {
      const path = bracePath(10, 18, 0, 100, tip);
      expect(path).toMatch(/^M28 0Q/);
      expect(path).toContain(`10 ${tip}`);
      expect(path).toMatch(/28 100$/);
      expect(path).not.toContain("NaN");
    }
  });
});
