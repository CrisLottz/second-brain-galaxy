/** "just now", "5 min ago", "3 h ago", "12 days ago", "4 months ago", "2 years ago". */
export function timeAgo(then: number, now: number): string {
  const seconds = Math.max(0, (now - then) / 1000);
  if (seconds < 60) return "just now";
  const minutes = seconds / 60;
  if (minutes < 60) return `${Math.floor(minutes)} min ago`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.floor(hours)} h ago`;
  const days = hours / 24;
  if (days < 30) return `${Math.floor(days)} ${Math.floor(days) === 1 ? "day" : "days"} ago`;
  const months = days / 30.44;
  if (months < 12) return `${Math.floor(months)} ${Math.floor(months) === 1 ? "month" : "months"} ago`;
  const years = Math.floor(days / 365.25);
  return `${years} ${years === 1 ? "year" : "years"} ago`;
}

/** 1 when edited right now, fading to 0 over about a week: how strongly a star pulses. */
export function recency(mtime: number, now: number): number {
  if (!mtime) return 0;
  const days = Math.max(0, (now - mtime) / 86_400_000);
  return Math.exp(-days / 3);
}

/** Notes whose title or path contains the query, titles that start with it first. */
export function searchTitles(
  items: Array<{ index: number; title: string; path?: string }>,
  query: string,
  limit = 8,
): number[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored: Array<[number, number, string]> = [];
  for (const item of items) {
    const title = item.title.toLowerCase();
    const path = (item.path ?? "").toLowerCase();
    let score = -1;
    if (title.startsWith(q)) score = 0;
    else if (title.includes(q)) score = 1;
    else if (path.includes(q)) score = 2;
    if (score >= 0) scored.push([score, item.index, title]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[2].length - b[2].length || (a[2] < b[2] ? -1 : 1));
  return scored.slice(0, limit).map((s) => s[1]);
}
