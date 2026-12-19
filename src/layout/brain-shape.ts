import { createNoise3 } from "./noise";
import { gaussian, mulberry32 } from "./random";

/**
 * A procedural brain in normalized units: about 2 long, x across the hemispheres, y up, front at +z.
 * The shape is a few signed fields (negative inside): each hemisphere is an ellipsoid flattened on its
 * inner and lower sides and blended with a temporal lobe, plus a two-lobed cerebellum and a brainstem.
 * The folds of the cortex are the zero set of a domain-warped noise, which draws meandering grooves
 * the way real sulci look.
 */

export type Vec3 = [number, number, number];

const HEMI = { cx: 0.37, cy: 0.05, ax: 0.4, axMedial: 0.35, ay: 0.6, ayBottom: 0.42, az: 0.93 };
const TEMPORAL = { cx: 0.46, cy: -0.22, cz: 0.12, ax: 0.21, ay: 0.19, az: 0.53 };
const CEREBELLUM = { cy: -0.43, cz: -0.6, lobeX: 0.21, ax: 0.33, ay: 0.21, az: 0.3 };
const STEM = { top: [0, -0.26, -0.2] as Vec3, bottom: [0, -0.98, -0.36] as Vec3, r0: 0.12, r1: 0.085 };

/** Where rays start when projecting onto each part: points well inside it. */
export const HEMISPHERE_CENTER = (side: number): Vec3 => [side * HEMI.cx, 0.0, 0.0];
export const CEREBELLUM_CENTER: Vec3 = [0, CEREBELLUM.cy, CEREBELLUM.cz];

// Math.hypot is several times slower than a plain square root in V8, and these run millions of times.
function ellipsoid(qx: number, qy: number, qz: number, ax: number, ay: number, az: number): number {
  const x = qx / ax;
  const y = qy / ay;
  const z = qz / az;
  return (Math.sqrt(x * x + y * y + z * z) - 1) * Math.min(ax, ay, az);
}

function length3(x: number, y: number, z: number): number {
  return Math.sqrt(x * x + y * y + z * z);
}

/** Smooth minimum: blends two fields with a crease where they meet (the lateral fissure). */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function hemisphereParts(x: number, y: number, z: number, side: number): [number, number] {
  const qx = x - side * HEMI.cx;
  const qy = y - HEMI.cy;
  const front = Math.max(0, z / HEMI.az);
  const back = Math.max(0, -z / HEMI.az);
  // Flatter on the inner side (facing the other hemisphere), narrower toward the poles.
  const ax = (qx * side < 0 ? HEMI.axMedial : HEMI.ax) * (1 - 0.2 * front * front - 0.1 * back * back);
  const ay = (qy < 0 ? HEMI.ayBottom : HEMI.ay) * (1 - 0.12 * front * front);
  const main = ellipsoid(qx, qy, z, ax, ay, HEMI.az);
  const temporal = ellipsoid(x - side * TEMPORAL.cx, y - TEMPORAL.cy, z - TEMPORAL.cz, TEMPORAL.ax, TEMPORAL.ay, TEMPORAL.az);
  return [main, temporal];
}

/** One hemisphere (side −1 left, +1 right). */
export function hemisphereField(x: number, y: number, z: number, side: number): number {
  const [main, temporal] = hemisphereParts(x, y, z, side);
  return smin(main, temporal, 0.05);
}

export function cortexField(x: number, y: number, z: number): number {
  return Math.min(hemisphereField(x, y, z, -1), hemisphereField(x, y, z, 1));
}

export function cerebellumField(x: number, y: number, z: number): number {
  const qy = y - CEREBELLUM.cy;
  const qz = z - CEREBELLUM.cz;
  const { lobeX, ax, ay, az } = CEREBELLUM;
  return smin(ellipsoid(x + lobeX, qy, qz, ax, ay, az), ellipsoid(x - lobeX, qy, qz, ax, ay, az), 0.06);
}

