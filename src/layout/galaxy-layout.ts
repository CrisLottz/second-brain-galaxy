import type { GalaxyModel } from "../model/types";
import { gaussian, mulberry32, rngFor } from "./random";
import type { SceneLayout } from "./scene";

/**
 * Places every node of the model in a spiral galaxy. No physics: positions come from the tree and from
 * a hash of each note's path, so a note sits in the same place every time the view opens, and adding
 * a note elsewhere does not move it.
 *
 *  - The root is the center; the core's other notes form the bulge around it.
 *  - Each arm is a logarithmic-looking spiral starting at the core; its head (the area hub) sits at the
 *    arm's base.
 *  - The arm head's children that have notes of their own (sub-hubs, projects) are clusters spaced along
 *    the arm; its plain notes are scattered along the whole arm, wider toward the rim.
 *  - Deeper notes gather around their parent cluster, in a radius that grows with the cluster's size.
 *  - Halo notes (no path to the root) orbit outside the disk.
 */

export interface LayoutOptions {
  /** Galaxy radius in world units. */
  radius?: number;
  /** How much each arm turns from the core to the rim, in radians. */
  winding?: number;
}

export interface GalaxyLayout extends SceneLayout {
  kind: "galaxy";
  /** The disk lies in the x–z plane. */
  winding: number;
  /** Angle where each arm starts, in radians. */
  armAngles: number[];
}

const DEFAULT_RADIUS = 100;
const DEFAULT_WINDING = 2.7;
/** The spiral starts at this fraction of the radius and ends at the rim. */
const ARM_START = 0.1;

/** Point on arm `angle` at parameter t ∈ [0, 1] (0 = base near the core, 1 = rim). */
export function armPoint(angle: number, t: number, radius: number, winding: number): [number, number] {
  const r = radius * (ARM_START + (1 - ARM_START) * t);
  const phi = angle + winding * (Math.log(1 + 3 * t) / Math.log(4));
  return [r * Math.cos(phi), r * Math.sin(phi)];
}

export function computeLayout(model: GalaxyModel, options: LayoutOptions = {}): GalaxyLayout {
  const radius = options.radius ?? DEFAULT_RADIUS;
  const winding = options.winding ?? DEFAULT_WINDING;
  const { nodes } = model;
  const positions = new Float32Array(nodes.length * 3);
  const armAngles = model.arms.map((_, k) => (2 * Math.PI * k) / Math.max(model.arms.length, 1));
  const set = (i: number, x: number, y: number, z: number) => {
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
  };
  const get = (i: number): [number, number, number] => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];

  // Core and halo.
  for (const node of nodes) {
    if (node.index === model.root) continue;
    const rand = rngFor(node.id, 0x51);
    if (node.region === "core") {
      set(node.index, gaussian(rand) * radius * 0.06, gaussian(rand) * radius * 0.025, gaussian(rand) * radius * 0.06);
    } else if (node.region === "halo") {
      const angle = rand() * Math.PI * 2;
      const r = radius * (1.1 + rand() * 0.22);
      set(node.index, r * Math.cos(angle), gaussian(rand) * radius * 0.04, r * Math.sin(angle));
    }
  }

  // Arms, top-down: a node's position depends on its parent's, so walk each arm breadth-first.
  model.arms.forEach((arm, k) => {
    const angle = armAngles[k];
    const [hx, hz] = armPoint(angle, 0, radius, winding);
    set(arm.head, hx, 0, hz);

    const head = nodes[arm.head];
    const clusters = head.children.filter((c) => nodes[c].children.length > 0).sort(byId(model));
    const clusterSlot = new Map(clusters.map((c, i) => [c, i]));

    const queue = [...head.children];
    for (let q = 0; q < queue.length; q++) {
      const v = queue[q];
      const node = nodes[v];
      const rand = rngFor(node.id, 0xa7);
      const parent = nodes[node.parent];

      if (node.parent === arm.head) {
        let t: number;
        let spread: number;
        const slot = clusterSlot.get(v);
        if (slot !== undefined) {
          // Clusters evenly spaced along the arm, alternating sides of the spine.
          t = 0.22 + (0.72 * (slot + 0.5)) / clusters.length + (rand() - 0.5) * 0.04;
          spread = radius * 0.035 * (slot % 2 === 0 ? 1 : -1);
        } else {
          // Loose notes along the whole arm; the arm widens toward the rim.
          t = 0.06 + 0.94 * Math.sqrt(rand());
          spread = gaussian(rand) * radius * 0.055 * (0.5 + t);
        }
        const [ax, az] = armPoint(angle, t, radius, winding);
        const len = Math.hypot(ax, az) || 1;
        // Offset across the arm (radially), plus a little along it.
        const along = gaussian(rand) * radius * 0.015;
        const x = ax + (ax / len) * spread - (az / len) * along;
        const z = az + (az / len) * spread + (ax / len) * along;
        const thickness = radius * 0.014 * (1.4 - 0.8 * t);
        set(v, x, gaussian(rand) * thickness, z);
      } else {
        // Around the parent cluster, in a disk-like cloud sized by the cluster.
        const [px, py, pz] = get(node.parent);
        const size = clusterRadius(parent.children.length, radius);
        let dx: number;
        let dz: number;
        if (node.children.length > 0) {
          // A sub-cluster sits at the edge of its parent's cloud.
          const a = rand() * Math.PI * 2;
          dx = Math.cos(a) * size * 1.1;
          dz = Math.sin(a) * size * 1.1;
        } else {
          dx = (gaussian(rand) * size) / 1.7;
          dz = (gaussian(rand) * size) / 1.7;
        }
        set(v, px + dx, py + gaussian(rand) * size * 0.22, pz + dz);
      }
      queue.push(...node.children);
    }
  });

  // Area names sit a third of the way out along their arm, where the arm is clearly its own.
  const armLabels = new Float32Array(model.arms.length * 3);
  armAngles.forEach((angle, k) => {
    const [x, z] = armPoint(angle, 0.34, radius, winding);
    armLabels.set([x, radius * 0.02, z], k * 3);
  });

  return { kind: "galaxy", positions, radius, armLabels, winding, armAngles };
}

