import type { GalaxyModel } from "../model/types";
import {
  CEREBELLUM_CENTER,
  HEMISPHERE_CENTER,
  cerebellumField,
  hemisphereField,
  projectRay,
  projectStem,
  type Vec3,
} from "./brain-shape";
import { BRAIN_REGIONS, assignArmRegions, looseRegion, type ArmPlacement, type BrainRegion, type BrainRegionId } from "./brain-regions";
import { gaussian, rngFor } from "./random";
import type { SceneLayout } from "./scene";

/**
 * Places every note on a brain. Each area of the vault gets a region (see brain-regions): the area hub
 * sits at the region's center, its sub-hubs are clusters around it (alternating hemispheres when the
 * region has two), and deeper notes gather around their parent, all projected onto the surface of
 * that part of the brain. Like the galaxy, positions come from the tree and a hash of each path, so
 * a note keeps its place between openings.
 *
 *  - The root sits in the middle, where the hemispheres join (the corpus callosum).
 *  - Notes outside the areas: the inbox goes to the thalamus, system notes to the brainstem, and the
 *    rest float around the brain as loose thoughts.
 */

export interface BrainLayout extends SceneLayout {
  kind: "brain";
  /** Outward normal per node; zero for notes inside the brain or floating around it (always shown). */
  normals: Float32Array;
  /** Region of each arm, in model.arms order. */
  armRegions: ArmPlacement[];
  /** Region of each node, if it has one. */
  nodeRegions: Array<BrainRegionId | undefined>;
  /** World units per normalized unit (the brain is about 2 normalized units long). */
  scale: number;
}

const SCALE = 70;
/** Notes float just above the cortex so they are never hidden inside the cloud. */
const LIFT = 0.014;
const ROOT: Vec3 = [0, 0.3, -0.02];
/** The corpus callosum, where the core's notes sit: the bridge between the hemispheres. */
const CALLOSUM_Y = 0.13;

interface Spot {
  p: Vec3;
  n: Vec3;
}

export function computeBrainLayout(model: GalaxyModel, scale = SCALE): BrainLayout {
  const { nodes } = model;
  const positions = new Float32Array(nodes.length * 3);
  const normals = new Float32Array(nodes.length * 3);
  const nodeRegions: Array<BrainRegionId | undefined> = new Array(nodes.length).fill(undefined);
  const sideOf = new Int8Array(nodes.length).fill(1);
  const spots: Array<Spot | undefined> = new Array(nodes.length);
  const armRegions = assignArmRegions(model);
  const armLabels = new Float32Array(model.arms.length * 3);

  const put = (i: number, spot: Spot, region: BrainRegionId | undefined, side: number) => {
    spots[i] = spot;
    nodeRegions[i] = region;
    sideOf[i] = side;
  };

  put(model.root, { p: ROOT, n: [0, 0, 0] }, undefined, 1);

  // Core and halo: the inbox and system notes get their regions; the rest are the corpus callosum
  // (core) or loose thoughts floating around the brain (halo).
  for (const node of nodes) {
    if (node.index === model.root || node.region === "arm") continue;
    const rand = rngFor(node.id, 0x3b);
    const region = looseRegion(node);
    if (region) {
      const r = BRAIN_REGIONS[region];
      const side = r.bilateral && rand() < 0.5 ? -1 : 1;
      const anchor = anchorSpot(r, side, 0);
      put(node.index, scatter(r, side, anchor, 0.06, rand), region, side);
    } else if (node.region === "core") {
      put(node.index, { p: [gaussian(rand) * 0.025, CALLOSUM_Y + gaussian(rand) * 0.03, -0.5 + rand() * 0.95], n: [0, 0, 0] }, undefined, 1);
    } else {
      const d = unit([gaussian(rand), gaussian(rand), gaussian(rand)]);
      const r = 1.22 + rand() * 0.25;
      put(node.index, { p: [d[0] * r * 0.85, d[1] * r * 0.72 - 0.05, d[2] * r * 1.05], n: [0, 0, 0] }, undefined, 1);
    }
  }

  // Arms, top-down: a node is placed around its parent.
  model.arms.forEach((arm, k) => {
    const region = BRAIN_REGIONS[armRegions[k].region];
    const share = armRegions[k].share;
    const head = nodes[arm.head];
    // The head faces the default camera (the right hemisphere).
    const headSpot = anchorSpot(region, 1, share);
    put(arm.head, headSpot, region.id, 1);
    // Above the region on the surface; below it for the regions inside, away from the root's title.
    const label = add(headSpot.p, isZero(headSpot.n) ? [0, -0.12, 0] : scaleVec(headSpot.n, 0.13));
    armLabels.set(label.map((v) => v * scale), k * 3);

    const clusters = head.children.filter((c) => nodes[c].children.length > 0).sort((a, b) => cmp(nodes[a].id, nodes[b].id));
    const loose = head.children.filter((c) => nodes[c].children.length === 0);
    const sides = region.bilateral ? 2 : 1;
    const perSide = Math.ceil(clusters.length / sides);
    const ring = clamp(0.42 / Math.sqrt(perSide + 1), 0.07, 0.15);
    const looseSpread = clamp(0.035 * Math.sqrt(loose.length / sides), 0.06, 0.22);

    clusters.forEach((c, i) => {
      const side = region.bilateral && i % 2 === 1 ? -1 : 1;
      const j = region.bilateral ? Math.floor(i / 2) : i;
      const anchor = anchorSpot(region, side, share);
      const angle = j * 2.39996 + (side < 0 ? 1.1 : 0);
      const dist = ring * Math.sqrt(j + 0.6);
      put(c, onTangent(region, side, anchor, Math.cos(angle) * dist, Math.sin(angle) * dist), region.id, side);
    });
    for (const v of loose) {
      const rand = rngFor(nodes[v].id, 0xa7);
      const side = region.bilateral && rand() < 0.5 ? -1 : 1;
      put(v, scatter(region, side, anchorSpot(region, side, share), looseSpread, rand), region.id, side);
    }

    // Deeper levels, breadth-first.
    const queue = [...clusters];
    for (let q = 0; q < queue.length; q++) {
      const parent = nodes[queue[q]];
      const parentSpot = spots[parent.index]!;
      const side = sideOf[parent.index];
      const size = clamp(0.02 * Math.sqrt(parent.children.length), 0.03, 0.11);
      for (const v of parent.children) {
        const rand = rngFor(nodes[v].id, 0xc1);
        if (nodes[v].children.length > 0) {
          const a = rand() * Math.PI * 2;
          put(v, onTangent(region, side, parentSpot, Math.cos(a) * size * 1.1, Math.sin(a) * size * 1.1), region.id, side);
          queue.push(v);
        } else {
          put(v, scatter(region, side, parentSpot, size / 1.6, rand), region.id, side);
        }
      }
    }
  });

  for (const node of nodes) {
    const spot = spots[node.index] ?? { p: ROOT, n: [0, 0, 0] as Vec3 };
    const lifted = isZero(spot.n) ? spot.p : add(spot.p, scaleVec(spot.n, LIFT));
    positions.set(lifted.map((v) => v * scale), node.index * 3);
    normals.set(spot.n, node.index * 3);
  }

  return { kind: "brain", positions, normals, radius: scale, armLabels, armRegions, nodeRegions, scale };
}

