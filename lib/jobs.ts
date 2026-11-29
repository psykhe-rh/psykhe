import { randomBytes } from "node:crypto";
import { writeFileSync, unlinkSync, readFileSync } from "node:fs";
import path from "node:path";
import { db, now, JOBS_DIR } from "./db";
import { hold, settle } from "./billing";
import { getModel, mediaCost } from "./models";
import { err, keyBlocks, type Auth } from "./auth";
import { upstreamImage } from "./nvidia";
import { kieGenerate, type MediaKind } from "./kie";
import { MOCK_UPSTREAM, mockMedia } from "./mock";

export type JobRow = { id: string; account_id: number | null; model: string; kind: string; status: string; file: string | null; mime: string | null; error: string | null; created: number; cost: number | null };

/** Video is billed per second, 4–10 s; everything else is one unit. */
export const unitsFor = (kind: string, seconds: number) => (kind === "video" ? Math.min(Math.max(Math.round(seconds), 4), 10) : 1);
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav" };

function generate(upstream: string, kind: MediaKind, prompt: string, units: number) {
  if (MOCK_UPSTREAM) return mockMedia(kind);
  if (upstream.startsWith("kie:")) return kieGenerate(upstream, kind, prompt, units);
  return upstreamImage(upstream, prompt).then((file) => ({ file, mime: "image/jpeg" }));
}

export function createJob(auth: Auth | null, body: { model?: string; prompt?: string; seconds?: number }, source: string, onFail?: () => void): Response {
  const m = getModel(String(body.model || ""));
  if (!m || m.kind === "chat") return err(404, `Unknown media model ${body.model}`, "model_not_found");
  if (!auth && !m.free) return err(401, "Connect a wallet to use this model");
  const prompt = String(body.prompt || "").trim();
  if (!prompt) return err(400, "prompt is required");
  const units = unitsFor(m.kind, Number(body.seconds) || 6);
  const cost = mediaCost(m, units)!;
  const block = keyBlocks(auth?.key, m, cost);
  if (block) return err(403, block, "permission_error");
  const h = hold({ accountId: auth?.account.id ?? null, keyId: auth?.key?.id, model: m.id, kind: m.kind, amount: cost, source });
  if (!h) return err(402, "Balance too low for this job's hold. Top up and try again.", "insufficient_balance");

  const id = "job_" + randomBytes(10).toString("hex");
  db.prepare("insert into jobs (id, account_id, call_id, model, kind, status, created) values (?, ?, ?, ?, ?, 'running', ?)")
    .run(id, auth?.account.id ?? null, h.callId, m.id, m.kind, now());

  // in-process: a restart kills it, and releaseOrphanHolds() fails it and refunds at the next boot
  void (async () => {
    try {
      const { file, mime } = await generate(m.upstream, m.kind as MediaKind, prompt, units);
      const name = `${id}.${EXT[mime] ?? "bin"}`;
      writeFileSync(path.join(JOBS_DIR, name), file);
      settle(h, { cost, listCost: mediaCost(m, units, true), units });
      db.prepare("update jobs set status = 'succeeded', file = ?, mime = ? where id = ?").run(name, mime, id);
    } catch (e) {
      settle(h, { cost: 0, listCost: null, failed: true });
      onFail?.();
      db.prepare("update jobs set status = 'failed', error = ? where id = ?").run(String((e as Error).message), id);
    }
  })();

  return Response.json({ id, object: "job", model: m.id, kind: m.kind, status: "running", held: cost / 1e6 }, { status: 202 });
}

/** Only the job's owner sees it; trial jobs (account null) are visible to trial callers. */
export function getJob(id: string, accountId: number | null) {
  const j = db.prepare("select j.*, c.cost from jobs j left join calls c on c.id = j.call_id where j.id = ?").get(id) as JobRow | undefined;
  return j && j.account_id === accountId ? j : null;
}

/** Media is handed over once, then deleted from the server. */
export function takeJobFile(j: { id: string; file: string | null }) {
  if (!j.file) return null;
  const p = path.join(JOBS_DIR, j.file);
  let buf: Buffer;
  try { buf = readFileSync(p); } catch { return null; }
  try { unlinkSync(p); } catch {}
  db.prepare("update jobs set file = null, status = 'delivered' where id = ?").run(j.id);
  return buf;
}
