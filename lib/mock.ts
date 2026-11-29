// MOCK_UPSTREAM=1: fake model hosts for local tests without provider keys. Never set it in production.
export const MOCK_UPSTREAM = process.env.MOCK_UPSTREAM === "1";

const WORDS = "Moths steer by the moon and mistake a lamp for it".split(" ");

export function mockChat(body: Record<string, unknown>): Response {
  const id = "chatcmpl-mock" + Date.now();
  const created = Math.floor(Date.now() / 1000);
  const model = String(body.model);
  const usage = { prompt_tokens: 12, completion_tokens: WORDS.length, total_tokens: 12 + WORDS.length };
  // fields a real host adds, so tests can see they are stripped
  const hostFields = { system_fingerprint: "fp_mock", nvext: { host: "mock" } };
  if (body.stream !== true) {
    return Response.json({ id, object: "chat.completion", created, model, ...hostFields, choices: [{ index: 0, message: { role: "assistant", content: WORDS.join(" ") + "." }, finish_reason: "stop" }], usage });
  }
  const enc = new TextEncoder();
  const chunk = (o: unknown) => enc.encode(`data: ${JSON.stringify(o)}\n\n`);
  return new Response(new ReadableStream({
    start(c) {
      for (const w of WORDS) c.enqueue(chunk({ id, object: "chat.completion.chunk", created, model, ...hostFields, choices: [{ index: 0, delta: { content: w + " " }, finish_reason: null }] }));
      c.enqueue(chunk({ id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }));
      c.enqueue(chunk({ id, object: "chat.completion.chunk", created, model, choices: [], usage }));
      c.enqueue(enc.encode("data: [DONE]\n\n"));
      c.close();
    },
  }), { headers: { "Content-Type": "text/event-stream" } });
}

// 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
export async function mockMedia(kind: string): Promise<{ file: Buffer; mime: string }> {
  await new Promise((r) => setTimeout(r, 300));
  if (kind === "image") return { file: PNG, mime: "image/png" };
  return { file: Buffer.from(`mock ${kind}`), mime: kind === "video" ? "video/mp4" : "audio/mpeg" };
}
