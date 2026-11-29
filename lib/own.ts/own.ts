// Bring your own model: a local server (Ollama, LM Studio) or your own key on any OpenAI-compatible API.
// Calls go straight from the browser to that address; Psykhe's servers never see them and nothing is billed.

export type OwnPreset = { id: string; label: string; base: string; local: boolean; keyHint?: string };

export const PRESETS: OwnPreset[] = [
  { id: "ollama", label: "Ollama (this computer)", base: "http://localhost:11434/v1", local: true },
  { id: "lmstudio", label: "LM Studio (this computer)", base: "http://localhost:1234/v1", local: true },
  { id: "openai", label: "OpenAI", base: "https://api.openai.com/v1", local: false, keyHint: "sk-…" },
  { id: "openrouter", label: "OpenRouter", base: "https://openrouter.ai/api/v1", local: false, keyHint: "sk-or-…" },
  { id: "groq", label: "Groq", base: "https://api.groq.com/openai/v1", local: false, keyHint: "gsk_…" },
  { id: "custom", label: "Other (OpenAI-compatible)", base: "", local: false },
];

export type Own = { preset: string; base: string; key: string; model: string };
const STORE = "psykhe-own";

export function loadOwn(): Own | null {
  try { const j = JSON.parse(localStorage.getItem(STORE) || "null"); return j && typeof j.base === "string" ? j : null; } catch { return null; }
}
export function saveOwn(o: Own | null) {
  try { if (o) localStorage.setItem(STORE, JSON.stringify(o)); else localStorage.removeItem(STORE); } catch {}
}

export const trimBase = (b: string) => b.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
export const hostOf = (b: string) => { try { return new URL(b).host; } catch { return b; } };
export const isLocal = (b: string) => { try { return /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(new URL(b).host); } catch { return false; } };

const headers = (key: string) => ({ "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) });

/** Why a call to your own server failed, in words that say what to do about it. */
export function ownError(base: string, e: unknown, status?: number): string {
  if (status === 401 || status === 403) return isLocal(base)
    ? "Your local server refused this site. Allow it once (see the steps below), then try again."
    : "The key was refused. Check it and try again.";
  if (status === 404) return "That address has no OpenAI-compatible API. Check the base URL (it usually ends in /v1).";
  if (status === 429) return "Your provider says slow down (rate limit). Try again in a moment.";
  if (status) return `Your server answered ${status}.`;
  if ((e as Error)?.name === "AbortError") return "Stopped.";
  return isLocal(base)
    ? "Could not reach your local server. Is it running, and does it allow this site? If your browser asked to let this site reach apps on this device, choose Allow. Steps below."
    : "Could not reach that address from this browser. Check the URL; some providers only accept calls from servers.";
}

/** The model ids your server offers. */
export async function listOwnModels(base: string, key: string, signal?: AbortSignal): Promise<string[]> {
  const r = await fetch(`${trimBase(base)}/models`, { headers: headers(key), signal }).catch((e) => { throw new Error(ownError(base, e)); });
  if (!r.ok) throw new Error(ownError(base, null, r.status));
  const j = await r.json().catch(() => ({}));
  const ids = ((j.data ?? j.models ?? []) as { id?: string; name?: string }[]).map((m) => m.id ?? m.name ?? "").filter(Boolean);
  return [...new Set(ids)].sort();
}

export type OwnUsage = { tokens_in: number; tokens_out: number } | null;

/** Streams a chat from your own server. Text arrives through onText; returns token counts when the server sends them. */
export async function streamOwn(
  o: Own, messages: { role: string; content: string }[],
  on: { onText: (t: string) => void; onThinking?: () => void; signal?: AbortSignal },
): Promise<OwnUsage> {
  const base = trimBase(o.base);
  const r = await fetch(`${base}/chat/completions`, {
    method: "POST", headers: headers(o.key), signal: on.signal,
    body: JSON.stringify({ model: o.model, messages, stream: true, stream_options: { include_usage: true } }),
  }).catch((e) => { throw new Error(ownError(base, e)); });
  if (!r.ok || !r.body) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j?.error?.message ? `${ownError(base, null, r.status)} ${j.error.message}` : ownError(base, null, r.status));
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "", usage: OwnUsage = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      try {
        const j = JSON.parse(data);
        if (j.usage) usage = { tokens_in: j.usage.prompt_tokens ?? 0, tokens_out: j.usage.completion_tokens ?? 0 };
        for (const c of j.choices ?? []) {
          if (c.delta?.content) on.onText(c.delta.content);
          else if (c.delta?.reasoning_content || c.delta?.reasoning) on.onThinking?.();
        }
      } catch { /* partial line */ }
    }
  }
  return usage;
}
