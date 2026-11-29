// Signs in with a throwaway wallet, adds mock credit, and asks every chat model one short question.
// Usage: node scripts/model-check.mjs [baseUrl]   (needs an empty RPC_URL so the mock deposit route is open)
import { createSiweMessage } from "viem/siwe";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
const BASE = process.argv[2] || "http://localhost:3660";
let jar = "";
const call = async (p, init = {}) => {
  const r = await fetch(BASE + p, { ...init, headers: { "Content-Type": "application/json", cookie: jar, ...init.headers } });
  for (const c of r.headers.getSetCookie?.() || []) jar = [jar, c.split(";")[0]].filter(Boolean).join("; ");
  return r;
};
const acct = privateKeyToAccount(generatePrivateKey());
const n = await (await call("/api/auth/nonce")).json();
const message = createSiweMessage({ domain: new URL(BASE).host, address: acct.address, uri: BASE, version: "1", chainId: n.chainId, nonce: n.nonce });
await call("/api/auth/verify", { method: "POST", body: JSON.stringify({ message, signature: await acct.signMessage({ message }) }) });
await call("/api/deposits/mock", { method: "POST", body: JSON.stringify({ token: "USDG", amount: 1 }) });
const models = (await (await call("/v1/models")).json()).data.filter((m) => m.kind === "chat");
await Promise.all(models.map(async (m) => {
  const t = Date.now(); let first = 0, text = "", status = 0, err = "";
  try {
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 90_000);
    const r = await call("/v1/chat/completions", { method: "POST", signal: ctrl.signal, body: JSON.stringify({ model: m.id, stream: true, max_tokens: 2048, messages: [{ role: "user", content: "Reply with the single word OK." }] }) });
    status = r.status;
    if (!r.ok) err = (await r.text()).slice(0, 140);
    else {
      const rd = r.body.getReader(); const dec = new TextDecoder(); let thinking = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; const s = dec.decode(value);
        if (!first && /"content":"[^"]/.test(s)) first = Date.now() - t;
        if (/reasoning_content/.test(s)) thinking++;
        for (const mm of s.matchAll(/"content":"((?:[^"\\]|\\.)*)"/g)) text += mm[1]; }
      if (thinking) err = `reasoned ${thinking} chunks`;
      clearTimeout(to);
    }
  } catch (e) { err = e.name === "AbortError" ? "no finish in 90 s" : e.message; }
  console.log(`${m.id.padEnd(24)} ${String(status).padEnd(4)} first text ${first ? (first / 1000).toFixed(1) + "s" : "—"} total ${((Date.now() - t) / 1000).toFixed(1)}s  "${text.slice(0, 30)}"  ${err}`);
}));
