import type { App, CachedMetadata, TFile } from "obsidian";
import type { VaultNote } from "./types";

/**
 * Reads every Markdown note from Obsidian's metadata cache: path, frontmatter fields, resolved links
 * and modification time. It never opens a note's body, so the plugin knows the shape of the vault,
 * not its content.
 *
 * @param parentProperty frontmatter property that lists a note's parents ("up" in the second-brain template).
 */
export function readVault(app: App, parentProperty = "up"): VaultNote[] {
  const { metadataCache, vault } = app;
  const resolved = metadataCache.resolvedLinks;

  return vault.getMarkdownFiles().map((file) => {
    const cache = metadataCache.getFileCache(file);
    const frontmatter: Record<string, unknown> = cache?.frontmatter ?? {};
    const parents = parentPaths(app, file, cache, frontmatter, parentProperty);
    const links = Object.keys(resolved[file.path] ?? {}).filter((path) => path.endsWith(".md"));
    return {
      path: file.path,
      title: text(frontmatter.title) ?? file.basename,
      type: text(frontmatter.type),
      status: text(frontmatter.status),
      up: parents.paths,
      brokenUp: parents.broken,
      links,
      mtime: file.stat.mtime,
      brainRegion: text(frontmatter.brain_region),
    };
  });
}

/** Resolves the parent links to file paths, keeping frontmatter order; links to missing notes go to `broken`. */
function parentPaths(
  app: App,
  file: TFile,
  cache: CachedMetadata | null,
  frontmatter: Record<string, unknown>,
  property: string,
): { paths: string[]; broken: string[] } {
  const raw = frontmatter[property];
  const values = Array.isArray(raw) ? raw : raw === undefined || raw === null ? [] : [raw];
  const paths: string[] = [];
  const broken: string[] = [];
  for (const value of values) {
    const target = linkTarget(value);
    if (!target) continue;
    const dest = app.metadataCache.getFirstLinkpathDest(target, file.path);
    if (!dest) broken.push(target);
    else if (dest.extension === "md" && !paths.includes(dest.path)) paths.push(dest.path);
  }
  // Obsidian also indexes frontmatter links ("up.0", "up.1"…); use them if the raw values gave nothing.
  if (paths.length === 0 && cache?.frontmatterLinks) {
    for (const link of cache.frontmatterLinks) {
      if (link.key !== property && !link.key.startsWith(`${property}.`)) continue;
      const dest = app.metadataCache.getFirstLinkpathDest(link.link, file.path);
      if (dest && dest.extension === "md" && !paths.includes(dest.path)) paths.push(dest.path);
    }
    // What the raw values got wrong, Obsidian's index resolved: nothing is broken.
    if (paths.length > 0) broken.length = 0;
  }
  return { paths, broken };
}

/** "[[hub_work|Work]]", "[[hub_work#Active]]" and "hub_work" all point to "hub_work". */
export function linkTarget(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  let target = value.trim();
  const wiki = /^\[\[([^\]]+)\]\]$/.exec(target);
  if (wiki) target = wiki[1];
  target = target.split("|")[0].split("#")[0].trim();
  return target.length > 0 ? target : undefined;
}

function text(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
