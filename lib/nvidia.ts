// NVIDIA NIM: every chat model without a prefix. One pooled key; no client IP, user agent or wallet goes out.
import { BRAND } from "./brand";

const BASE = "https://integrate.api.nvidia.com/v1";
const GENAI = "https://ai.api.nvidia.com/v1/genai";
const headers = () => ({
  Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`,
  "Content-Type": "application/json",
  Accept: "application/json",
  "User-Agent": BRAND.slug,
});

/** The exact outgoing request. Shared by real calls and the public /v1/outgoing preview. */
export const chatRequest = (body: Record<string, unknown>) => ({ url: `${BASE}/chat/completions`, method: "POST", headers: headers(), body });

export function upstreamChat(body: Record<string, unknown>, signal?: AbortSignal) {
  const r = chatRequest(body);
  return fetch(r.url, { method: r.method, headers: r.headers, body: JSON.stringify(r.body), signal });
}

export async function upstreamImage(model: string, prompt: string): Promise<Buffer> {
  // a hung host must fail the job and release the hold, not sit "running" forever
  const r = await fetch(`${GENAI}/${model}`, { method: "POST", headers: headers(), body: JSON.stringify({ prompt }), signal: AbortSignal.timeout(60_000) })
    .catch((e) => {
      throw new Error((e as Error).name === "TimeoutError"
        ? "The image host did not answer within 60 s. Nothing was charged; try again later."
        : "The image host could not be reached. Nothing was charged.");
    });
  if (!r.ok) throw new Error(`The image host returned an error (${r.status}). Nothing was charged; try again later.`);
  const j = (await r.json()) as { artifacts?: { base64: string; finishReason?: string }[] };
  const a = j.artifacts?.[0];
  if (!a?.base64) throw new Error("The image host returned nothing. Nothing was charged.");
  if (a.finishReason === "CONTENT_FILTERED") throw new Error("The image host's own safety filter blocked this prompt. Nothing was charged; try rewording it.");
  return Buffer.from(a.base64, "base64");
}

export async function upstreamOk() {
  try {
    return (await fetch(`${BASE}/models`, { headers: headers(), signal: AbortSignal.timeout(5000) })).ok;
  } catch {
    return false;
  }
}

/**
 * A model is listed by the host but may never answer. Every 10 min each NVIDIA chat model gets one
 * one-token question (25 s budget); a model that has not answered since the last probe is paused in the
 * status, so nobody waits 30 s for a timeout. Free on the pooled key; no user data goes out.
 */
const gp = globalThis as unknown as { __probe?: Map<string, { ok: boolean; ms: number; at: number }> };
export const probes = () => (gp.__probe ??= new Map());

export async function probeChatModels(models: { id: string; upstream: string; kind: string }[]) {
  const list = models.filter((m) => m.kind === "chat" && !m.upstream.includes(":"));
  await Promise.all(list.map(async (m) => {
    const t = Date.now();
    let ok = false;
    try {
      const r = await upstreamChat({ model: m.upstream, max_tokens: 1, stream: false, messages: [{ role: "user", content: "Hi" }] }, AbortSignal.timeout(25_000));
      ok = r.ok;
      await r.body?.cancel().catch(() => {});
    } catch { ok = false; }
    probes().set(m.id, { ok, ms: Date.now() - t, at: Date.now() });
  }));
}
