import { test } from "node:test";
import assert from "node:assert/strict";
import { kieTask, resultUrl, kieAffords, kieCost } from "./kie.ts";

test("result URL from resultUrls or the first Suno track", () => {
  assert.equal(resultUrl(JSON.stringify({ resultUrls: ["https://x/a.png"] })), "https://x/a.png");
  assert.equal(resultUrl(JSON.stringify({ data: [{ audio_url: "https://x/1.mp3" }, { audio_url: "https://x/2.mp3" }] })), "https://x/1.mp3");
  assert.equal(resultUrl(undefined), null);
});

test("tasks carry the prompt and fixed settings only", () => {
  const v = kieTask("kie:bytedance/seedance-2-fast", "a forest", 6);
  assert.deepEqual(Object.keys(v), ["model", "input"]);
  assert.equal((v.input as { duration: number }).duration, 6);
  assert.equal((kieTask("kie:z-image", "x".repeat(2000), 1).input as { prompt: string }).prompt.length, 1000);
  assert.throws(() => kieTask("kie:unknown", "x", 1));
});

test("balance guard refuses what the host can't cover, allows when unknown, refuses with no host key", () => {
  const g = globalThis as unknown as { __kieCredits?: { at: number; credits: number | null } };
  const had = process.env.KIE_API_KEY;
  delete process.env.KIE_API_KEY;
  assert.equal(kieAffords("kie:z-image", 1), false, "no media host key: refused before any hold");
  process.env.KIE_API_KEY = "test";
  assert.equal(kieCost("kie:bytedance/seedance-2-fast", 6), 24.8 * 6);
  g.__kieCredits = { at: 0, credits: 18.8 };
  assert.equal(kieAffords("kie:z-image", 1), true);
  assert.equal(kieAffords("kie:bytedance/seedance-2-fast", 6), false);
  assert.equal(kieAffords("kie:unknown", 1), false);
  g.__kieCredits = { at: 0, credits: null };
  assert.equal(kieAffords("kie:bytedance/seedance-2-fast", 6), true);
  delete g.__kieCredits;
  if (had === undefined) delete process.env.KIE_API_KEY; else process.env.KIE_API_KEY = had;
});
