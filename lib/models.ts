// Model catalog: pure data, safe on client and server.
// USD prices. chat: [in, out] per 1M tokens; image: per image; video: per second; music: per song.
// `list` is the maker's own price, left null until checked; every "below list" figure derives from it.

export type Kind = "chat" | "image" | "video" | "music";
export type Model = {
  id: string;
  name: string;
  maker: string;
  kind: Kind;
  upstream: string; // provider id, server only. "anthropic:" → Anthropic SDK, "kie:" → kie.ai, else NVIDIA
  price: number[];
  list: number[] | null;
  listSource?: string;
  unit?: "image" | "second" | "song";
  context?: number;
  vision?: boolean;
  demo?: boolean;
  /** A second host for the same model, used only while the main one is not answering. Server only. */
  fallback?: { base: string; model: string; keyEnv: string; noThink?: Record<string, unknown> };
  /** What a caller should know about where this model runs, shown next to it in the catalog. */
  hostNote?: string;
  free?: boolean; // usable on the no-wallet trial
};

export const MODELS: Model[] = [
  { id: "nemotron-3.5-lightning", name: "Nemotron 3.5 Lightning", maker: "NVIDIA", kind: "chat", upstream: "nvidia/nemotron-3.5-lightning-30b-a3b", price: [0.05, 0.2], list: null, context: 128000, free: true },
  { id: "minimax-m3.1-flash", name: "MiniMax M3.1 Flash", maker: "MiniMax", kind: "chat", upstream: "minimaxai/minimax-m3.1-flash", price: [0.15, 0.6], list: null, context: 200000, free: true },
  { id: "mistral-large-4", name: "Mistral Large 4", maker: "Mistral", kind: "chat", upstream: "mistralai/mistral-large-4-1t-a52b", price: [1, 3], list: null, context: 128000 },
  { id: "nemotron-3-ultra", name: "Nemotron 3 Ultra", maker: "NVIDIA", kind: "chat", upstream: "nvidia/nemotron-3-ultra-550b-a55b", price: [0.6, 1.8], list: null, context: 128000 },
  { id: "step-5-preview", name: "Step 5 Preview", maker: "StepFun", kind: "chat", upstream: "stepfun-ai/step-5-preview", price: [0.4, 1.6], list: null, context: 64000 },
  { id: "glm-5.3-flash", name: "GLM 5.3 Flash", maker: "Z.ai", kind: "chat", upstream: "z-ai/glm-5.3-flash", price: [0.1, 0.4], list: null, context: 128000 },
  { id: "kimi-k3.1-pro", name: "Kimi K3.1 Pro", maker: "Moonshot", kind: "chat", upstream: "moonshotai/kimi-k3.1-pro", price: [2.4, 12], list: null, context: 256000,
    fallback: { base: "https://api.moonshot.ai/v1", model: "kimi-k3.1-pro", keyEnv: "MOONSHOT_API_KEY", noThink: { thinking: { type: "disabled" } } } },
  { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite", maker: "Google", kind: "chat", upstream: "gemini:gemini-3.5-flash-lite", price: [0.36, 3], list: null, context: 1048576, free: true,
    hostNote: "Runs on Google's free tier: Google may use prompts to improve its models" },
  { id: "nemotron-3.5-super-vl", name: "Nemotron 3.5 Super VL", maker: "NVIDIA", kind: "chat", upstream: "nvidia/nemotron-3.5-super-vl-120b-a12b", price: [0.3, 1.2], list: null, context: 128000, vision: true },
  { id: "z-image", name: "Z-Image", maker: "Alibaba", kind: "image", upstream: "kie:z-image", price: [0.006], list: null, unit: "image", free: true },
  { id: "nano-banana-2-lite", name: "Nano Banana 2 Lite", maker: "Google", kind: "image", upstream: "kie:nano-banana-2-lite", price: [0.03], list: null, unit: "image" },
  { id: "seedance-2-fast", name: "Seedance 2.0 Fast", maker: "ByteDance", kind: "video", upstream: "kie:bytedance/seedance-2-fast", price: [0.16], list: null, unit: "second" },
  { id: "suno-v6-mini", name: "Suno V6 Mini", maker: "Suno", kind: "music", upstream: "kie:ai-music-api/generate", price: [0.09], list: null, unit: "song" },
  // FLUX.1 schnell on NVIDIA genai is wired (lib/nvidia.ts upstreamImage) but left out while its host fails:
  // { id: "flux.1-schnell", name: "FLUX.1 schnell", maker: "Black Forest Labs", kind: "image", upstream: "black-forest-labs/flux.1-schnell", price: [0.003], list: null, unit: "image" },
];

export const getModel = (id: string) => MODELS.find((m) => m.id === id);
export const DEFAULT_CHAT = "nemotron-3.5-lightning";
const ORDER: Kind[] = ["chat", "image", "video", "music"];
export const LIVE_KINDS = ORDER.filter((k) => MODELS.some((m) => m.kind === k));
export const HAS_LIST = MODELS.some((m) => m.list);

export const toMicro = (usd: number) => Math.round(usd * 1e6);
export const fromMicro = (micro: number) => micro / 1e6;

export function chatCost(m: Model, tokIn: number, tokOut: number, list = false) {
  const p = list ? m.list : m.price;
  return p ? toMicro((tokIn * p[0] + tokOut * p[1]) / 1e6) : null;
}
export function mediaCost(m: Model, units: number, list = false) {
  const p = list ? m.list : m.price;
  return p ? toMicro(units * p[0]) : null;
}
export const discount = (m: Model) => (m.list ? Math.round((1 - m.price[0] / m.list[0]) * 100) : null);
