import { authenticate, err } from "@/lib/auth";
import { createJob, unitsFor } from "@/lib/jobs";
import { NO_TRIAL_COOKIE, refundTrial, trialHash, useTrial } from "@/lib/trial";
import { getModel } from "@/lib/models";
import { kieAffords, kieReady } from "@/lib/kie";
import { MOCK_UPSTREAM } from "@/lib/mock";

/** Body {model, prompt, seconds?} → 202 {id, status: "running", held}. Poll /v1/jobs/{id}. */
export async function POST(req: Request) {
  const auth = await authenticate(req);
  if (auth === "invalid") return err(401, "Invalid, revoked or expired API key", "authentication_error");
  const body = (await req.json().catch(() => ({}))) as { model?: string; prompt?: string; seconds?: number };
  const m = getModel(String(body.model));
  // before the trial and the hold: a job our media host can't pay for is refused with nothing spent
  if (!MOCK_UPSTREAM && m && m.upstream.startsWith("kie:") && !kieAffords(m.upstream, unitsFor(m.kind, Number(body.seconds) || 6)))
    return err(503, `${m.kind[0].toUpperCase() + m.kind.slice(1)} is paused for now${kieReady() ? ": our media host is out of credit" : ""}. Nothing was charged; try again later.`, "service_unavailable");
  let trial: string | null = null;
  if (!auth) {
    if (!m?.free) return err(401, "Send an API key, or connect a wallet", "authentication_error");
    const t = await useTrial(true);
    trial = await trialHash();
    if (t === "no_cookie") return err(401, NO_TRIAL_COOKIE, "authentication_error");
    if (t === "daily_cap") return err(402, "Today's free images are used up for everyone. They come back at 00:00 UTC, or connect a wallet to keep going.", "trial_exhausted");
    if (t !== "ok") return err(402, "Free media prompts are used up. Connect a wallet to keep going.", "trial_exhausted");
  }
  // a free image that fails (now or while it runs) is given back
  const giveBack = () => refundTrial(trial, true);
  const res = createJob(auth, body, auth?.key ? "api" : auth ? "app" : "trial", giveBack);
  if (res.status >= 400) giveBack();
  return res;
}
