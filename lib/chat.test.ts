import { test } from "node:test";
import assert from "node:assert/strict";
import { chatCost, mediaCost, MODELS, getModel } from "./models.ts";

test("costs are integer micro-USD", () => {
  const m = getModel("nemotron-3.5-lightning")!;
  assert.equal(chatCost(m, 1_000_000, 0), 50_000); // $0.05
  assert.equal(chatCost(m, 0, 500), 100); // 500 out tokens at $0.20/M
  assert.equal(chatCost(m, 1, 1, true), null); // no list price yet
  assert.equal(mediaCost(getModel("seedance-2-fast")!, 6), 960_000);
});

test("catalog ids are unique and every model has a price", () => {
  assert.equal(new Set(MODELS.map((m) => m.id)).size, MODELS.length);
  for (const m of MODELS) assert.equal(m.price.length, m.kind === "chat" ? 2 : 1, m.id);
});
