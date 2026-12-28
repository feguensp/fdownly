import { test } from "node:test";
import assert from "node:assert/strict";
import { canAutoRenew, failureHint } from "../apps/desktop/src/lib/download-health.ts";
import { findDuplicates, siblingName } from "../apps/desktop/src/lib/add-preflight.ts";

test("automatic renewal is limited to failed signed HTTPS links", () => {
  const item = { status: "failed", url: "https://files.example/a?X-Amz-Signature=abc" };
  const error = "Server error: 403 - Forbidden";
  assert.equal(canAutoRenew(item, error), true);
  assert.equal(canAutoRenew(item, "HTTP 429"), false);
  for (const change of [
    { status: "paused" }, { torrent: {} }, { url: "https://files.example/a?id=1" },
    { url: "http://files.example/a?sig=a" }, { url: "https://files.example/a.mpd?sig=x" },
  ]) assert.equal(canAutoRenew({ ...item, ...change }, error), false);
});

test("failure hints distinguish login, throttling, missing files and disk errors", () => {
  assert.equal(failureHint("HTTP 401"), "login");
  assert.equal(failureHint("HTTP 429"), "wait");
  assert.equal(failureHint("HTTP 404"), "missing");
  assert.equal(failureHint("No space left on device"), "space");
  assert.equal(failureHint("unknown"), null);
});

test("a matching destination alone cannot resume an unrelated URL", () => {
  const files = ["demo.zip", "demo (1).zip"].map(filename => ({
    filename, destination: "files", url: "https://example.org/a",
  }));
  const matches = findDuplicates(files, "https://example.org/b", "files", "demo.zip");
  assert.equal(matches.sameUrl, null);
  assert.equal(matches.samePath, files[0]);
  assert.equal(siblingName(files, "files", "demo.zip"), "demo (2).zip");
  assert.equal(siblingName(files, "files", ".env"), ".env (1)");
});
