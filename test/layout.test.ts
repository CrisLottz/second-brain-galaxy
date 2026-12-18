import { describe, expect, it } from "vitest";
import { armPoint, clusterRadius, computeDust, computeLayout } from "../src/layout/galaxy-layout";
import { buildGalaxyModel } from "../src/model/build";
import { demoNotes, note } from "./fixtures";

const position = (layout: ReturnType<typeof computeLayout>, i: number) =>
  Array.from(layout.positions.subarray(i * 3, i * 3 + 3));

describe("galaxy layout", () => {
  const model = buildGalaxyModel(demoNotes());
  const layout = computeLayout(model);
  const R = layout.radius;

  it("gives every node a finite position", () => {
    expect(layout.positions.length).toBe(model.nodes.length * 3);
    for (const value of layout.positions) expect(Number.isFinite(value)).toBe(true);
  });

  it("puts the root at the center and arm heads at the base of their arms", () => {
    expect(position(layout, model.root)).toEqual([0, 0, 0]);
    model.arms.forEach((arm, k) => {
      const [x, , z] = position(layout, arm.head);
      const [ax, az] = armPoint(layout.armAngles[k], 0, R, layout.winding);
      expect(x).toBeCloseTo(ax, 4);
      expect(z).toBeCloseTo(az, 4);
    });
  });

  it("spaces the arms evenly around the core", () => {
    expect(layout.armAngles).toHaveLength(model.arms.length);
    expect(layout.armAngles[1] - layout.armAngles[0]).toBeCloseTo((2 * Math.PI) / model.arms.length, 6);
  });

  it("keeps the halo outside the disk and the core near the center", () => {
    for (const node of model.nodes) {
      const [x, , z] = position(layout, node.index);
      const r = Math.hypot(x, z);
      if (node.region === "halo") expect(r).toBeGreaterThan(R * 1.05);
      if (node.region === "core" && node.index !== model.root) expect(r).toBeLessThan(R * 0.4);
    }
  });

  it("keeps the disk thin", () => {
    let maxY = 0;
    for (const node of model.nodes) if (node.region === "arm") maxY = Math.max(maxY, Math.abs(position(layout, node.index)[1]));
    expect(maxY).toBeLessThan(R * 0.15);
  });

  it("is deterministic", () => {
    expect(Array.from(computeLayout(buildGalaxyModel(demoNotes())).positions)).toEqual(Array.from(layout.positions));
  });

  it("does not move other notes when a note is added to one cluster", () => {
    const notes = demoNotes();
    const extra = note("04_knowledge/computer_science/new_idea.md", { up: ["04_knowledge/computer_science/hub_ai.md"] });
    const after = buildGalaxyModel([...notes, extra]);
    const afterLayout = computeLayout(after);
    const media = model.nodes.filter((n) => n.path?.startsWith("06_media/"));
    expect(media.length).toBeGreaterThan(0);
    for (const n of media) {
      const moved = after.nodes.find((m) => m.path === n.path)!;
      expect(position(afterLayout, moved.index)).toEqual(position(layout, n.index));
    }
  });
});

describe("helpers", () => {
  it("grows cluster radius with size, within bounds", () => {
    expect(clusterRadius(1, 100)).toBeCloseTo(2.5);
    expect(clusterRadius(25, 100)).toBeCloseTo(8);
    expect(clusterRadius(10_000, 100)).toBeCloseTo(13);
  });

  it("makes seeded dust", () => {
    const layout = computeLayout(buildGalaxyModel(demoNotes()));
    const a = computeDust(layout, 500);
    const b = computeDust(layout, 500);
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    expect(a.arms.some((arm) => arm >= 0)).toBe(true);
    expect(a.arms.some((arm) => arm === -1)).toBe(true);
  });
});
