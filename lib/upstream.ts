// What a model host receives for a chat call. Type-only imports so tests load it directly.
import type { Model } from "./models";

export type Msg = { role: string; content: unknown };
export const MAX_OUT = 8192;
export const DEFAULT_OUT = 2048;

export const maxOutOf = (body: Record<string, unknown>) =>
  Math.min(Number(body.max_tokens ?? body.max_completion_tokens ?? DEFAULT_OUT) || DEFAULT_OUT, MAX_OUT);

// sampling and tool fields that may pass through; everything else the caller sends is dropped
export const PASS = ["temperature", "top_p", "stop", "tools", "tool_choice", "response_format", "seed", "presence_penalty", "frequency_penalty"];

export function buildUpstreamBody(m: Model, body: Record<string, unknown>, messages: Msg[], maxOut: number) {
  const stream = body.stream === true;
  return {
    model: m.upstream,
    messages,
    max_tokens: maxOut,
    stream,
    ...(stream ? { stream_options: { include_usage: true } } : {}),
    ...pick(body, PASS),
  };
}

export const pick = (o: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
