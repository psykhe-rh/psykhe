import { CALL_RETENTION_DAYS, db } from "@/lib/db";
import { probes, upstreamOk } from "@/lib/nvidia";
import { watcherHealth } from "@/lib/chain";
import { MODELS, type Model } from "@/lib/models";
import { kieAffords, kieCredits, kieReady } from "@/lib/kie";
import { MOCK_UPSTREAM } from "@/lib/mock";
export const dynamic = "force-dynamic";

// host reachability is checked at most every 20 s
const g = globalThis as unknown as { __hostCheck?: { at: number; ok: boolean; ms: number } };

const unitsOne = (m: Model) => (m.kind === "video" ? 6 : 1);
/** Each model judged by its own host: NVIDIA by reachability, kie.ai by whether its balance covers one job. */
function hostUp(m: Model, nvidia: boolean) {
  if (MOCK_UPSTREAM) return true;
  if (m.upstream.startsWith("kie:")) return kieAffords(m.upstream, unitsOne(m));
  if (m.upstream.startsWith("anthropic:")) return !!process.env.ANTHROPIC_API_KEY;
  if (m.upstream.startsWith("gemini:")) return !!process.env.GEMINI_API_KEY;
  return nvidia;
}

/** Image, video and music availability; the media balance itself is never published. */
function media() {
  if (MOCK_UPSTREAM) return { name: "Media", ok: true, note: "mock host" };
  if (!kieReady()) return { name: "Media", ok: false, note: "image, video and music paused" };
  if (kieCredits() == null) return { name: "Media", ok: false, note: "media host balance unknown" };
  const kinds = (["image", "video", "music"] as const).map((k) => {
    const m = MODELS.find((x) => x.kind === k && x.upstream.startsWith("kie:"));
    return { k, ok: !!m && kieAffords(m.upstream, unitsOne(m)) };
  });
  return { name: "Media", ok: kinds.every((x) => x.ok), note: kinds.map((x) => `${x.k} ${x.ok ? "ok" : "paused"}`).join(" · ") };
}

export async function GET() {
  const t = Date.now();
  if (!g.__hostCheck || t - g.__hostCheck.at > 20_000) {
    const ok = MOCK_UPSTREAM || (await upstreamOk());
    g.__hostCheck = { at: t, ok, ms: Date.now() - t };
  }
  const { ok: host, ms } = g.__hostCheck;
  let dbOk = true;
  try { db.prepare("select 1").get(); } catch { dbOk = false; }
  const stats = db.prepare("select model, count(*) n, sum(status = 'failed') failed from calls where created > ? group by model").all(t - 86400_000) as { model: string; n: number; failed: number }[];
  const rows = db.prepare("select count(*) n, min(created) oldest from calls where status != 'held'").get() as { n: number; oldest: number | null };
  return Response.json({
    checked: t,
    services: [
      { name: "API", ok: host && dbOk, note: MOCK_UPSTREAM ? "mock host" : `${ms} ms to the model host` },
      { name: "Chat", ok: dbOk, note: "" },
      { name: "Console", ok: dbOk, note: "" },
      { name: "Chain", ...watcherHealth() },
      media(),
    ],
    build: process.env.NEXT_PUBLIC_BUILD_SHA || null,
    // oldest_days should never pass deleted_after_days
    billing_rows: { count: rows.n, oldest_days: rows.oldest == null ? null : Math.floor(((t - rows.oldest) / 86400_000) * 10) / 10, deleted_after_days: CALL_RETENTION_DAYS },
    models: MODELS.map((m) => {
      const s = stats.find((x) => x.model === m.id);
      const pr = probes().get(m.id);
      const answers = (!s || s.failed < s.n) && (MOCK_UPSTREAM || !pr || pr.ok);
      const up = hostUp(m, host);
      const note = up && answers ? ""
        : !up && m.upstream.startsWith("kie:") ? (kieReady() ? "paused: our media host is out of credit" : "paused for now")
        : !up && m.upstream.startsWith("anthropic:") ? "paused for now"
        : !up ? "the model host is not answering" : pr && !pr.ok ? "paused: the model host is not answering it right now"
        : `slow lately: all ${s!.n} calls in the last 24 h failed`;
      return { id: m.id, name: m.name, kind: m.kind, demo: !!m.demo, calls24h: s?.n ?? 0, failed24h: s?.failed ?? 0, ok: m.demo ? true : up && answers, note };
    }),
  });
}
