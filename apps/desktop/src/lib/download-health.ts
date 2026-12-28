import type { Download } from "@/types";

export function failureHint(error: string) {
  if (/address expired|signature.*expired|\b(?:403|410)\b/i.test(error)) return "refresh";
  if (/\b401\b|authentication required/i.test(error)) return "login";
  if (/\b404\b/.test(error)) return "missing";
  if (/\b429\b|retry later/i.test(error)) return "wait";
  if (/disk full|no space|not enough (?:disk )?space/i.test(error)) return "space";
  if (/timed? ?out|connection refused|offline|dns error/i.test(error)) return "network";
  return null;
}

/** Only ask the paired browser for signed direct links. Rust rechecks
 * the candidate's identity, current status and partial-file validators. */
export function canAutoRenew(d: Download, error: string): boolean {
  if (d.torrent || d.status !== "failed" || failureHint(error) !== "refresh") return false;
  try {
    const url = new URL(d.url);
    return url.protocol === "https:" && !url.username && !url.password &&
      !/\.(m3u8|mpd)$/i.test(url.pathname) &&
      [...url.searchParams.keys()].some(key =>
        /^(sig|signature|token|expires|x-amz-signature|x-goog-signature)$/i.test(key));
  } catch {
    return false;
  }
}
