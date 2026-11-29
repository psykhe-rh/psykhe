// Claude through the official SDK (reads ANTHROPIC_API_KEY). Callers speak OpenAI format, so the
// allow-listed body is turned into a Messages request and the answer back into OpenAI chunks.
import Anthropic from "@anthropic-ai/sdk";

type OAIMsg = { role: string; content: unknown };
export const CLAUDE_MAX_IN = 95_000; // stays under the 100K long-context price step

const textOf = (c: unknown): string =>
  typeof c === "string"
    ? c
    : Array.isArray(c)
      ? c.filter((p: { type?: string }) => p.type === "text").map((p: { text?: string }) => p.text ?? "").join("\n")
      : "";

/** The Messages body sent for a call: model, system, messages, max_tokens, low effort. Sampling is dropped. */
export function claudeParams(upstream: string, body: { messages?: OAIMsg[]; max_tokens?: number }) {
  const msgs = body.messages ?? [];
  const system = msgs.filter((m) => m.role === "system").map((m) => textOf(m.content)).filter(Boolean).join("\n\n");
  const messages: Anthropic.MessageParam[] = msgs
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role as "user" | "assistant", content: textOf(m.content) || " " }));
  if (messages[0]?.role !== "user") messages.unshift({ role: "user", content: " " });
  return {
    model: upstream.replace(/^anthropic:/, ""),
    max_tokens: body.max_tokens ?? 2048,
    output_config: { effort: "low" as const },
    ...(system ? { system } : {}),
    messages,
  };
}

const FINISH: Record<string, string> = { end_turn: "stop", stop_sequence: "stop", max_tokens: "length", refusal: "content_filter" };
const sse = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
type U = { input_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };
const inputOf = (u: U) => u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);

/** Returns an OpenAI-shaped Response (SSE when stream), so lib/chat.ts treats Claude like any host. */
export async function claudeChat(upstream: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
  const params = claudeParams(upstream, body as { messages?: OAIMsg[]; max_tokens?: number });
  const chars = (params.system?.length ?? 0) + params.messages.reduce((n, m) => n + String(m.content).length, 0);
  if (chars / 4 > CLAUDE_MAX_IN) return new Response(`This model takes up to ${CLAUDE_MAX_IN.toLocaleString("en-US")} input tokens here.`, { status: 400 });
  const client = new Anthropic();
  const id = "chatcmpl-" + crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  const created = Math.floor(Date.now() / 1000);
  const base = { id, object: "chat.completion.chunk", created, model: params.model };

  try {
    if (body.stream !== true) {
      const r = await client.messages.create(params, { signal });
      const text = r.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      const inTok = inputOf(r.usage);
      return Response.json({
        id, object: "chat.completion", created, model: params.model,
        choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: FINISH[r.stop_reason ?? ""] ?? "stop" }],
        usage: { prompt_tokens: inTok, completion_tokens: r.usage.output_tokens, total_tokens: inTok + r.usage.output_tokens },
      });
    }
    const events = await client.messages.create({ ...params, stream: true }, { signal });
    const enc = new TextEncoder();
    const out = new ReadableStream<Uint8Array>({
      async start(ctrl) {
        let inTok = 0, outTok = 0, finish = "stop";
        ctrl.enqueue(enc.encode(sse({ ...base, choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }] })));
        try {
          for await (const e of events) {
            if (e.type === "message_start") inTok = inputOf(e.message.usage);
            else if (e.type === "content_block_delta" && e.delta.type === "text_delta")
              ctrl.enqueue(enc.encode(sse({ ...base, choices: [{ index: 0, delta: { content: e.delta.text }, finish_reason: null }] })));
            else if (e.type === "message_delta") {
              outTok = e.usage.output_tokens; // thinking tokens included: billed as output
              finish = FINISH[e.delta.stop_reason ?? ""] ?? "stop";
            }
          }
          ctrl.enqueue(enc.encode(sse({ ...base, choices: [{ index: 0, delta: {}, finish_reason: finish }] })));
          ctrl.enqueue(enc.encode(sse({ ...base, choices: [], usage: { prompt_tokens: inTok, completion_tokens: outTok, total_tokens: inTok + outTok } })));
          ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
          ctrl.close();
        } catch (e) {
          ctrl.error(e); // chat.ts settles on what already arrived
        }
      },
    });
    return new Response(out, { headers: { "Content-Type": "text/event-stream" } });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return new Response("Claude is rate limited right now", { status: 429 });
    if (e instanceof Anthropic.APIError) return new Response(e.message.slice(0, 200), { status: e.status && e.status >= 400 ? e.status : 502 });
    throw e; // network: chat.ts reports "did not answer"
  }
}
