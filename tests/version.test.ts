// Version comparison used by the update check. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { compareVersions, versionFromTag } from "../src/version.ts";

test("versionFromTag reads release tags", () => {
  assert.equal(versionFromTag("v0.1.3"), "0.1.3");
  assert.equal(versionFromTag("0.2.0"), "0.2.0");
  assert.equal(versionFromTag(" V1.0 "), "1.0");
  assert.equal(versionFromTag("nightly"), null);
  assert.equal(versionFromTag("v1.0-beta"), null);
  assert.equal(versionFromTag(""), null);
});

test("compareVersions compares numerically", () => {
  assert.equal(compareVersions("0.1.3", "0.1.2"), 1);
  assert.equal(compareVersions("0.1.2", "0.1.3"), -1);
  assert.equal(compareVersions("0.1.2", "0.1.2"), 0);
  assert.equal(compareVersions("0.1.10", "0.1.9"), 1);
  assert.equal(compareVersions("1.0", "0.9.9"), 1);
  assert.equal(compareVersions("0.2", "0.2.0"), 0);
});