/** Radius of a cluster's cloud: grows with the square root of its size, within bounds. */
export function clusterRadius(children: number, radius: number): number {
  return Math.min(Math.max(radius * 0.016 * Math.sqrt(children), radius * 0.025), radius * 0.13);
}

function byId(model: GalaxyModel) {
  return (a: number, b: number) => (model.nodes[a].id < model.nodes[b].id ? -1 : model.nodes[a].id > model.nodes[b].id ? 1 : 0);
}

/**
 * Decorative dust: particles that are not notes, spread along the arms, in the bulge and across the
 * disk, so a vault of a few hundred notes still reads as a galaxy. Seeded, so it never flickers.
 * Returns positions and, per particle, the arm it belongs to (-1 for bulge and disk).
 */
export function computeDust(
  layout: GalaxyLayout,
  count: number,
  seed = 0x9e37,
): { positions: Float32Array; arms: Int16Array } {
  const rand = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  const arms = new Int16Array(count);
  const { radius, winding, armAngles } = layout;

  for (let i = 0; i < count; i++) {
    const kind = rand();
    let x: number;
    let y: number;
    let z: number;
    let arm = -1;
    if (kind < 0.68 && armAngles.length > 0) {
      arm = Math.floor(rand() * armAngles.length);
      const t = Math.pow(rand(), 0.8);
      const [ax, az] = armPoint(armAngles[arm], t, radius, winding);
      const len = Math.hypot(ax, az) || 1;
      const spread = gaussian(rand) * radius * 0.07 * (0.45 + t);
      const along = gaussian(rand) * radius * 0.03;
      x = ax + (ax / len) * spread - (az / len) * along;
      z = az + (az / len) * spread + (ax / len) * along;
      y = gaussian(rand) * radius * 0.012 * (1.5 - t);
    } else if (kind < 0.86) {
      x = gaussian(rand) * radius * 0.1;
      y = gaussian(rand) * radius * 0.045;
      z = gaussian(rand) * radius * 0.1;
    } else {
      const angle = rand() * Math.PI * 2;
      const r = radius * Math.sqrt(rand()) * 1.15;
      x = r * Math.cos(angle);
      z = r * Math.sin(angle);
      y = gaussian(rand) * radius * 0.02;
    }
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    arms[i] = arm;
  }
  return { positions, arms };
}
