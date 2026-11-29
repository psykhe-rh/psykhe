// End-to-end check against a running server started with MOCK_UPSTREAM=1, an empty RPC_URL and
// REDEEM_CODES=WELCOME5:5. Usage: node scripts/smoke.mjs [baseUrl]
import assert from "node:assert/strict";
import { createSiweMessage } from "viem/siwe";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const BASE = process.argv[2] || "http://localhost:3660";
const host = new URL(BASE).host;
const jar = { v: "" };
async function call(path, init = {}, useJar = true) {
  const r = await fetch(BASE + path, { ...init, headers: { "Content-Type": "application/json", ...(useJar ? { cookie: jar.v } : {}), ...init.headers } });
  if (useJar) for (const c of r.headers.getSetCookie?.() || []) jar.v = [jar.v, c.split(";")[0]].filter(Boolean).join("; ");
  return r;
}
const j = async (path, init, useJar) => { const r = await call(path, init, useJar); return { status: r.status, body: await r.json(), r }; };
const post = (body, headers = {}) => ({ method: "POST", body: JSON.stringify(body), headers });
const chat = (model, extra = {}) => ({ model, max_tokens: 200, messages: [{ role: "user", content: "Say something short about moths." }], ...extra });
const ok = (msg) => console.log("  ✔", msg);

// 0. public routes
const models = await j("/v1/models");
assert.equal(models.status, 200);
assert.ok(models.body.data.length >= 9 && !JSON.stringify(models.body).includes("nvidia/"), "upstream ids must not leak");
ok(`/v1/models lists ${models.body.data.length} models, no upstream ids`);
const status = await j("/api/status");
assert.equal(status.status, 200);
ok(`/api/status: ${status.body.services.map((s) => `${s.name}=${s.ok ? "ok" : "down"}`).join(" ")}`);
const mediaUp = status.body.services.find((s) => s.name === "Media")?.ok;
const out = await j("/v1/outgoing", post({ ...chat("nemotron-3.5-lightning"), user: "0xWALLET" }, { "user-agent": "secret-agent", "x-forwarded-for": "9.9.9.9" }), false);
assert.ok(!JSON.stringify(out.body.sent_to_model_host).match(/WALLET|secret-agent|9\.9\.9\.9/), "identity leaked into outgoing request");
assert.equal(out.body.received.ip, "9.9.9.9");
ok("/v1/outgoing: ip, user agent and wallet do not leave");

// 1. trial (no wallet)
const anonPaid = await j("/v1/chat/completions", post(chat("mistral-large-4")), false);
assert.equal(anonPaid.status, 401);
const trialJar = { v: "" };
const t = await fetch(BASE + "/api/trial");
trialJar.v = (t.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
assert.equal((await t.json()).left, 30);
const tr = await fetch(BASE + "/v1/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", cookie: trialJar.v }, body: JSON.stringify(chat("nemotron-3.5-lightning")) });
assert.equal(tr.status, 200);
assert.equal((await (await fetch(BASE + "/api/trial", { headers: { cookie: trialJar.v } })).json()).left, 29);
ok("trial: paid model refused, free model answers, 30 → 29 prompts left");

// 2. sign in (SIWE) + nonce replay
const acct = privateKeyToAccount(generatePrivateKey());
const { body: n } = await j("/api/auth/nonce");
const message = createSiweMessage({ domain: host, address: acct.address, uri: BASE, version: "1", chainId: n.chainId, nonce: n.nonce });
const signature = await acct.signMessage({ message });
const v = await j("/api/auth/verify", post({ message, signature }));
assert.equal(v.status, 200, JSON.stringify(v.body));
assert.equal((await j("/api/auth/verify", post({ message, signature }))).status, 401);
const wrongDomain = createSiweMessage({ domain: "evil.example", address: acct.address, uri: BASE, version: "1", chainId: n.chainId, nonce: (await j("/api/auth/nonce")).body.nonce });
assert.equal((await j("/api/auth/verify", post({ message: wrongDomain, signature: await acct.signMessage({ message: wrongDomain }) }))).status, 400);
let me = (await j("/api/me")).body;
assert.equal(me.balance, 0);
ok(`SIWE sign-in ${me.address.slice(0, 10)}…, replay and wrong domain refused, deposit ${me.depositAddress.slice(0, 10)}…`);

// 3. no balance → 402
assert.equal((await j("/v1/chat/completions", post(chat("mistral-large-4")))).status, 402);
ok("empty balance → 402 insufficient_balance");

// 4. mock deposit + code
assert.equal((await j("/api/deposits/mock", post({ token: "USDG", amount: 2 }))).status, 200);
assert.equal((await j("/api/deposits/mock", post({ token: "TOKEN", amount: 1000 }))).status, 200);
assert.equal((await j("/api/redeem", post({ code: "welcome5" }))).status, 200);
assert.equal((await j("/api/redeem", post({ code: "WELCOME5" }))).status, 409);
me = (await j("/api/me")).body;
assert.equal(me.balance, 7);
const deps = (await j("/api/deposits")).body.deposits;
assert.deepEqual(deps.map((d) => d.status).sort(), ["credited", "review"]);
ok("USDG deposit credited, unpriced token deposit held for review, code once only → $7");

