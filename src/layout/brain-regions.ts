import type { GalaxyModel, GalaxyNode } from "../model/types";
import type { Vec3 } from "./brain-shape";

/**
 * Which part of the brain each area of the vault lives in. The second-brain template's areas map to
 * the region whose job they resemble; any other vault gets the same by keywords in the hub's title or
 * folder (English and Spanish), and a hub can choose its region with a `brain_region` property.
 */

export type BrainRegionId =
  | "frontal"
  | "motor"
  | "parietal"
  | "temporal"
  | "occipital"
  | "limbic"
  | "cerebellum"
  | "brainstem"
  | "thalamus";

export type BrainPart = "cortex" | "cerebellum" | "stem" | "inner";

export interface BrainRegion {
  id: BrainRegionId;
  name: string;
  /** Why an area of this kind lives here; shown in the README. */
  role: string;
  part: BrainPart;
  /**
   * Cortex and cerebellum: directions from each hemisphere's (or lobe's) center, x for the right side
   * (mirrored for the left). Inner regions: the center of each side's shell. Brainstem: one point.
   */
  anchor: Vec3;
  /** Inner regions: half-axes of the ellipsoid shell their notes sit on. */
  shell?: Vec3;
  bilateral: boolean;
}

export const BRAIN_REGIONS: Record<BrainRegionId, BrainRegion> = {
  frontal: {
    id: "frontal",
    name: "Frontal lobe",
    role: "planning, decisions and getting things done",
    part: "cortex",
    anchor: [0.35, 0.3, 0.88],
    bilateral: true,
  },
  motor: {
    id: "motor",
    name: "Motor cortex",
    role: "turning intentions into action",
    part: "cortex",
    anchor: [0.42, 0.88, 0.14],
    bilateral: true,
  },
  parietal: {
    id: "parietal",
    name: "Parietal lobe",
    role: "putting pieces together, building",
    part: "cortex",
    anchor: [0.45, 0.72, -0.5],
    bilateral: true,
  },
  temporal: {
    id: "temporal",
    name: "Temporal lobe",
    role: "memory and language",
    part: "cortex",
    anchor: [0.92, -0.38, 0.14],
    bilateral: true,
  },
  occipital: {
    id: "occipital",
    name: "Occipital lobe",
    role: "vision: what you watch, read and listen to",
    part: "cortex",
    anchor: [0.32, 0.12, -0.95],
    bilateral: true,
  },
  limbic: {
    id: "limbic",
    name: "Limbic system",
    role: "emotion and personal memory, deep inside",
    part: "inner",
    anchor: [0.2, -0.08, -0.02],
    shell: [0.11, 0.2, 0.4],
    bilateral: true,
  },
  cerebellum: {
    id: "cerebellum",
    name: "Cerebellum",
    role: "practiced skills and movement",
    part: "cerebellum",
    anchor: [0.95, -0.1, -0.3],
    bilateral: true,
  },
  brainstem: {
    id: "brainstem",
    name: "Brainstem",
    role: "the vital functions that keep everything running",
    part: "stem",
    anchor: [0, -0.55, -0.2],
    bilateral: false,
  },
  thalamus: {
    id: "thalamus",
    name: "Thalamus",
    role: "the relay where every input arrives first",
    part: "inner",
    anchor: [0.09, -0.1, -0.08],
    shell: [0.07, 0.08, 0.13],
    bilateral: true,
  },
};

