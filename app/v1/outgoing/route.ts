import { err } from "@/lib/auth";
import { buildUpstreamBody, maxOutOf } from "@/lib/upstream";
import { chatRequest, fallbackRequest, geminiHost, probes } from "@/lib/nvidia";
import { getModel } from "@/lib/models";
import { claudeParams } from "@/lib/anthropic";
import { BRAND } from "@/lib/brand";

/**
 * Public check of the identity stripping: send what you'd send to /v1/chat/completions and get back
 * the exact request that would leave for the model host, built by the same code. Nothing is sent, charged or stored.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return err(400, "Body must be JSON");
  const m = getModel(String(body.model || ""));
  if (!m || m.kind !== "chat") return err(404, `Unknown chat model ${body.model}`, "model_not_found");
  if (!Array.isArray(body.messages) || !body.messages.length) return err(400, "messages is required");

  const built = buildUpstreamBody(m, body, body.messages, maxOutOf(body));
  const claude = m.upstream.startsWith("anthropic:");
  const pooled = `<${BRAND.name}'s pooled key, the same for every user>`;
  const out = claude
    ? { url: "https://api.anthropic.com/v1/messages", headers: { "x-api-key": pooled, "Content-Type": "application/json", "anthropic-version": "(set by the official SDK)" } as Record<string, string>, body: claudeParams(m.upstream, built as never) }
    : m.upstream.startsWith("gemini:") ? fallbackRequest(geminiHost(m.upstream), built)
    : m.fallback && probes().get(m.id)?.via === "fallback" ? fallbackRequest(m.fallback, built) : chatRequest(built);
  const h = req.headers;
  return Response.json(
    {
      received: {
        ip: h.get("x-forwarded-for")?.split(",")[0].trim() || null,
        user_agent: h.get("user-agent"),
        authorization: h.get("authorization") ? "present (your key)" : null,
        cookies: (h.get("cookie") || "").split(";").map((c) => c.split("=")[0].trim()).filter(Boolean),
        body_fields: Object.keys(body),
      },
      sent_to_model_host: {
        url: out.url,
        headers: "Authorization" in out.headers ? { ...out.headers, Authorization: `Bearer ${pooled}` } : out.headers,
        body: out.body,
      },
      note: claude
        ? "Built by the same functions as a real call (buildUpstreamBody, claudeParams). The official Anthropic SDK adds its own headers about our server, nothing about you. Nothing was sent upstream, charged or stored."
        : "Built by the same functions as a real call (buildUpstreamBody, chatRequest). Nothing was sent upstream, charged or stored.",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
