import { getModel, chatCost, type Model } from "./models";
import { hold, settle, type Hold } from "./billing";
import { err, keyBlocks, type Auth } from "./auth";
import { HDR } from "./brand";
import { probes, upstreamChat } from "./nvidia";
import { claudeChat } from "./anthropic";
import { MOCK_UPSTREAM, mockChat } from "./mock";
import { buildUpstreamBody, maxOutOf, type Msg } from "./upstream";

/** ~4 chars a token, an image part counts 1k tokens. Sizes the hold only; usage decides the charge. */
export function estimateTokens(messages: Msg[]) {
  let chars = 0;
  for (const m of messages) {
    if (typeof m.content === "string") chars += m.content.length;
    else if (Array.isArray(m.content))
      for (const p of m.content as { type: string; text?: string }[]) chars += p.type === "text" ? (p.text || "").length : 4000;
  }
  return Math.ceil(chars / 4) + 8 * messages.length;
}

export type ChatCaller = { auth: Auth | null; source: "api" | "app" | "trial"; onFail?: () => void };
type Usage = { prompt_tokens: number; completion_tokens: number };

function callHost(m: Model, body: Record<string, unknown>, signal: AbortSignal) {
  if (MOCK_UPSTREAM) return Promise.resolve(mockChat(body));
  return m.upstream.startsWith("anthropic:") ? claudeChat(m.upstream, body, signal) : upstreamChat(body, signal);
}

const FIRST_BYTE_MS = Number(process.env.FIRST_BYTE_MS || 30_000); // no reply headers by then: give up
const IDLE_MS = Number(process.env.STREAM_IDLE_MS || 60_000); // no chunk for this long: close the stream

