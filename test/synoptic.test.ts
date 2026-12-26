import { describe, expect, it } from "vitest";
import {
  SYNOPTIC_METRICS,
  bracePath,
  computeSynoptic,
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
  it("puts notes with children first and the rest after, in folder order", () => {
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
    expect(layout.entries.length).toBe(model.nodes.length + 1);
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
