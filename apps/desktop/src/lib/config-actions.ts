/** Settings ▸ Advanced: back up, restore and reset the settings. */
import { invoke } from "@tauri-apps/api/core";
import { systemLanguage } from "@/i18n/apply";
import { readConfig, writeConfig, type ConfigParts } from "@/lib/config-file";
import { joinFolder } from "@/lib/native-path";
import { cleanLocal, LOCAL_DEFAULTS, pickLocal } from "@/lib/local-settings";
import { useCategoryStore } from "@/stores/categories";
import { DEFAULT_EXTRACTION_POLICY, useExtractionStore } from "@/stores/extraction";
import { useSettingsStore } from "@/stores/settings";
import { exportView, resetView, restoreView } from "@/stores/view-preferences";
import type { Settings } from "@/types";

const FILTERS = [{ name: "JSON", extensions: ["json"] }];

/** Returns false when no file was chosen. */
export async function backupConfig(): Promise<boolean> {
  const { save } = await import("@tauri-apps/plugin-dialog");
  const { writeTextFile } = await import("@tauri-apps/plugin-fs");
  const day = new Date().toLocaleDateString("sv-SE");
  const folder = await invoke<string>("data_folder");
  const path = await save({ filters: FILTERS, defaultPath: joinFolder(folder, `fdownly-settings-${day}.json`) });
  if (!path) return false;
  const text = writeConfig({
    settings: await invoke<Record<string, unknown>>("backup_settings"),
    local: pickLocal(useSettingsStore.getState().settings),
    view: exportView(),
    extraction: useExtractionStore.getState().policy,
    categories: [...useCategoryStore.getState().categories.values()],
  });
  await writeTextFile(path, text);
  return true;
}

/** Choose and check a backup file; null when none was chosen. */
export async function chooseConfig(): Promise<ConfigParts | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const { readTextFile } = await import("@tauri-apps/plugin-fs");
  const path = await open({ filters: FILTERS, multiple: false, defaultPath: await invoke<string>("data_folder") });
  if (typeof path !== "string") return null;
  return readConfig(await readTextFile(path), useSettingsStore.getState().settings.default_download_path);
}

export async function restoreConfig(config: ConfigParts): Promise<void> {
  // The engine first: it refuses invalid settings, and then nothing changes.
  const saved = await invoke<Settings>("restore_settings", { settings: config.settings });
  useSettingsStore.getState().adopt(saved, cleanLocal(config.local));
  useCategoryStore.getState().replaceCategories(config.categories);
  restoreView(config.view);
  if (config.extraction) await useExtractionStore.getState().setPolicy(config.extraction);
}

export async function resetConfig(): Promise<void> {
  const saved = await invoke<Settings>("reset_settings", { language: systemLanguage() });
  useSettingsStore.getState().adopt(saved, LOCAL_DEFAULTS);
  useCategoryStore.getState().resetToDefaults();
  resetView();
  await useExtractionStore.getState().setPolicy(DEFAULT_EXTRACTION_POLICY);
}