/** Point on the brainstem's axis at t ∈ [0, 1] (0 = top) and its radius there. */
export function stemAxis(t: number): { p: Vec3; r: number } {
  const { top, bottom, r0, r1 } = STEM;
  return {
    p: [top[0] + (bottom[0] - top[0]) * t, top[1] + (bottom[1] - top[1]) * t, top[2] + (bottom[2] - top[2]) * t],
    r: r0 + (r1 - r0) * t,
  };
}

type Field = (x: number, y: number, z: number) => number;

/** Surface point of `field` on the ray from `center` toward `q` (bisection), and the outward normal there. */
export function projectRay(field: Field, center: Vec3, q: Vec3, maxDistance = 1.6): { p: Vec3; n: Vec3; r: number } {
  let dx = q[0] - center[0];
  let dy = q[1] - center[1];
  let dz = q[2] - center[2];
  const len = length3(dx, dy, dz) || 1;
  dx /= len;
  dy /= len;
  dz /= len;
  let lo = 0;
  let hi = maxDistance;
  let flo = field(center[0], center[1], center[2]);
  let fhi = field(center[0] + dx * hi, center[1] + dy * hi, center[2] + dz * hi);
  for (let i = 0; i < 11; i++) {
    const mid = (lo + hi) / 2;
    const f = field(center[0] + dx * mid, center[1] + dy * mid, center[2] + dz * mid);
    if (f < 0) [lo, flo] = [mid, f];
    else [hi, fhi] = [mid, f];
  }
  // The bracket is tiny now: finish with a straight-line interpolation instead of more halvings.
  const r = fhi - flo > 1e-9 ? lo + ((hi - lo) * -flo) / (fhi - flo) : (lo + hi) / 2;
  const p: Vec3 = [center[0] + dx * r, center[1] + dy * r, center[2] + dz * r];
  return { p, n: normalOf(field, p), r };
}

