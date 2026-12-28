/**
 * Settings the interface keeps itself (in localStorage). The engine does not
 * know them, so they must survive loading its settings.
 */
import type { Settings } from "@/types";

export type LocalSettings = Required<
  Pick<
    Settings,
    | "data_saver"
    | "auto_check_updates"
    | "after_downloads_action"
    | "history_days"
    | "filename_style"
    | "notify_on_complete"
    | "notify_on_error"
    | "notify_sound"
    | "toast_show_success"
    | "toast_show_error"
    | "toast_show_info"
  >
>;

export const LOCAL_DEFAULTS: LocalSettings = {
  data_saver: false,
  auto_check_updates: true,
  after_downloads_action: "none",
  history_days: 0,
  filename_style: "original",
  notify_on_complete: true,
  notify_on_error: true,
  notify_sound: true,
  toast_show_success: true,
  toast_show_error: true,
  toast_show_info: true,
};

const STORAGE: Record<keyof LocalSettings, string> = {
  data_saver: "fdownly-data-saver",
  auto_check_updates: "dlman-auto-check-updates",
  after_downloads_action: "dlman-after-downloads-action",
  history_days: "fdownly-history-days",
  filename_style: "fdownly-filename-style",
  notify_on_complete: "fdownly-notify-on-complete",
  notify_on_error: "fdownly-notify-on-error",
  notify_sound: "fdownly-notify-sound",
  toast_show_success: "fdownly-toast-success",
  toast_show_error: "fdownly-toast-error",
  toast_show_info: "fdownly-toast-info",
};
const KEYS = Object.keys(STORAGE) as (keyof LocalSettings)[];

const CHOICES: Partial<Record<keyof LocalSettings, readonly unknown[]>> = {
  after_downloads_action: ["none", "shutdown", "sleep", "hibernate", "quit"],
  filename_style: ["original", "clean", "site", "date", "site-date"],
};

/** The local settings in `value` that are valid; anything else is left out. */
export function cleanLocal(value: unknown): Partial<LocalSettings> {
  const from = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const valid = KEYS.filter((key) => {
    const v = from[key];
    if (CHOICES[key]) return CHOICES[key].includes(v);
    if (key === "history_days") return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 36500;
    return typeof v === "boolean";
  });
  return Object.fromEntries(valid.map((key) => [key, from[key]]));
}

export function writeLocal(values: Partial<Settings>): void {
  for (const key of KEYS) {
    if (values[key] !== undefined) globalThis.localStorage?.setItem(STORAGE[key], String(values[key]));
  }
}

export function readLocal(): LocalSettings {
  const storage = globalThis.localStorage;
  const stored = KEYS.map((key) => {
    const text = storage?.getItem(STORAGE[key]) ?? null;
    if (text === null) return [key, undefined];
    if (typeof LOCAL_DEFAULTS[key] === "boolean") return [key, text === "true" ? true : text === "false" ? false : undefined];
    return [key, key === "history_days" ? Number(text) : text];
  });
  return { ...LOCAL_DEFAULTS, ...cleanLocal(Object.fromEntries(stored)) };
}

export function pickLocal(settings: Settings): LocalSettings {
  return { ...LOCAL_DEFAULTS, ...cleanLocal(settings) };
}
