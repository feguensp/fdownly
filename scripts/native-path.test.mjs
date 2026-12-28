import { test } from "node:test";
import assert from "node:assert/strict";
import { expandHome, joinFolder, nativePath } from "../apps/desktop/src/lib/native-path.ts";

test("Windows paths use backslashes only", () => {
  assert.equal(expandHome("~/Downloads", "C:\\Users\\me"), "C:\\Users\\me\\Downloads");
  assert.equal(expandHome("~", "C:\\Users\\me\\"), "C:\\Users\\me");
  assert.equal(nativePath("C:\\Users\\me/Downloads"), "C:\\Users\\me\\Downloads");
  assert.equal(nativePath("\\\\nas\\share/files"), "\\\\nas\\share\\files");
  assert.equal(joinFolder("D:\\", "Video"), "D:\\Video");
  assert.equal(joinFolder("C:\\Users\\me\\Downloads", "Video"), "C:\\Users\\me\\Downloads\\Video");
});

test("paths of other systems keep their characters", () => {
  assert.equal(expandHome("~/Downloads", "/home/me/"), "/home/me/Downloads");
  assert.equal(nativePath("/home/me/a\\b"), "/home/me/a\\b");
  assert.equal(joinFolder("/home/me", "Video"), "/home/me/Video");
  assert.equal(expandHome("~other/files", "/home/me"), "~other/files");
});
