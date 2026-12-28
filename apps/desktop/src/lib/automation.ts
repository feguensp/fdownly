import type { Download, Settings } from "@/types";

export function selectionState(ids: string[], downloads: Map<string, Download>) {
  const states = ids.map(id => downloads.get(id)?.status);
  if (!ids.length || states.some(status => !status || status === "failed" || status === "cancelled")) return "cancel";
  return states.every(status => status === "completed") ? "finished" : "waiting";
}

/** The next occurrence of a local clock time, including overnight limits. */
export function nextDeadline(clock: string, now = new Date()): number | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) return null;
  const [hours, minutes] = clock.split(":").map(Number);
  const end = new Date(now);
  end.setHours(hours, minutes, 0, 0);
  if (end <= now) {
    end.setDate(end.getDate() + 1);
    end.setHours(hours, minutes, 0, 0);
  }
  return end.getTime();
}

export function suggestedName(name: string, source: string, style: Settings["filename_style"], now = new Date()) {
  if (!name || !style || style === "original") return name;
  // Keep archive part names and extensions intact so extractors can find siblings.
  if (/\.(?:part\d+\.rar|[rz]\d+|\d{3,}|rar|zip)$/i.test(name)) return name;
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const suffix = dot > 0 ? name.slice(dot) : "";
  const clean = stem.replace(/[_\s]+/g, " ").trim();
  if (!clean || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(clean)) return name;
  const parts: string[] = [];
  if (style === "date" || style === "site-date") {
    parts.push([now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, "0")).join("-"));
  }
  if (style === "site" || style === "site-date") {
    try {
      const host = new URL(source).hostname.replace(/^www\./, "").replace(/:/g, "-");
      if (host) parts.push(host);
    } catch { return name; }
  }
  const result = [...parts, clean + suffix].join(" - ");
  return new TextEncoder().encode(result).length <= 240 ? result : name;
}
