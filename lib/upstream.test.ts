import { test } from "node:test";
import assert from "node:assert/strict";
import { buildUpstreamBody, maxOutOf, thinkingOff } from "./upstream.ts";
import { MODELS } from "./models.ts";

const m = MODELS[0];

test("only allow-listed fields reach the host; caller identity fields are dropped", () => {
  const body = { model: m.id, stream: true, temperature: 0.2, user: "0xWALLET", ip: "1.2.3.4", metadata: { wallet: "x" }, max_tokens: 500 };
  const out = buildUpstreamBody(m, body, [{ role: "user", content: "hi" }], maxOutOf(body));
  assert.deepEqual(Object.keys(out).sort(), ["max_tokens", "messages", "model", "stream", "stream_options", "temperature"]);
  assert.equal(out.model, m.upstream);
  assert.ok(!JSON.stringify(out).includes("WALLET"));
});

test("max tokens defaults to 2048 and is capped at 8192", () => {
  assert.equal(maxOutOf({}), 2048);
  assert.equal(maxOutOf({ max_tokens: 99999 }), 8192);
  assert.equal(maxOutOf({ max_completion_tokens: 10 }), 10);
});

test("thinking is turned off when asked, or when max_tokens leaves no room for it", () => {
  assert.equal(thinkingOff({}, 2048), false);
  assert.equal(thinkingOff({ max_tokens: 20 }, 20), true);
  assert.equal(thinkingOff({ max_tokens: 2000 }, 2000), false);
  assert.equal(thinkingOff({ reasoning_effort: "none" }, 2048), true);
  assert.equal(thinkingOff({ max_tokens: 20, reasoning_effort: "high" }, 20), false);
  const out = buildUpstreamBody(m, { max_tokens: 20 }, [{ role: "user", content: "hi" }], 20) as Record<string, unknown>;
  assert.deepEqual(out.chat_template_kwargs, { enable_thinking: false });
});
