"use client";
// Browser helpers for the engine's routes. Same origin, cookies included.
import { createSiweMessage } from "viem/siwe";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

export const CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID || 4663);
const RPC = process.env.NEXT_PUBLIC_RPC_URL || "";
/** No public RPC configured = the engine runs the mock chain, so a test wallet may sign in. */
export const MOCK_CHAIN = !RPC;

export type ApiModel = {
  id: string; owned_by: string; kind: "chat" | "image" | "video" | "music"; context_window: number | null; vision: boolean; free: boolean; host_note?: string;
  pricing: { input_per_1m: number; output_per_1m: number } | { per: string; usd: number };
};
export type Status = {
  services: { name: string; ok: boolean; note: string }[];
  billing_rows: { count: number; oldest_days: number | null; deleted_after_days: number };
  models: { id: string; name: string; kind: string; ok: boolean; note: string; calls24h: number }[];
};
export type Me = {
  address: string; balance: number; depositAddress: string; mockChain: boolean;
  last30: { calls: number; spent: number };
};
export type Key = { id: number; name: string; prefix: string; cap: number | null; spent: number; revoked: boolean; created: number; lastUsed: number | null };
export type Receipt = { model: string; tokens_in: number; tokens_out: number; held: number; charged: number; removed: string[] };

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, j?.error?.message || `Request failed (${r.status})`);
  return j as T;
}
export const post = <T,>(path: string, body: unknown) => api<T>(path, { method: "POST", body: JSON.stringify(body) });

type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
const eth = () => (typeof window === "undefined" ? undefined : (window as unknown as { ethereum?: Eth }).ethereum);
export const hasWallet = () => !!eth();

function testAccount() {
  const K = "engine_test_wallet";
  let k: `0x${string}` | null = null;
  try { k = localStorage.getItem(K) as `0x${string}` | null; } catch {}
  if (!k) { k = generatePrivateKey(); try { localStorage.setItem(K, k); } catch {} }
  return privateKeyToAccount(k);
}

/** Connect → sign one message → the engine sets a 24 h session cookie. */
export async function signIn(useTestWallet = false) {
  const e = eth();
  let address: `0x${string}`;
  let sign: (m: string) => Promise<string>;
  if (e && !useTestWallet) {
    address = ((await e.request({ method: "eth_requestAccounts" })) as `0x${string}`[])[0];
    sign = (m) => e.request({ method: "personal_sign", params: [m, address] }) as Promise<string>;
  } else {
    if (!MOCK_CHAIN) throw new Error("Install a browser wallet such as MetaMask or Rabby to sign in.");
    const a = testAccount();
    address = a.address;
    sign = (m) => a.signMessage({ message: m });
  }
  const { nonce } = await api<{ nonce: string }>("/api/auth/nonce");
  const message = createSiweMessage({
    domain: location.host, address, uri: location.origin, version: "1", chainId: CHAIN_ID, nonce,
    statement: "Sign in. This costs nothing and sends no transaction.",
    expirationTime: new Date(Date.now() + 10 * 60_000),
  });
  return post<{ address: string }>("/api/auth/verify", { message, signature: await sign(message) });
}

/** Streams a chat completion. onText gets visible text, onThinking fires while the model reasons. */
export async function streamChat(
  body: { model: string; messages: { role: string; content: string }[] },
  on: { onText: (t: string) => void; onThinking?: () => void; signal?: AbortSignal },
): Promise<Receipt | null> {
  const r = await fetch("/v1/chat/completions", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: on.signal,
    body: JSON.stringify({ ...body, stream: true, max_tokens: 2048 }),
  });
  if (!r.ok || !r.body) {
    const j = await r.json().catch(() => ({}));
    throw new ApiError(r.status, j?.error?.message || `The call failed (${r.status})`);
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let receipt: Receipt | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line.startsWith(": receipt ")) receipt = JSON.parse(line.slice(10));
      if (line.startsWith(": error ")) throw new ApiError(504, JSON.parse(line.slice(8)).message);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      try {
        const j = JSON.parse(data);
        for (const c of j.choices ?? []) {
          if (c.delta?.content) on.onText(c.delta.content);
          else if (c.delta?.reasoning_content) on.onThinking?.();
        }
      } catch { /* partial line */ }
    }
  }
  return receipt;
}

/** $0.05, $0.006, $0.0003, $14.80: enough digits to show the price, no trailing noise. */
export function usd(v: number) {
  if (v === 0) return "$0.00";
  if (v >= 1) return "$" + v.toFixed(2);
  const d = v >= 0.01 ? 3 : 6;
  const t = v.toFixed(d).replace(/0+$/, "");
  return "$" + (t.split(".")[1].length < 2 ? v.toFixed(2) : t);
}
/** How the last health check rates a model: open, slow lately (still selectable), or paused (not selectable). */
export function modelState(id: string, status: Status | null | undefined): "open" | "slow" | "paused" {
  const m = status?.models.find((x) => x.id === id);
  if (!m || m.ok) return "open";
  return /^slow/.test(m.note) ? "slow" : "paused";
}
export const short = (a: string) => a.slice(0, 6) + "…" + a.slice(-4);
export function priceLine(m: ApiModel) {
  if ("input_per_1m" in m.pricing) return { value: `${usd(m.pricing.input_per_1m)} / ${usd(m.pricing.output_per_1m)}`, unit: "per 1M tokens, in / out" };
  return { value: usd(m.pricing.usd), unit: `per ${m.pricing.per}` };
}
