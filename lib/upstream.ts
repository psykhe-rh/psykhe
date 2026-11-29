// What a model host receives for a chat call. Type-only imports so tests load it directly.
import type { Model } from "./models";

export type Msg = { role: string; content: unknown };
export const MAX_OUT = 8192;
export const DEFAULT_OUT = 2048;

export const maxOutOf = (body: Record<string, unknown>) =>
  Math.min(Number(body.max_tokens ?? body.max_completion_tokens ?? DEFAULT_OUT) || DEFAULT_OUT, MAX_OUT);

// sampling and tool fields that may pass through; everything else the caller sends is dropped
export const PASS = ["temperature", "top_p", "stop", "tools", "tool_choice", "response_format", "seed", "presence_penalty", "frequency_penalty"];

// a reply budget this small has no room for a model to think first: it would end before any answer
export const THINK_MIN_OUT = 256;

/** Reasoning models think before answering. Off when the caller asks (reasoning_effort none/minimal,
 *  reasoning: false) or sets a max_tokens too small to hold both the thinking and an answer. */
export function thinkingOff(body: Record<string, unknown>, maxOut: number) {
  const effort = String(body.reasoning_effort ?? "");
  if (effort === "none" || effort === "minimal" || body.reasoning === false) return true;
  if (effort || body.reasoning === true) return false;
  const asked = body.max_tokens != null || body.max_completion_tokens != null;
  return asked && maxOut <= THINK_MIN_OUT;
}

export function buildUpstreamBody(m: Model, body: Record<string, unknown>, messages: Msg[], maxOut: number) {
  const stream = body.stream === true;
  return {
    model: m.upstream,
    messages,
    max_tokens: maxOut,
    stream,
    ...(stream ? { stream_options: { include_usage: true } } : {}),
    ...pick(body, PASS),
    ...(thinkingOff(body, maxOut) ? { chat_template_kwargs: { enable_thinking: false } } : {}),
  };
}

export const pick = (o: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
