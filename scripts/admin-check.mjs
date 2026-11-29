// ADMIN_PW=... node scripts/admin-check.mjs [baseUrl]: login, set + clear the contract, wrong-password lockout.
import assert from "node:assert/strict";
const BASE = process.argv[2] || "http://localhost:3660";
const PW = process.env.ADMIN_PW;
if (!PW) { console.error("set ADMIN_PW"); process.exit(1); }
let cookie = "";
const call = async (path, init = {}) => {
  const r = await fetch(BASE + path, { ...init, headers: { "Content-Type": "application/json", cookie, "x-forwarded-for": "10.0.0.7", ...init.headers } });
  for (const c of r.headers.getSetCookie?.() || []) cookie = c.split(";")[0];
  return { status: r.status, body: await r.json() };
};
assert.equal((await call("/api/admin/login", { method: "POST", body: JSON.stringify({ password: PW }) })).status, 200);
const CA = "0x000000000000000000000000000000000000dead";
const set = await call("/api/admin/contract", { method: "PUT", body: JSON.stringify({ contract: CA }) });
assert.equal(set.body.contract, "0x000000000000000000000000000000000000dEaD");
assert.equal((await (await fetch(BASE + "/api/contract")).json()).contract, set.body.contract);
assert.equal((await call("/api/admin/contract", { method: "PUT", body: JSON.stringify({ contract: "0x123" }) })).status, 400);
await call("/api/admin/contract", { method: "PUT", body: JSON.stringify({ contract: "" }) });
assert.equal((await (await fetch(BASE + "/api/contract")).json()).contract, null);
await call("/api/admin/logout", { method: "POST" });
cookie = "";
for (let i = 0; i < 5; i++) assert.equal((await call("/api/admin/login", { method: "POST", body: JSON.stringify({ password: "wrong" }), headers: { "x-forwarded-for": "10.0.0.8" } })).status, 401);
assert.equal((await call("/api/admin/login", { method: "POST", body: JSON.stringify({ password: PW }), headers: { "x-forwarded-for": "10.0.0.8" } })).status, 429);
console.log("admin: login, checksummed set, bad address refused, clear, lockout after 5 wrong tries — all passed");
