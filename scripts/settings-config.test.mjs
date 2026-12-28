import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readConfig, writeConfig } from "../apps/desktop/src/lib/config-file.ts";
import { addNewDefaults, DEFAULT_CATEGORIES } from "../apps/desktop/src/lib/default-categories.ts";
import { cleanLocal, LOCAL_DEFAULTS, readLocal, writeLocal } from "../apps/desktop/src/lib/local-settings.ts";

beforeEach(() => {
  const data = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) },
  });
});

const HERE = "C:\\Users\\me\\Downloads";
const parts = (over = {}) => ({
  settings: { language: "fr" }, local: LOCAL_DEFAULTS, view: { density: "compact" }, extraction: null,
  categories: DEFAULT_CATEGORIES, ...over,
});

test("updates are checked for until that is turned off", () => {
  assert.deepEqual(readLocal(), LOCAL_DEFAULTS);
  assert.equal(readLocal().auto_check_updates, true);
  writeLocal({ auto_check_updates: false });
  assert.equal(readLocal().auto_check_updates, false);
});

test("notification choices survive a restart, and bad values do not", () => {
  writeLocal({ notify_on_complete: false, history_days: 30, language: "fr" });
  assert.equal(readLocal().notify_on_complete, false);
  assert.equal(readLocal().notify_sound, true);
  assert.equal(readLocal().history_days, 30);
  assert.deepEqual(cleanLocal({ after_downloads_action: "format", history_days: -1, notify_sound: "no", toast_show_info: false }), { toast_show_info: false });
});

test("saved categories get the new defaults without taking extensions", () => {
  const old = DEFAULT_CATEGORIES.slice(0, 6).map((c) => [c.id, { ...c, extensions: c.extensions.filter((e) => e !== "md") }]);
  const added = new Map(addNewDefaults(old));
  assert.ok(added.get(old[2][0]).extensions.includes("md"));
  assert.deepEqual([...added.values()].at(-1).extensions, ["iso", "bin", "cue", "img"]);
  const custom = ["11111111-0000-0000-0000-000000000000", { ...old[0][1], name: "Mine", extensions: [".ISO", "md"] }];
  const kept = new Map(addNewDefaults([...old, custom]));
  assert.ok(!kept.get(old[2][0]).extensions.includes("md"));
  assert.deepEqual([...kept.values()].at(-1).extensions, ["bin", "cue", "img"]);
  assert.deepEqual(addNewDefaults([...added]), [...added]);
});

test("a backup reads back as it was written", () => {
  assert.deepEqual(readConfig(writeConfig(parts()), HERE), parts());
});

test("other files, newer versions and folders outside are refused", () => {
  for (const text of ["", "{}", "[]", '{"version":"1.0","downloads":[]}']) assert.throws(() => readConfig(text, HERE), /invalid/);
  const file = JSON.parse(writeConfig(parts()));
  assert.throws(() => readConfig(JSON.stringify({ ...file, version: 2 }), HERE), /newer/);
  const outside = [{ ...DEFAULT_CATEGORIES[0], name: "..\\..\\Startup" }];
  assert.throws(() => readConfig(writeConfig(parts({ categories: outside })), HERE), /invalid/);
});

test("folders of another system are left out", () => {
  const extraction = { auto_extract: true, destination_mode: "custom", custom_destination: "/home/me/x", conflict_policy: "rename" };
  const categories = [{ ...DEFAULT_CATEGORIES[0], customPath: "/home/me/Music" }, { ...DEFAULT_CATEGORIES[1], customPath: "D:\\Video" }];
  const read = readConfig(writeConfig(parts({ extraction, categories })), HERE);
  assert.equal(read.extraction.destination_mode, "subfolder");
  assert.equal(read.categories[0].customPath, undefined);
  assert.equal(read.categories[1].customPath, "D:\\Video");
});