/** OpenAI-compatible completion: hold the worst case → call the host → settle on real usage. */
export async function handleChat(req: Request, caller: ChatCaller, body: Record<string, unknown>): Promise<Response> {
  const m = getModel(String(body.model || ""));
  if (!m || m.kind !== "chat") return err(404, `Unknown chat model ${body.model}`, "model_not_found");
  if (!caller.auth && !m.free) return err(401, "Connect a wallet to use this model");
  const probe = probes().get(m.id);
  if (!MOCK_UPSTREAM && probe && !probe.ok)
    return err(503, `${m.name} is paused: its host is not answering right now. Nothing was charged; pick another model.`, "service_unavailable");
  if (!MOCK_UPSTREAM && m.upstream.startsWith("anthropic:") && !process.env.ANTHROPIC_API_KEY)
    return err(503, `${m.name} is paused for now. Nothing was charged; pick another model.`, "service_unavailable");
  const messages = body.messages as Msg[] | undefined;
  if (!Array.isArray(messages) || !messages.length) return err(400, "messages is required");

  const maxOut = maxOutOf(body);
  const estIn = estimateTokens(messages);
  const worst = chatCost(m, estIn * 1.2, maxOut)!;
  const block = keyBlocks(caller.auth?.key, m, worst);
  if (block) return err(403, block, "permission_error");
  const h = hold({ accountId: caller.auth?.account.id ?? null, keyId: caller.auth?.key?.id, model: m.id, kind: "chat", amount: worst, source: caller.source });
  if (!h) return err(402, "Balance too low for this call's hold. Top up and try again.", "insufficient_balance");

  const stream = body.stream === true;
  // a host that never answers must not keep a caller waiting: give up on silence, charge nothing
  const ac = new AbortController();
  req.signal.addEventListener("abort", () => ac.abort(), { once: true });
  let silent = false;
  const wait = setTimeout(() => { silent = true; ac.abort(); }, FIRST_BYTE_MS);
  let up: Response;
  try {
    up = await callHost(m, buildUpstreamBody(m, body, messages, maxOut), ac.signal);
  } catch {
    clearTimeout(wait);
    settle(h, { cost: 0, listCost: null, failed: true });
    return silent
      ? err(504, `${m.name} took too long to answer. Nothing was charged; try again or pick another model.`, "upstream_timeout")
      : err(502, "The model host did not answer. Nothing was charged.", "upstream_error");
  }
  clearTimeout(wait);
  if (!up.ok || !up.body) {
    settle(h, { cost: 0, listCost: null, failed: true });
    const text = await up.text().catch(() => "");
    return err(up.status === 429 ? 429 : 502, `The model host refused the call (${up.status}) ${text.slice(0, 200)}`, "upstream_error");
  }

  if (!stream) {
    const j = (await up.json()) as { usage?: Usage; [k: string]: unknown };
    const r = receipt(m, h, j.usage?.prompt_tokens ?? estIn, j.usage?.completion_tokens ?? 0);
    return Response.json(clean(j, m), { headers: receiptHeaders(r) });
  }

  // Stream: re-emit each chunk under our model id without host fields, track usage, settle once.
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  let buf = "";
  let usage: Usage | undefined;
  let outChars = 0;
  let done = false;
  const finish = (failed = false) => {
    if (done) return null;
    done = true;
    if (failed && outChars === 0) {
      settle(h, { cost: 0, listCost: null, failed: true });
      caller.onFail?.();
      return null;
    }
    return receipt(m, h, usage?.prompt_tokens ?? estIn, usage?.completion_tokens ?? Math.ceil(outChars / 4));
  };

  const out = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const reader = up.body!.getReader();
      // a stream that goes quiet for too long is closed; the caller pays only for what arrived
      let idle: ReturnType<typeof setTimeout> | undefined;
      const kick = () => { clearTimeout(idle); idle = setTimeout(() => { ac.abort(); reader.cancel().catch(() => {}); }, IDLE_MS); };
      kick();
      try {
        for (;;) {
          const { done: end, value } = await reader.read();
          kick();
          if (end) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).trim();
            buf = buf.slice(i + 1);
            if (!line.startsWith("data:")) continue;
            const data = line.slice(5).trim();
            if (data === "[DONE]") continue;
            let j: { usage?: Usage; choices?: { delta?: { content?: string; reasoning_content?: string } }[] };
            try { j = JSON.parse(data); } catch { continue; }
            if (j.usage) usage = j.usage;
            for (const c of j.choices ?? []) outChars += (c.delta?.content?.length ?? 0) + (c.delta?.reasoning_content?.length ?? 0);
            ctrl.enqueue(enc.encode(`data: ${JSON.stringify(clean(j as Record<string, unknown>, m))}\n\n`));
          }
        }
        const r = finish();
        // an SSE comment: OpenAI SDKs skip it, our own clients read the receipt from it
        if (r) ctrl.enqueue(enc.encode(`: receipt ${JSON.stringify(r)}\n\n`));
        ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
        clearTimeout(idle);
        ctrl.close();
      } catch {
        clearTimeout(idle);
        finish(true);
        try { ctrl.enqueue(enc.encode(`: error ${JSON.stringify({ message: outChars ? "The model stopped answering. You pay only for what arrived." : `${m.name} took too long to answer. Nothing was charged.` })}\n\n`)); ctrl.close(); } catch {}
      }
    },
    cancel() {
      finish(true); // the client left: charge only what already arrived
    },
  });
  return new Response(out, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store", [HDR.held]: String(h.held / 1e6) } });
}

function receipt(m: Model, h: Hold, tokIn: number, tokOut: number) {
  const cost = chatCost(m, tokIn, tokOut)!;
  const listCost = chatCost(m, tokIn, tokOut, true);
  const charged = settle(h, { cost, listCost, tokIn, tokOut });
  return {
    model: m.id, tokens_in: tokIn, tokens_out: tokOut, held: h.held / 1e6, charged: charged / 1e6,
    list: listCost == null ? null : listCost / 1e6, removed: ["wallet", "ip", "user_agent"], kept: "billing row only",
  };
}
const receiptHeaders = (r: ReturnType<typeof receipt>) => ({ [HDR.charged]: String(r.charged), [HDR.list]: String(r.list ?? ""), [HDR.held]: String(r.held) });

/** Drop host fingerprints and show our model id, never the provider's. */
export function clean(j: Record<string, unknown>, m: Model) {
  const { system_fingerprint: _a, nvext: _b, ...rest } = j;
  void _a; void _b;
  return { ...rest, model: m.id };
}
