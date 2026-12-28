/**
 * Checks before adding a download:
 * the same URL or the same file is already in the list, or the disk is too
 * small. They warn; the user can still add.
 */
import type { Download } from "@/types";

/**
 * Compare URLs without the fragment (except in old MEGA links, `/#!id!key`,
 * where it is all that tells files apart), with the scheme and host lowercased.
 */
export function urlKey(url: string): string {
  try {
    const u = new URL(url.trim());
    if (!u.hash.startsWith("#!")) u.hash = "";
    return u.href;
  } catch {
    return url.trim();
  }
}

/**
 * Compare file paths whatever the separator, trailing slash or (on Windows
 * and macOS, whose file systems ignore it) case.
 */
export function pathKey(folder: string, filename: string, caseInsensitive: boolean): string {
  const joined = `${folder.replace(/[\\/]+$/, "")}/${filename}`.replace(/[\\/]+/g, "/");
  return caseInsensitive ? joined.toLowerCase() : joined;
}

const caseInsensitiveFs = () =>
  typeof navigator !== "undefined" && /win|mac/i.test(navigator.platform ?? navigator.userAgent);

export interface Duplicates {
  sameUrl: Download | null;
  samePath: Download | null;
}

/** Suggest a sibling name without colliding with another queued file. */
export function siblingName(downloads: Iterable<Download>, folder: string, name: string): string {
  const insensitive = caseInsensitiveFs();
  const taken = new Set(Array.from(downloads, d => pathKey(d.destination, d.filename, insensitive)));
  const dot = name.lastIndexOf(".");
  const split = dot > 0 ? dot : name.length;
  for (let i = 1; ; i++) {
    const candidate = name.slice(0, split) + " (" + i + ")" + name.slice(split);
    if (!taken.has(pathKey(folder, candidate, insensitive))) return candidate;
  }
}

export function findDuplicates(
  downloads: Iterable<Download>,
  url: string,
  destination: string,
  filename: string,
  caseInsensitive = caseInsensitiveFs()
): Duplicates {
  const wantUrl = url.trim() ? urlKey(url) : null;
  const wantPath = destination.trim() && filename.trim() ? pathKey(destination, filename, caseInsensitive) : null;
  let sameUrl: Download | null = null;
  let samePath: Download | null = null;
  for (const d of downloads) {
    if (!sameUrl && wantUrl && (urlKey(d.url) === wantUrl || (d.final_url && urlKey(d.final_url) === wantUrl))) {
      sameUrl = d;
    }
    if (!samePath && wantPath && pathKey(d.destination, d.filename, caseInsensitive) === wantPath) {
      samePath = d;
    }
    if (sameUrl && samePath) break;
  }
  return { sameUrl, samePath };
}
