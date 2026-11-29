import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db, tx } from "./db";
import { sha } from "./auth";
import { COOKIE } from "./brand";
import { takeDailyMedia, dailyMediaLeft } from "./trial-cap";

export const TRIAL_PROMPTS = Number(process.env.TRIAL_PROMPTS || 30);
export const TRIAL_MEDIA = Number(process.env.TRIAL_MEDIA || 10);

async function trialId(create: boolean) {
  const jar = await cookies();
  let id = jar.get(COOKIE.trial)?.value;
  if (!id && create) {
    id = randomBytes(16).toString("hex");
    jar.set(COOKIE.trial, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 365 * 86400 });
  }
  return id ? sha(id) : null;
}

/** Also hands out the trial cookie, so a browser must ask for its state before it can spend. */
export async function trialState() {
  const h = await trialId(true);
  const r = db.prepare("select used, media from trial where client_hash = ?").get(h) as { used: number; media: number } | undefined;
  return {
    left: TRIAL_PROMPTS - (r?.used ?? 0),
    mediaLeft: Math.max(0, Math.min(TRIAL_MEDIA - (r?.media ?? 0), dailyMediaLeft(db))),
    total: TRIAL_PROMPTS,
  };
}

/** The hashed trial id of this browser, read inside the request so a later refund can find it. */
export async function trialHash() { return trialId(false); }

/** Said when a caller with no key and no trial cookie asks for a free prompt. */
export const NO_TRIAL_COOKIE = "No free-trial cookie yet: GET /api/trial once to get one (the site and the psykhe CLI do this for you), or send an API key.";

/** A free prompt whose call failed before any output is handed back. */
export function refundTrial(hash: string | null, media: boolean) {
  if (!hash) return;
  db.prepare(media
    ? "update trial set used = max(used - 1, 0), media = max(media - 1, 0) where client_hash = ?"
    : "update trial set used = max(used - 1, 0) where client_hash = ?").run(hash);
}

class DailyCap extends Error {}

export async function useTrial(media: boolean): Promise<"ok" | "used_up" | "daily_cap" | "no_cookie"> {
  const h = await trialId(false);
  if (!h) return "no_cookie";
  try {
    return tx(() => {
      db.prepare("insert or ignore into trial (client_hash) values (?)").run(h);
      const r = media
        ? db.prepare("update trial set used = used + 1, media = media + 1 where client_hash = ? and used < ? and media < ?").run(h, TRIAL_PROMPTS, TRIAL_MEDIA)
        : db.prepare("update trial set used = used + 1 where client_hash = ? and used < ?").run(h, TRIAL_PROMPTS);
      if (r.changes !== 1) return "used_up" as const;
      if (media && !takeDailyMedia(db)) throw new DailyCap(); // rolls back this browser's count too
      return "ok" as const;
    });
  } catch (e) {
    if (e instanceof DailyCap) return "daily_cap";
    throw e;
  }
}
