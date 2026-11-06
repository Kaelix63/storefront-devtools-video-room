import test from "node:test";
import assert from "node:assert/strict";
import { decideRelease } from "../src/release_decision.ts";

test("release is allowed only after build, room, and rollback checks pass", () => {
  assert.equal(decideRelease({ buildPassed: true, roomReady: true, rollbackPrepared: true }), "release");
  assert.equal(decideRelease({ buildPassed: true, roomReady: false, rollbackPrepared: true }), "hold");
});
