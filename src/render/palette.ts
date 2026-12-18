/**
 * Star colors: soft hues that read as real star colors on black rather than as neon, so the galaxy
 * stays calm with hundreds of points. One per arm, repeating after eight.
 */
export const ARM_COLORS = [
  "#ffd27a", // gold
  "#8ecbff", // ice blue
  "#c3a6ff", // violet
  "#ff9cc0", // rose
  "#8ef0c8", // mint
  "#ff8a70", // coral
  "#a9b4ff", // periwinkle
  "#7fe3e8", // teal
];

export const CORE_COLOR = "#fff1d6";
export const HALO_COLOR = "#9aa7c7";

/** Statuses drawn dimmer: kept for history, stale or dropped. */
export const DIM_STATUSES = new Set(["archived", "outdated", "cancelled"]);

export function armColor(arm: number): string {
  return arm < 0 ? CORE_COLOR : ARM_COLORS[arm % ARM_COLORS.length];
}

/** "#rrggbb" → [r, g, b] in 0–1. */
export function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** Mixes a color toward white by `amount` (0 = unchanged, 1 = white). */
export function towardWhite([r, g, b]: [number, number, number], amount: number): [number, number, number] {
  return [r + (1 - r) * amount, g + (1 - g) * amount, b + (1 - b) * amount];
}