// 5. key with a cap and a model list
const k = await j("/api/keys", post({ name: "smoke", cap: 1, models: ["nemotron-3.5-lightning", "z-image", "seedance-2-fast", "nope"] }));
assert.equal(k.status, 201);
assert.ok(k.body.key.length > 20);
const bearer = { authorization: `Bearer ${k.body.key}` };
assert.equal((await j("/v1/chat/completions", post(chat("mistral-large-4"), bearer), false)).status, 403);
assert.deepEqual((await j("/api/keys")).body.keys[0].models, ["nemotron-3.5-lightning", "z-image", "seedance-2-fast"]);
ok("key made (shown once), unknown model dropped from allow-list, other model → 403");

// 6. streamed chat via the key
const s = await call("/v1/chat/completions", post(chat("nemotron-3.5-lightning", { stream: true }), bearer), false);
assert.equal(s.status, 200);
const text = await s.text();
const receipt = JSON.parse(text.match(/: receipt (.*)/)[1]);
assert.ok(receipt.charged > 0 && receipt.charged <= receipt.held, JSON.stringify(receipt));
assert.ok(!text.includes("nvidia/") && !text.includes("system_fingerprint") && !text.includes("nvext"), "host fields leaked");
ok(`stream: charged $${receipt.charged} of $${receipt.held} held, host fields stripped`);

// 7. non-stream chat
const ns = await call("/v1/chat/completions", post(chat("nemotron-3.5-lightning"), bearer), false);
assert.equal(ns.status, 200);
const nsBody = await ns.json();
const charged = [...ns.headers.keys()].find((h) => h.endsWith("-charged"));
assert.ok(charged && Number(ns.headers.get(charged)) > 0);
assert.equal(nsBody.model, "nemotron-3.5-lightning");
ok(`non-stream: ${charged} = ${ns.headers.get(charged)}`);

if (!mediaUp) {
  // media paused: refused before any hold, nothing charged
  const before = (await j("/api/me")).body.balance;
  const r = await j("/v1/jobs", post({ model: "z-image", prompt: "a lighthouse at dusk" }, bearer), false);
  assert.equal(r.status, 503, JSON.stringify(r.body));
  assert.equal((await j("/api/me")).body.balance, before);
  ok("media paused: job refused up front (503), balance untouched");
} else {
// 8. media job: hold → run → download once
  const job = (await j("/v1/jobs", post({ model: "z-image", prompt: "a lighthouse at dusk" }, bearer), false)).body;
  assert.equal(job.status, "running");
  let st;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 500));
    st = (await j(`/v1/jobs/${job.id}`, { headers: bearer }, false)).body;
    if (st.status !== "running") break;
  }
  assert.equal(st.status, "succeeded", JSON.stringify(st));
  const file = await call(st.content_url, { headers: bearer }, false);
  assert.equal(file.status, 200);
  assert.equal((await call(st.content_url, { headers: bearer }, false)).status, 404);
  assert.equal((await j(`/v1/jobs/${job.id}`, {}, false)).status, 404, "another caller must not see the job");
  ok(`image job ${file.headers.get("content-type")}, charged $${st.charged}, second download refused, hidden from others`);
  
  // 9. key cap: a 10 s video ($1.60) would cross the $1 cap
  const vid = await j("/v1/jobs", post({ model: "seedance-2-fast", prompt: "waves", seconds: 10 }, bearer), false);
  assert.equal(vid.status, 403, JSON.stringify(vid.body));
  ok("key spend cap blocks a job that would cross $1");
}

// 10. usage, activity, ledger
me = (await j("/api/me")).body;
const act = (await j("/api/activity")).body.calls;
const spent = act.filter((c) => c.status === "settled").reduce((a, c) => a + c.cost, 0);
assert.ok(Math.abs(7 - spent - me.balance) < 1e-6, `balance ${me.balance} != 7 - ${spent}`);
assert.ok(act.every((c) => c.status !== "held"), "no hold left open");
const usage = (await j("/api/usage")).body;
assert.ok(usage.byModel.length >= (mediaUp ? 2 : 1));
ok(`ledger balances: $7 − $${spent.toFixed(6)} spent = $${me.balance}; ${act.length} rows, no open holds`);

// 11. revoke
assert.equal((await j(`/api/keys/${(await j("/api/keys")).body.keys[0].id}`, { method: "DELETE" })).status, 200);
assert.equal((await j("/v1/chat/completions", post(chat("nemotron-3.5-lightning"), bearer), false)).status, 401);
ok("revoked key → 401");

// 12. admin without a session
assert.equal((await j("/api/admin/contract", {}, false)).status, 401);
assert.equal((await j("/api/contract", {}, false)).body.contract, null);
ok("admin routes closed without a session, no contract before launch");

console.log("\nsmoke: all passed");