/** The center of a region on one side; a region shared by several areas shifts each extra one upward. */
function anchorSpot(region: BrainRegion, side: number, share: number): Spot {
  const a = region.anchor;
  const shift: Vec3 = share > 0 ? [0, 0.4 * share, share % 2 === 1 ? 0.3 : -0.3] : [0, 0, 0];
  switch (region.part) {
    case "cortex": {
      const center = HEMISPHERE_CENTER(side);
      const dir = add([a[0] * side, a[1], a[2]], shift);
      return projectRay((x, y, z) => hemisphereField(x, y, z, side), center, add(center, dir));
    }
    case "cerebellum": {
      const dir = add([a[0] * side, a[1], a[2]], shift);
      return projectRay(cerebellumField, CEREBELLUM_CENTER, add(CEREBELLUM_CENTER, dir), 1.0);
    }
    case "stem":
      return projectStem(add([a[0], a[1], a[2] + 1], [0, shift[1] * 0.3, 0]));
    case "inner": {
      const center: Vec3 = [a[0] * side, a[1], a[2]];
      return { p: add(innerSurface(region, side, add(center, [0, 1, 0.2])), scaleVec(shift, 0.15)), n: [0, 0, 0] };
    }
  }
}

/** Gaussian scatter around a spot, along the surface. */
function scatter(region: BrainRegion, side: number, around: Spot, spread: number, rand: () => number): Spot {
  return onTangent(region, side, around, gaussian(rand) * spread, gaussian(rand) * spread);
}

/** Moves (u, v) along the tangent plane at `around`, then back onto the region's surface. */
function onTangent(region: BrainRegion, side: number, around: Spot, u: number, v: number): Spot {
  const n = isZero(around.n) ? unit(sub(around.p, innerCenter(region, side))) : around.n;
  const helper: Vec3 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const t1 = unit(cross(n, helper));
  const t2 = cross(n, t1);
  const q = add(around.p, add(scaleVec(t1, u), scaleVec(t2, v)));
  switch (region.part) {
    case "cortex": {
      const center = HEMISPHERE_CENTER(side);
      return projectRay((x, y, z) => hemisphereField(x, y, z, side), center, q);
    }
    case "cerebellum":
      return projectRay(cerebellumField, CEREBELLUM_CENTER, q, 1.0);
    case "stem":
      return projectStem(q);
    case "inner":
      return { p: innerSurface(region, side, q), n: [0, 0, 0] };
  }
}

function innerCenter(region: BrainRegion, side: number): Vec3 {
  return [region.anchor[0] * side, region.anchor[1], region.anchor[2]];
}

/** Point of an inner region's ellipsoid shell in the direction of q. */
function innerSurface(region: BrainRegion, side: number, q: Vec3): Vec3 {
  const c = innerCenter(region, side);
  const [ax, ay, az] = region.shell ?? [0.1, 0.1, 0.1];
  const d = sub(q, c);
  const k = Math.hypot(d[0] / ax, d[1] / ay, d[2] / az) || 1;
  return add(c, scaleVec(d, 1 / k));
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scaleVec = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const isZero = (a: Vec3) => a[0] === 0 && a[1] === 0 && a[2] === 0;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function unit(a: Vec3): Vec3 {
  const len = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
}
