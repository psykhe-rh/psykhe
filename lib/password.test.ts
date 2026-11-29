import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "./password.ts";

test("scrypt hash round-trips and rejects wrong or malformed input", () => {
  const h = hashPassword("hunter2");
  assert.ok(h.startsWith("scrypt:") && !h.includes("$"));
  assert.equal(verifyPassword("hunter2", h), true);
  assert.equal(verifyPassword("hunter3", h), false);
  assert.equal(verifyPassword("hunter2", undefined), false);
  assert.equal(verifyPassword("hunter2", "plain"), false);
});
