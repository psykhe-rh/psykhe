// kie.ai: image, video and music. Create a task, poll, download once. Sent with our own key only.
const BASE = "https://api.kie.ai/api/v1";
const POLL_MS = Number(process.env.KIE_POLL_MS || 3000);
const DEADLINE_MS = 12 * 60_000; // some video tasks run past 10 minutes

export type MediaKind = "image" | "video" | "music";

/** The task body per model. Prompt plus fixed settings, nothing about the caller. */
export function kieTask(upstream: string, prompt: string, seconds: number) {
  const model = upstream.replace(/^kie:/, "");
  switch (model) {
    case "z-image":
      return { model, input: { prompt: prompt.slice(0, 1000), aspect_ratio: "1:1", nsfw_checker: true } };
    case "nano-banana-2-lite":
      return { model, input: { prompt, aspect_ratio: "1:1" } };
    case "bytedance/seedance-2-fast":
      return { model, input: { prompt, resolution: "720p", aspect_ratio: "16:9", duration: seconds, generate_audio: true, nsfw_checker: true } };
    case "ai-music-api/generate":
      return { model, input: { custom_mode: false, instrumental: false, model: "V6_MINI", prompt: prompt.slice(0, 3000), style: prompt.slice(0, 200) } };
    default:
      throw new Error(`No kie.ai task is set up for ${model}`);
  }
}

async function call(path: string, init?: RequestInit) {
  const key = process.env.KIE_API_KEY;
  if (!key) throw new Error("The media host is not configured. Nothing was charged.");
  const r = await fetch(BASE + path, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(30_000),
  }).catch(() => { throw new Error("The media host could not be reached. Nothing was charged; try again later."); });
  const j = (await r.json().catch(() => ({}))) as { code?: number; msg?: string; data?: unknown };
  // kie.ai answers HTTP 200 on errors too; the real status is `code`
  if (j.code === 402) throw new Error("The media host is out of credit on our side. Nothing was charged; try again later.");
  if (j.code !== 200) throw new Error(`The media host refused the job (${j.code ?? r.status}). Nothing was charged.`);
  return j.data;
}

/** First result: resultUrls for image/video, first track with audio_url for Suno. */
export function resultUrl(resultJson: string | undefined) {
  const r = JSON.parse(resultJson || "{}") as { resultUrls?: string[]; data?: { audio_url?: string }[] };
  return r.resultUrls?.[0] ?? r.data?.find((t) => t.audio_url)?.audio_url ?? null;
}

const FALLBACK_MIME: Record<MediaKind, string> = { image: "image/png", video: "video/mp4", music: "audio/mpeg" };

export async function kieGenerate(upstream: string, kind: MediaKind, prompt: string, seconds: number): Promise<{ file: Buffer; mime: string }> {
  const created = (await call("/jobs/createTask", { method: "POST", body: JSON.stringify(kieTask(upstream, prompt, seconds)) })) as { taskId?: string };
  if (!created?.taskId) throw new Error("The media host did not start the job. Nothing was charged.");
  const end = Date.now() + DEADLINE_MS;
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    const d = (await call(`/jobs/recordInfo?taskId=${encodeURIComponent(created.taskId)}`)) as { state?: string; resultJson?: string; failMsg?: string };
    if (d?.state === "fail") throw new Error(`The media host could not make this${d.failMsg ? `: ${d.failMsg}` : ""}. Nothing was charged.`);
    if (d?.state !== "success") continue;
    const url = resultUrl(d.resultJson);
    if (!url) throw new Error("The media host finished without a file. Nothing was charged.");
    const f = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!f.ok) throw new Error(`The finished file could not be downloaded (${f.status}). Nothing was charged.`);
    const mime = f.headers.get("content-type")?.split(";")[0] || FALLBACK_MIME[kind];
    void refreshKieCredits();
    return { file: Buffer.from(await f.arrayBuffer()), mime: mime === "application/octet-stream" ? FALLBACK_MIME[kind] : mime };
  }
  throw new Error("The media host took more than 12 minutes. Nothing was charged.");
}

// ---- balance guard: a job the kie.ai balance can't cover is refused before anything is held ----
const CREDITS: Record<string, (units: number) => number> = {
  "z-image": () => 0.8,
  "nano-banana-2-lite": () => 4,
  "bytedance/seedance-2-fast": (s) => 24.8 * s, // 720p
  "ai-music-api/generate": () => 12,
};
export const kieCost = (upstream: string, units: number) => CREDITS[upstream.replace(/^kie:/, "")]?.(units) ?? Infinity;

const g = globalThis as unknown as { __kieCredits?: { at: number; credits: number | null } };
export async function refreshKieCredits() {
  try {
    const d = await call("/chat/credit");
    g.__kieCredits = { at: Date.now(), credits: typeof d === "number" ? d : null };
  } catch {
    g.__kieCredits = { at: Date.now(), credits: null };
  }
}
export const kieCredits = () => g.__kieCredits?.credits ?? null;
/** Unknown balance counts as enough: the job then fails "out of credit" with nothing charged. */
export const kieReady = () => !!process.env.KIE_API_KEY;
export const kieAffords = (upstream: string, units: number) => {
  if (!kieReady()) return false; // no media host connected: refuse before anything is held
  const c = kieCredits();
  return c == null || c >= kieCost(upstream, units);
};
