import { describe, expect, it } from "vitest";
import { recency, searchTitles, timeAgo } from "../src/render/format";

const MIN = 60_000;
const DAY = 86_400_000;

describe("timeAgo", () => {
  const now = Date.UTC(2026, 11, 18);
  it.each([
    [now - 10_000, "just now"],
    [now - 34 * MIN, "34 min ago"],
    [now - 5 * 60 * MIN, "5 h ago"],
    [now - DAY, "1 day ago"],
    [now - 12 * DAY, "12 days ago"],
    [now - 70 * DAY, "2 months ago"],
    [now - 800 * DAY, "2 years ago"],
  ])("%s → %s", (then, expected) => expect(timeAgo(then, now)).toBe(expected));
});

describe("recency", () => {
  it("is 1 for a fresh edit and fades over days", () => {
    const now = Date.now();
    expect(recency(now, now)).toBeCloseTo(1);
    expect(recency(now - 3 * DAY, now)).toBeCloseTo(Math.exp(-1));
    expect(recency(now - 60 * DAY, now)).toBeLessThan(0.001);
    expect(recency(0, now)).toBe(0);
  });
});

describe("searchTitles", () => {
  const items = [
    { index: 0, title: "Transformers", path: "ai/transformers.md" },
    { index: 1, title: "Vision transformers", path: "ai/vit.md" },
    { index: 2, title: "Attention", path: "ai/transformer_attention.md" },
    { index: 3, title: "Cooking", path: "life/cooking.md" },
  ];
  it("ranks title prefixes, then title matches, then paths", () => {
    expect(searchTitles(items, "transf")).toEqual([0, 1, 2]);
  });
  it("is case-insensitive and ignores blank queries", () => {
    expect(searchTitles(items, "COOK")).toEqual([3]);
    expect(searchTitles(items, "   ")).toEqual([]);
  });
});
