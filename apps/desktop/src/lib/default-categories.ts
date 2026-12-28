import type { Category } from "@/stores/categories";

const DOCUMENTS = "00000000-0000-0000-0000-000000000003";
const DISC_IMAGES = "00000000-0000-0000-0000-000000000007";

// Fixed ids, so they are the same in every installation. The name is also the
// folder name on disk; `icon` is an id of lib/categoryIcons.
export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: "00000000-0000-0000-0000-000000000001",
    name: "Music",
    icon: "music",
    color: "#22c55e",
    extensions: ["mp3", "wav", "flac", "aac", "m4a", "ogg", "wma"],
  },
  {
    id: "00000000-0000-0000-0000-000000000002",
    name: "Videos",
    icon: "film",
    color: "#ef4444",
    extensions: ["mp4", "mkv", "avi", "mov", "wmv", "flv", "webm"],
  },
  {
    id: DOCUMENTS,
    name: "Documents",
    icon: "file-text",
    color: "#3b82f6",
    extensions: ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "rtf", "md"],
  },
  {
    id: "00000000-0000-0000-0000-000000000004",
    name: "Images",
    icon: "image",
    color: "#a855f7",
    extensions: ["jpg", "jpeg", "png", "gif", "bmp", "svg", "webp", "ico"],
  },
  {
    id: "00000000-0000-0000-0000-000000000005",
    name: "Archives",
    icon: "archive",
    color: "#f59e0b",
    extensions: ["zip", "rar", "7z", "tar", "gz", "bz2", "xz"],
  },
  {
    id: "00000000-0000-0000-0000-000000000006",
    name: "Programs",
    icon: "box",
    color: "#06b6d4",
    extensions: ["exe", "msi", "dmg", "pkg", "deb", "rpm", "app"],
  },
  {
    id: DISC_IMAGES,
    name: "Disc Images",
    icon: "disc",
    color: "#64748b",
    extensions: ["iso", "bin", "cue", "img"],
  },
];

/**
 * Add what version 1 brought (.md in Documents, Disc Images) to categories
 * saved before. Extensions the user already filed somewhere stay there.
 */
export function addNewDefaults(saved: [string, Category][]): [string, Category][] {
  const used = new Set(saved.flatMap(([, c]) => c.extensions.map((e) => e.trim().replace(/^\.+/, "").toLowerCase())));
  const result = saved.map(([id, c]): [string, Category] =>
    id === DOCUMENTS && !used.has("md") ? [id, { ...c, extensions: [...c.extensions, "md"] }] : [id, c],
  );
  const disc = DEFAULT_CATEGORIES.find((c) => c.id === DISC_IMAGES)!;
  const extensions = disc.extensions.filter((e) => !used.has(e));
  if (extensions.length && !saved.some(([id, c]) => id === DISC_IMAGES || c.name.toLowerCase() === "disc images")) {
    result.push([DISC_IMAGES, { ...disc, extensions }]);
  }
  return result;
}