/** Gradient of the field by forward differences (four evaluations instead of six). */
export function normalOf(field: Field, [x, y, z]: Vec3): Vec3 {
  const h = 1e-3;
  const f0 = field(x, y, z);
  const nx = field(x + h, y, z) - f0;
  const ny = field(x, y + h, z) - f0;
  const nz = field(x, y, z + h) - f0;
  const len = length3(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

/** Brainstem surface: the closest axis point to q, pushed out to the radius. */
export function projectStem(q: Vec3): { p: Vec3; n: Vec3 } {
  const { top, bottom } = STEM;
  const ax = bottom[0] - top[0];
  const ay = bottom[1] - top[1];
  const az = bottom[2] - top[2];
  const t = Math.min(1, Math.max(0, ((q[0] - top[0]) * ax + (q[1] - top[1]) * ay + (q[2] - top[2]) * az) / (ax * ax + ay * ay + az * az)));
  const { p: c, r } = stemAxis(t);
  let nx = q[0] - c[0];
  let ny = q[1] - c[1];
  let nz = q[2] - c[2];
  const len = length3(nx, ny, nz);
  if (len < 1e-6) [nx, ny, nz] = [0, 0, 1];
  else [nx, ny, nz] = [nx / len, ny / len, nz / len];
  return { p: [c[0] + nx * r, c[1] + ny * r, c[2] + nz * r], n: [nx, ny, nz] };
}

/** The decorative point cloud that draws the brain: cortex, cerebellum and brainstem. */
export interface CortexCloud {
  count: number;
  positions: Float32Array;
  /** Outward normal per point, so the shader can fade the far side and light the rim. */
  normals: Float32Array;
  /** Brightness 0–1: crowns of the gyri are bright, the sulci dark. */
  shades: Float32Array;
}

export interface CortexCounts {
  cortex: number;
  cerebellum: number;
  stem: number;
}

const DEFAULT_COUNTS: CortexCounts = { cortex: 80_000, cerebellum: 12_000, stem: 3_000 };

const cache = new Map<string, CortexCloud>();

/** The cloud depends only on the counts and the seed, never on the vault: built once and cached. */
export function computeCortex(counts: CortexCounts = DEFAULT_COUNTS, seed = 0xb7a1): CortexCloud {
  const key = `${counts.cortex}/${counts.cerebellum}/${counts.stem}/${seed}`;
  const known = cache.get(key);
  if (known) return known;

  const total = counts.cortex + counts.cerebellum + counts.stem;
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const shades = new Float32Array(total);
  const rand = mulberry32(seed);
  const warp = createNoise3(seed ^ 0x51a3);
  const folds = createNoise3(seed ^ 0x2c97);
  const grain = createNoise3(seed ^ 0x7e11);
  let n = 0;
  const push = (p: Vec3, normal: Vec3, shade: number) => {
    positions.set(p, n * 3);
    normals.set(normal, n * 3);
    shades[n] = shade;
    n++;
  };

  // Cortex: points spread evenly over an ellipsoid the size of the hemisphere, then pushed along the
  // ray from its center onto the real surface (close enough to keep the density even), then folded.
  const fields: Record<number, Field> = {
    [-1]: (x, y, z) => hemisphereField(x, y, z, -1),
    [1]: (x, y, z) => hemisphereField(x, y, z, 1),
  };
  const [ea, eb, ec] = [0.4, 0.55, 0.93];
  const gmax = Math.max(eb * ec, ea * ec, ea * eb);
  let attempts = 0;
  while (n < counts.cortex && attempts < counts.cortex * 12) {
    attempts++;
    const side = rand() < 0.5 ? -1 : 1;
    let ux = gaussian(rand);
    let uy = gaussian(rand);
    let uz = gaussian(rand);
    const ul = length3(ux, uy, uz) || 1;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    // Uniform by area on the ellipsoid: keep each direction in proportion to the area it covers.
    const g = length3(eb * ec * ux, ea * ec * uy, ea * eb * uz);
    if (rand() * gmax > g) continue;
    if (ux * side < -0.6 && rand() > 0.3) continue; // inner wall: mostly hidden
    const center = HEMISPHERE_CENTER(side);
    const hit = projectRay(fields[side], center, [center[0] + ea * ux, center[1] + eb * uy, center[2] + ec * uz], 1.2);

    const [x, y, z] = hit.p;
    const sulcus = cortexSulcus(x, y, z, side, warp, folds);
    if (rand() < 0.85 * sulcus) continue; // few points down in the grooves: they read as dark lines
    const depth = 0.03 * sulcus;
    const p: Vec3 = [x - hit.n[0] * depth, y - hit.n[1] * depth, z - hit.n[2] * depth];
    const texture = 0.85 + 0.15 * grain(x * 22, y * 22, z * 22);
    push(p, hit.n, Math.max(0.06, Math.pow(1 - sulcus, 2) * texture));
  }
  const cortexEnd = n;

  // Cerebellum: two lobes with fine horizontal folia; points tucked under the cortex are dropped.
  attempts = 0;
  while (n < cortexEnd + counts.cerebellum && attempts < counts.cerebellum * 12) {
    attempts++;
    const d: Vec3 = [gaussian(rand), gaussian(rand), gaussian(rand)];
    const q: Vec3 = [CEREBELLUM_CENTER[0] + d[0], CEREBELLUM_CENTER[1] + d[1], CEREBELLUM_CENTER[2] + d[2]];
    const hit = projectRay(cerebellumField, CEREBELLUM_CENTER, q, 1.0);
    const [x, y, z] = hit.p;
    if (cortexField(x, y, z) < 0.005) continue;
    const folia = Math.sin(y * 95 + 2.2 * warp(x * 3, y * 3, z * 3));
    const groove = 1 - smoothstep(-0.2, 0.6, folia);
    if (rand() < 0.5 * groove) continue;
    const depth = 0.012 * groove;
    push([x - hit.n[0] * depth, y - hit.n[1] * depth, z - hit.n[2] * depth], hit.n, 0.2 + 0.7 * (1 - groove));
  }
  const cerebellumEnd = n;

  // Brainstem: a tapering column with faint vertical fibers.
  attempts = 0;
  while (n < cerebellumEnd + counts.stem && attempts < counts.stem * 12) {
    attempts++;
    const t = rand();
    const a = rand() * Math.PI * 2;
    const { p: c, r } = stemAxis(t);
    const nrm: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const p: Vec3 = [c[0] + nrm[0] * r, c[1], c[2] + nrm[2] * r];
    if (cortexField(p[0], p[1], p[2]) < 0 || cerebellumField(p[0], p[1], p[2]) < 0) continue;
    push(p, nrm, 0.25 + 0.3 * (0.5 + 0.5 * Math.sin(a * 14)) * (1 - 0.4 * t));
  }

  const cloud: CortexCloud = {
    count: n,
    positions: positions.subarray(0, n * 3),
    normals: normals.subarray(0, n * 3),
    shades: shades.subarray(0, n),
  };
  cache.set(key, cloud);
  return cloud;
}

/**
 * How deep in a groove a cortex point is, 0 (crown of a gyrus) to 1 (bottom of a sulcus): the noise
 * folds everywhere, plus the two landmarks that make it read as a brain — the central sulcus running
 * down from the top, and the lateral fissure above the temporal lobe.
 */
function cortexSulcus(
  x: number,
  y: number,
  z: number,
  side: number,
  warp: (x: number, y: number, z: number) => number,
  folds: (x: number, y: number, z: number) => number,
): number {
  const w = 0.6;
  const wx = warp(x * 2.1, y * 2.1, z * 2.1);
  const wy = warp(x * 2.1 + 17.3, y * 2.1 - 4.1, z * 2.1 + 9.7);
  const wz = warp(x * 2.1 - 8.2, y * 2.1 + 13.9, z * 2.1 - 21.4);
  const f = 7;
  const value = folds(x * f + w * wx, y * f + w * wy, z * f + w * wz);
  let sulcus = 1 - smoothstep(0.0, 0.14, Math.abs(value));

  // Central sulcus: from the top of each hemisphere down and slightly forward.
  const zc = -0.06 + (0.62 - y) * 0.3 + 0.025 * wx;
  if (y > -0.12 && (x - side * HEMI.cx) * side > -0.06) sulcus = Math.max(sulcus, 1 - smoothstep(0.006, 0.026, Math.abs(z - zc)));

  // Lateral fissure: where the temporal lobe meets the rest of the hemisphere.
  const [main, temporal] = hemisphereParts(x, y, z, side);
  const crease = Math.abs(main - temporal);
  if (y < 0.02) sulcus = Math.max(sulcus, 1 - smoothstep(0.004, 0.03, crease));
  return sulcus;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * A solid, invisible copy of the brain, drawn into the depth buffer only, so the cortex points on the far
 * side are hidden behind the near side as on a real object. It sits a little inside the surface, below
 * the deepest groove, so it never hides the points it is meant to carry.
 */
export function brainOccluder(inset = 0.05): { positions: Float32Array; indices: Uint32Array } {
  const positions: number[] = [];
  const indices: number[] = [];
  const shell = (field: Field, center: Vec3, scale: Vec3, rows: number, cols: number) => {
    const start = positions.length / 3;
    for (let i = 0; i <= rows; i++) {
      const v = (i / rows) * Math.PI;
      for (let j = 0; j <= cols; j++) {
        const u = (j / cols) * Math.PI * 2;
        const d: Vec3 = [Math.sin(v) * Math.cos(u) * scale[0], Math.cos(v) * scale[1], Math.sin(v) * Math.sin(u) * scale[2]];
        const hit = projectRay(field, center, [center[0] + d[0], center[1] + d[1], center[2] + d[2]], 1.6);
        positions.push(hit.p[0] - hit.n[0] * inset, hit.p[1] - hit.n[1] * inset, hit.p[2] - hit.n[2] * inset);
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = start + i * (cols + 1) + j;
        const b = a + cols + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  };
  for (const side of [-1, 1]) shell((x, y, z) => hemisphereField(x, y, z, side), HEMISPHERE_CENTER(side), [0.4, 0.55, 0.93], 48, 72);
  shell(cerebellumField, CEREBELLUM_CENTER, [0.55, 0.21, 0.3], 24, 48);
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}
