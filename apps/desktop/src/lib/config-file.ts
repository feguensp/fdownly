/**
 * The settings backup file (Settings ▸ Advanced): what it holds, and checking
 * one before anything is changed. The engine checks its own part.
 */
import type { Category } from "@/stores/categories";
import type { ExtractionPolicy } from "@/types";

const TYPE = "fdownly-settings";
const VERSION = 1;

export interface ConfigParts {
  /** The engine's settings, without passwords. */
  settings: Record<string, unknown>;
  /** Settings the interface keeps (lib/local-settings). */
  local: unknown;
  /** How the window looks (stores/view-preferences). */
  view: unknown;
  extraction: ExtractionPolicy | null;
  categories: Category[];
}

export function writeConfig(parts: ConfigParts, now = new Date()): string {
  return JSON.stringify({ type: TYPE, version: VERSION, created_at: now.toISOString(), ...parts }, null, 2);
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** An absolute folder of this system (`sample` is one). */
function isFolderHere(path: unknown, sample: string): path is string {
  if (typeof path !== "string") return false;
  const windows = (p: string) => /^([a-z]:[\\/]|\\\\)/i.test(p);
  return windows(path) === windows(sample) && (windows(path) || path.startsWith("/") || path.startsWith("~"));
}

function readCategory(value: unknown, sample: string): Category {
  if (!isObject(value)) throw new Error("invalid");
  const { id, name, icon, color, extensions, customPath } = value;
  const ok =
    typeof id === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) &&
    typeof name === "string" && !!name.trim() && name.length <= 200 &&
    // The name is a folder below the download folder.
    !name.split(/[\\/]/).some((part) => part.trim() === "..") &&
    typeof icon === "string" && typeof color === "string" && color.length <= 100 &&
    Array.isArray(extensions) && extensions.every((e) => typeof e === "string");
  if (!ok) throw new Error("invalid");
  return {
    id: id as string,
    name: name as string,
    icon: icon as string,
    color: color as string,
    extensions: extensions as string[],
    ...(isFolderHere(customPath, sample) ? { customPath } : {}),
  };
}

/** Throws "newer" for a file of a later version, "invalid" for anything else. */
export function readConfig(text: string, folderHere: string): ConfigParts {
  let file: unknown;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("invalid");
  }
  if (!isObject(file) || file.type !== TYPE || typeof file.version !== "number") throw new Error("invalid");
  if (file.version > VERSION) throw new Error("newer");
  if (!isObject(file.settings) || !Array.isArray(file.categories)) throw new Error("invalid");
  const categories = file.categories.map((c) => readCategory(c, folderHere));
  if (new Set(categories.map((c) => c.id)).size !== categories.length) throw new Error("invalid");

  let extraction: ExtractionPolicy | null = null;
  if (isObject(file.extraction)) {
    extraction = file.extraction as unknown as ExtractionPolicy;
    if (extraction.destination_mode === "custom" && !isFolderHere(extraction.custom_destination, folderHere)) {
      extraction = { ...extraction, destination_mode: "subfolder", custom_destination: null };
    }
  }
  return { settings: file.settings, local: file.local, view: file.view, extraction, categories };
}
