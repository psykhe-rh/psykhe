import { authenticate, err } from "@/lib/auth";
import { handleChat } from "@/lib/chat";
import { NO_TRIAL_COOKIE, refundTrial, trialHash, useTrial } from "@/lib/trial";
import { getModel } from "@/lib/models";

export async function POST(req: Request) {
  const auth = await authenticate(req);
  if (auth === "invalid") return err(401, "Invalid, revoked or expired API key", "authentication_error");
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return err(400, "Body must be JSON");
  let trial: string | null = null;
  // a connected wallet with no credit yet still gets the free prompts on free models (the app, not API keys)
  const m = getModel(String(body.model));
  const freeRide = !!auth && !auth.key && !!m?.free && auth.account.balance < 0.01;
  if (!auth || freeRide) {
    if (!m?.free) return err(401, "Send an API key, or connect a wallet", "authentication_error");
    const t = await useTrial(false);
    if (t === "no_cookie") return err(401, NO_TRIAL_COOKIE, "authentication_error");
    if (t !== "ok") return err(402, freeRide ? "Free prompts are used up. Top up in the console to keep going." : "Free prompts are used up. Connect a wallet to keep going.", "trial_exhausted");
    trial = await trialHash();
  }
  // a free prompt that produced nothing is given back
  let refunded = false;
  const giveBack = () => { if (trial && !refunded) { refunded = true; refundTrial(trial, false); } };
  const who = freeRide ? null : auth;
  const res = await handleChat(req, { auth: who, source: who?.key ? "api" : who ? "app" : "trial", onFail: giveBack }, body);
  if (res.status >= 400) giveBack();
  return res;
}
