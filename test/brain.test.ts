import { describe, expect, it } from "vitest";
import { computeBrainLayout } from "../src/layout/brain-layout";
import { assignArmRegions, looseRegion, parseRegion, regionByKeywords } from "../src/layout/brain-regions";
import { cerebellumField, computeCortex, cortexField, hemisphereField } from "../src/layout/brain-shape";
import { buildGalaxyModel } from "../src/model/build";
import { demoNotes, note } from "./fixtures";

describe("brain shape", () => {
  const cloud = computeCortex({ cortex: 6000, cerebellum: 1200, stem: 300 }, 0x1234);

  it("fills the requested number of points with finite values", () => {
    expect(cloud.count).toBe(7500);
    for (const v of cloud.positions) expect(Number.isFinite(v)).toBe(true);
    for (const s of cloud.shades) {
      expect(s).toBeGreaterThan(0);
      expect(s).toBeLessThanOrEqual(1);
    }
  });

  it("keeps cortex points on the surface of their hemisphere", () => {
    for (let i = 0; i < 6000; i += 97) {
      const [x, y, z] = cloud.positions.subarray(i * 3, i * 3 + 3);
      const side = x < 0 ? -1 : 1;
      // Grooves push points up to 0.032 inward; nothing floats far outside.
      expect(hemisphereField(x, y, z, side)).toBeGreaterThan(-0.05);
      expect(hemisphereField(x, y, z, side)).toBeLessThan(0.01);
    }
  });

  it("is symmetric enough: both hemispheres get points", () => {
    let left = 0;
    for (let i = 0; i < 6000; i++) if (cloud.positions[i * 3] < 0) left++;
    expect(left / 6000).toBeGreaterThan(0.4);
    expect(left / 6000).toBeLessThan(0.6);
  });

  it("is cached and deterministic", () => {
    expect(computeCortex({ cortex: 6000, cerebellum: 1200, stem: 300 }, 0x1234)).toBe(cloud);
  });

  it("places the cerebellum below the back of the cortex, outside it", () => {
    expect(cerebellumField(0, -0.43, -0.6)).toBeLessThan(0);
    expect(cortexField(0, -0.43, -0.6)).toBeGreaterThan(0);
  });
});

describe("brain regions", () => {
  it("maps the template's areas to their regions", () => {
    expect(regionByKeywords("Work 02_work hub_work")).toBe("frontal");
    expect(regionByKeywords("Personal projects 03_personal_projects")).toBe("parietal");
    expect(regionByKeywords("Knowledge 04_knowledge")).toBe("temporal");
    expect(regionByKeywords("Life skills 05_life_skills")).toBe("cerebellum");
    expect(regionByKeywords("Media 06_media")).toBe("occipital");
    expect(regionByKeywords("Personal 07_personal")).toBe("limbic");
    expect(regionByKeywords("00_system vault_conventions")).toBe("brainstem");
    expect(regionByKeywords("01_inbox idea")).toBe("thalamus");
  });

  it("understands Spanish names and accents", () => {
    expect(regionByKeywords("Trabajo")).toBe("frontal");
    expect(regionByKeywords("Conocimiento")).toBe("temporal");
    expect(regionByKeywords("Películas y música")).toBe("occipital");
    expect(regionByKeywords("Diario")).toBe("limbic");
  });

  it("parses brain_region by id or name, any case", () => {
    expect(parseRegion("temporal")).toBe("temporal");
    expect(parseRegion("Frontal lobe")).toBe("frontal");
    expect(parseRegion("CEREBELLUM")).toBe("cerebellum");
    expect(parseRegion("spleen")).toBeUndefined();
  });

  it("gives the demo vault's areas their regions, one each", () => {
    const model = buildGalaxyModel(demoNotes());
    const placements = assignArmRegions(model);
    const byName = Object.fromEntries(model.arms.map((arm, k) => [arm.name, placements[k].region]));
    expect(byName).toMatchObject({
      Work: "frontal",
      Projects: "parietal",
      Knowledge: "temporal",
      Life: "cerebellum",
      Media: "occipital",
      Personal: "limbic",
    });
    expect(new Set(placements.map((p) => p.region)).size).toBe(placements.length);
  });

  it("lets a hub choose its region, and moves a clash to a free one", () => {
    const notes = [
      note("home.md", { type: "hub" }),
      note("a/hub_a.md", { title: "Work", type: "hub", up: ["home.md"] }),
      note("a/one.md", { up: ["a/hub_a.md"] }),
      note("a/two.md", { up: ["a/hub_a.md"] }),
      note("b/hub_b.md", { title: "Jobs", type: "hub", up: ["home.md"] }),
      note("b/one.md", { up: ["b/hub_b.md"] }),
      note("c/hub_c.md", { title: "Garden", type: "hub", up: ["home.md"], brainRegion: "Occipital lobe" }),
      note("c/one.md", { up: ["c/hub_c.md"] }),
    ];
    const model = buildGalaxyModel(notes);
    const placements = assignArmRegions(model);
    const byName = Object.fromEntries(model.arms.map((arm, k) => [arm.name, placements[k].region]));
    // "Work" is bigger, so it keeps the frontal lobe; "Jobs" moves to the first free fallback.
    expect(byName).toEqual({ Work: "frontal", Jobs: "motor", Garden: "occipital" });
  });

  it("sends inbox and system notes outside the areas to the thalamus and brainstem", () => {
    const model = buildGalaxyModel([note("01_inbox/idea.md"), note("00_system/rules.md"), note("random.md")]);
    const region = (path: string) => looseRegion(model.nodes.find((n) => n.path === path)!);
    expect(region("01_inbox/idea.md")).toBe("thalamus");
    expect(region("00_system/rules.md")).toBe("brainstem");
    expect(region("random.md")).toBeUndefined();
  });
});

describe("brain layout", () => {
  const model = buildGalaxyModel(demoNotes());
  const layout = computeBrainLayout(model);

  it("places every node at a finite point within the brain's reach", () => {
    expect(layout.positions.length).toBe(model.nodes.length * 3);
    for (let i = 0; i < model.nodes.length; i++) {
      const [x, y, z] = layout.positions.subarray(i * 3, i * 3 + 3);
      expect(Number.isFinite(x + y + z)).toBe(true);
      expect(Math.hypot(x, y, z)).toBeLessThan(layout.scale * 1.7);
    }
  });

  it("keeps each area's notes on its own side of the brain", () => {
    const placements = layout.armRegions;
    const frontal = model.arms.findIndex((_, k) => placements[k].region === "frontal");
    const occipital = model.arms.findIndex((_, k) => placements[k].region === "occipital");
    const meanZ = (arm: number) => {
      const zs = model.nodes.filter((n) => n.arm === arm).map((n) => layout.positions[n.index * 3 + 2]);
      return zs.reduce((a, b) => a + b, 0) / zs.length;
    };
    expect(meanZ(frontal)).toBeGreaterThan(0);
    expect(meanZ(occipital)).toBeLessThan(0);
  });

  it("is deterministic", () => {
    expect(computeBrainLayout(model).positions).toEqual(layout.positions);
  });

  it("has one label per area", () => {
    expect(layout.armLabels.length).toBe(model.arms.length * 3);
  });
});