/** Checked in order: the first match wins, so "Personal projects" is a project and "Life skills" a skill. */
const KEYWORDS: Array<[BrainRegionId, RegExp]> = [
  ["thalamus", /\b(inbox|bandeja|capture|captura)\b/],
  ["brainstem", /\b(system|sistema|meta|config|admin|maintenance|mantenimiento|templates?|plantillas?)\b/],
  ["parietal", /\b(projects?|proyectos?)\b/],
  ["frontal", /\b(work|jobs?|career|carrera|trabajos?|empleos?|business|negocios?|company|empresas?|clients?|clientes?|office|oficina)\b/],
  ["temporal", /\b(knowledge|conocimientos?|learn\w*|aprend\w*|stud\w*|estudi\w*|research|investigacion|wiki|science|ciencias?|resources?|recursos?|zettel\w*)\b/],
  ["occipital", /\b(media|medios|music|musica|films?|movies?|peliculas?|cine|books?|libros?|series|games?|juegos?|videojuegos?|art|arte|photos?|fotos?)\b/],
  ["cerebellum", /\b(skills?|habilidad\w*|training|entrenamiento|sports?|deportes?|fitness|gym|practice|practica|hobb\w*|life)\b/],
  ["limbic", /\b(personal|diary|diario|journal|family|familia|people|gente|personas|self|relationships?|relaciones|emotions?|emociones|health|salud|private|privado)\b/],
];

/** When an area matches nothing, or its region is already taken by a bigger area. */
const FALLBACK: BrainRegionId[] = ["motor", "frontal", "parietal", "temporal", "occipital", "limbic", "cerebellum"];

export interface ArmPlacement {
  region: BrainRegionId;
  /** 0 for the first area in a region; 1, 2… for areas that had to share it. */
  share: number;
}

/** Lowercase, no accents, words split on anything that isn't a letter. */
export function normalizeWords(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();
}

/** The words a node is matched by: its title, its file name and the folders above it. */
function nodeWords(node: GalaxyNode): string {
  const path = (node.path ?? node.id.replace(/^folder:/, "")).replace(/\.md$/, "");
  return normalizeWords(`${node.title} ${path.split("/").join(" ")}`);
}

export function regionByKeywords(text: string): BrainRegionId | undefined {
  const words = normalizeWords(text);
  return KEYWORDS.find(([, re]) => re.test(words))?.[0];
}

/** A `brain_region` value: an id ("temporal") or a name ("Temporal lobe"), any case. */
export function parseRegion(value: string | undefined): BrainRegionId | undefined {
  if (!value) return undefined;
  const words = normalizeWords(value);
  for (const region of Object.values(BRAIN_REGIONS)) {
    if (words === region.id || words === normalizeWords(region.name)) return region.id;
  }
  return undefined;
}

/**
 * One region per arm. Bigger areas choose first; an explicit `brain_region` always wins, even if that
 * region is shared. Areas whose region is taken move to the next free one.
 */
export function assignArmRegions(model: GalaxyModel): ArmPlacement[] {
  const size = model.arms.map((arm) => countDescendants(model, arm.head));
  const order = model.arms.map((_, k) => k).sort((a, b) => size[b] - size[a] || a - b);
  const taken = new Map<BrainRegionId, number>();
  const result: ArmPlacement[] = new Array(model.arms.length);

  const take = (k: number, region: BrainRegionId) => {
    const share = taken.get(region) ?? 0;
    taken.set(region, share + 1);
    result[k] = { region, share };
  };

  // Explicit choices first, so a keyword match never pushes them aside.
  for (const k of order) {
    const explicit = parseRegion(model.nodes[model.arms[k].head].brainRegion);
    if (explicit) take(k, explicit);
  }
  for (const k of order) {
    if (result[k]) continue;
    const wanted = regionByKeywords(nodeWords(model.nodes[model.arms[k].head]));
    const free = [wanted, ...FALLBACK].find((r): r is BrainRegionId => r !== undefined && !taken.has(r));
    take(k, free ?? FALLBACK[k % FALLBACK.length]);
  }
  return result;
}

/** For notes outside the arms (core and halo): only the inbox and system folders have a place. */
export function looseRegion(node: GalaxyNode): BrainRegionId | undefined {
  const explicit = parseRegion(node.brainRegion);
  if (explicit) return explicit;
  const region = regionByKeywords(nodeWords(node));
  return region === "thalamus" || region === "brainstem" ? region : undefined;
}

function countDescendants(model: GalaxyModel, index: number): number {
  let count = 0;
  const stack = [...model.nodes[index].children];
  while (stack.length) {
    const v = stack.pop()!;
    count++;
    stack.push(...model.nodes[v].children);
  }
  return count;
}
