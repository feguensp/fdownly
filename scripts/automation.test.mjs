import { test } from "node:test";
import assert from "node:assert/strict";
import { nextDeadline, selectionState, suggestedName } from "../apps/desktop/src/lib/automation.ts";

test("speed deadlines use the next local clock time", () => {
  const now = new Date(2026, 11, 31, 23, 45, 30);
  assert.equal(nextDeadline("23:55", now), new Date(2026, 11, 31, 23, 55).getTime());
  assert.equal(nextDeadline("00:15", now), new Date(2027, 0, 1, 0, 15).getTime());
  assert.equal(nextDeadline("24:00", now), null);
});

test("names preserve extensions and omit credentials, queries and paths", () => {
  const url = "https://user:pass@www.example.org/private?secret=1";
  const date = new Date(2026, 0, 2);
  assert.equal(suggestedName("my__file.pdf", url, "original"), "my__file.pdf");
  assert.equal(suggestedName("my__file.pdf", url, "site-date", date), "2026-01-02 - example.org - my file.pdf");
  assert.equal(suggestedName("my__file.part01.rar", url, "clean"), "my__file.part01.rar");
  assert.equal(suggestedName("a__b.tar.gz", url, "clean"), "a b.tar.gz");
});

test("completion requires every selected file and cancels on failure or removal", () => {
  const ids = ["a", "b"];
  const files = new Map([["a", { status: "completed" }], ["b", { status: "paused" }]]);
  assert.equal(selectionState(ids, files), "waiting");
  files.get("b").status = "completed";
  assert.equal(selectionState(ids, files), "finished");
  files.get("b").status = "failed";
  assert.equal(selectionState(ids, files), "cancel");
  files.delete("b");
  assert.equal(selectionState(ids, files), "cancel");
});
