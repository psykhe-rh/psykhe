#!/usr/bin/env node
// Psykhe in your terminal: every model on one key, paid per call; your wallet, IP and device never reach the model.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

const VERSION = "0.2.0";
const BASE = (process.env.PSYKHE_URL || "https://psykherh.xyz").replace(/\/$/, "");
const DIR = path.join(os.homedir(), ".psykhe");
const CONF = path.join(DIR, "config.json");

// ---- args ----
const args = process.argv.slice(2);
const flags = {};
const pos = [];
// on/off switches never take the next word as their value
const BOOL = new Set(["psykhe", "json", "think", "clear", "help", "version"]);
const SHORT = { m: "model", o: "out", s: "seconds", h: "help", v: "version", k: "key" };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a.startsWith("-") && a.length > 1 && !/^-\d/.test(a)) {
    const k = a.startsWith("--") ? a.slice(2) : SHORT[a.slice(1)] || a.slice(1);
    const n = args[i + 1];
    if (BOOL.has(k) || n === undefined || (n.startsWith("-") && n.length > 1)) flags[k] = true;
    else (flags[k] = n), i++;
  } else pos.push(a);
}
const cmd = flags.version ? "version" : flags.help ? "help" : pos[0] || "help";

// ---- terminal styling (off when piped or NO_COLOR) ----
const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const st = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const dim = st(2), gold = st("38;5;179"), bold = st(1), red = st(31), green = st(32);
const usd = (x) => (x == null ? "–" : x === 0 ? "$0" : x < 0.01 ? `$${x.toFixed(6).replace(/0+$/, "")}` : `$${x.toFixed(2)}`);

// ---- config: API key + the free-prompt cookie, readable by you only ----
function load() { try { return JSON.parse(fs.readFileSync(CONF, "utf8")); } catch { return {}; } }
function save(c) { fs.mkdirSync(DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(CONF, JSON.stringify(c, null, 2), { mode: 0o600 }); }
const conf = load();
const KEY = process.env.PSYKHE_API_KEY || conf.key || "";

// ---- your own AI: a local server (Ollama, LM Studio) or your own key on any OpenAI-compatible API ----
const PRESETS = {
  ollama: { base: "http://localhost:11434/v1", local: true },
  lmstudio: { base: "http://localhost:1234/v1", local: true },
  openai: { base: "https://api.openai.com/v1", env: "OPENAI_API_KEY" },
  openrouter: { base: "https://openrouter.ai/api/v1", env: "OPENROUTER_API_KEY" },
  groq: { base: "https://api.groq.com/openai/v1", env: "GROQ_API_KEY" },
};
// --psykhe runs one command on Psykhe even when your own AI is set
const OWN = flags.psykhe ? null : conf.own || null;
const hostOf = (b) => { try { return new URL(b).host; } catch { return b; } };
const ownKey = (o) => o.key || (PRESETS[o.name]?.env && process.env[PRESETS[o.name].env]) || "";
async function ownCall(o, p, init = {}) {
  const k = ownKey(o);
  try {
    return await fetch(o.base + p, { ...init, headers: { "Content-Type": "application/json", ...(k ? { Authorization: `Bearer ${k}` } : {}) } });
  } catch (e) {
    if (init.signal?.aborted) throw e;
    const local = PRESETS[o.name]?.local;
    throw new Error(local ? `Could not reach ${o.name} at ${hostOf(o.base)}. Is it running?${o.name === "ollama" ? " Start it with: ollama serve" : ""}` : `Could not reach ${hostOf(o.base)}.`);
  }
}
async function ownModels(o) {
  const r = await ownCall(o, "/models");
  if (r.status === 401 || r.status === 403) throw new Error(`${hostOf(o.base)} refused the key. Set it again: psykhe use ${o.name} --key <key>`);
  if (!r.ok) throw new Error(`${hostOf(o.base)} answered ${r.status} for /models. Is it an OpenAI-compatible address (usually ending in /v1)?`);
  const j = await r.json().catch(() => ({}));
  return [...new Set((j.data || j.models || []).map((m) => m.id || m.name).filter(Boolean))].sort();
}

async function call(p, init = {}) {
  // a free prompt is counted against a trial cookie; a fresh machine asks for one first
  if (!KEY && init.method === "POST" && p.startsWith("/v1/") && p !== "/v1/outgoing" && !/(^|; )psykhe_trial=/.test(conf.cookie || "")) await call("/api/trial");
  const headers = { "Content-Type": "application/json", "User-Agent": `psykhe-cli/${VERSION}`, ...init.headers };
  if (KEY) headers.Authorization = `Bearer ${KEY}`;
  else if (conf.cookie) headers.cookie = conf.cookie;
  const r = await fetch(BASE + p, { ...init, headers });
  // without a key, the server counts free prompts by a cookie: keep it between runs
  const set = r.headers.getSetCookie?.() || [];
  if (!KEY && set.length) {
    const jar = new Map((conf.cookie || "").split("; ").filter(Boolean).map((c) => c.split("=")));
    for (const c of set) { const [kv] = c.split(";"); const i = kv.indexOf("="); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    conf.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    save(conf);
  }
  return r;
}
async function json(p, init) {
  const r = await call(p, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `HTTP ${r.status}`);
  return j;
}
const out = (j, fmt) => (flags.json ? console.log(JSON.stringify(j, null, 2)) : fmt(j));

const HELP = `${gold("Psykhe")} ${dim(`v${VERSION}`)}  anonymized AI, paid per call  ${dim(BASE)}

  psykhe chat "question"            one answer, streamed; a receipt follows
  psykhe chat                       a conversation (empty line or Ctrl+C to leave)
  psykhe image "prompt"             saves the picture  ${dim("(-o file)")}
  psykhe music "prompt"             saves the song     ${dim("(-o file)")}
  psykhe video "prompt"             saves the clip     ${dim("(-o file, -s seconds)")}
  psykhe models [chat|image|video|music]   prices and what is open right now
  psykhe status                     the engine, live
  psykhe free                       free prompts left on this machine
  psykhe privacy                    the exact request the model host would get
  psykhe key <psykhe_...>           save your API key  ${dim("(key --clear to remove)")}

  ${gold("Your own AI")}  ${dim("chat runs on it; image, music and video stay on Psykhe")}
  psykhe use ollama                 a model on this computer  ${dim("(also: lmstudio)")}
  psykhe use openai --key sk-...    your own key  ${dim("(also: openrouter, groq)")}
  psykhe use <url> [--key ...]      any OpenAI-compatible API
  psykhe use                        what is in use · ${dim("psykhe use psykhe to go back")}
  --psykhe                          run one command on Psykhe instead

  -m, --model <id>   pick a model     --json   raw JSON     --think   show the model's reasoning

  No key needed to start: free prompts run on the models marked free.
  For every model, connect a wallet at ${BASE}, top up in USDG and make a key in the console.
  Env: PSYKHE_API_KEY, PSYKHE_URL. OpenAI SDKs work too: base_url ${BASE}/v1`;

// ---- commands ----
async function use() {
  const t = pos[1];
  if (!t) {
    if (!conf.own) return console.log(`  Using ${gold("Psykhe")} ${dim(BASE)}\n  ${dim("Your own: psykhe use ollama · psykhe use openai --key sk-...")}`);
    const o = conf.own;
    return console.log(`  Using ${gold("your own AI")}: ${o.model || "?"} on ${hostOf(o.base)}${ownKey(o) ? dim(" · key set") : ""}\n  ${dim("psykhe use psykhe to go back · --psykhe for one command")}`);
  }
  if (t === "psykhe") { delete conf.own; save(conf); return console.log(`  Back on ${gold("Psykhe")}.`); }
  const pre = PRESETS[t];
  const base = (pre ? pre.base : t).replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
  if (!/^https?:\/\//.test(base)) throw new Error(`Unknown source "${t}". Try: ollama, lmstudio, openai, openrouter, groq, or a URL like http://localhost:8080/v1`);
  const o = { name: pre ? t : "custom", base, key: typeof flags.key === "string" ? flags.key : "" };
  if (!pre?.local && !ownKey(o) && pre) throw new Error(`${t} needs your key: psykhe use ${t} --key <key>${pre.env ? ` (or set ${pre.env})` : ""}`);
  const ids = await ownModels(o);
  if (!ids.length) throw new Error(pre?.local ? `Connected, but no models are installed.${t === "ollama" ? " Pull one: ollama pull qwen2.5:3b" : ""}` : "Connected, but the server lists no models.");
  o.model = typeof flags.model === "string" ? flags.model : ids[0];
  if (!ids.includes(o.model)) throw new Error(`${o.model} is not on ${hostOf(base)}. It has: ${ids.slice(0, 12).join(", ")}`);
  conf.own = o; save(conf);
  console.log(`  ${green("✓")} Chat now runs on ${gold(o.model)} at ${hostOf(base)}${o.key ? dim(" · key saved, readable by you only") : ""}`);
  console.log(dim(`  ${ids.length} model${ids.length > 1 ? "s" : ""} there · pick another with: psykhe use ${t} -m <id> · nothing is billed by Psykhe`));
}

async function status() {
  const s = await json("/api/status");
  out(s, () => {
    for (const x of s.services) console.log(`  ${x.ok ? green("●") : red("●")} ${x.name.padEnd(9)} ${dim(x.note || "")}`);
    const open = s.models.filter((m) => m.ok).length;
    console.log(dim(`\n  ${open} of ${s.models.length} models open · build ${s.build || "–"}`));
  });
}

async function models() {
  const kind = pos[1];
  if (OWN && (!kind || kind === "chat")) {
    const ids = await ownModels(OWN);
    return out(ids, () => {
      console.log(gold(`  Your own · ${hostOf(OWN.base)}`));
      for (const id of ids) console.log(`  ${id === OWN.model ? green("●") : dim("○")} ${id}`);
      console.log(dim(`\n  psykhe use ${OWN.name === "custom" ? OWN.base : OWN.name} -m <id> · psykhe models --psykhe for Psykhe's catalog`));
    });
  }
  const [list, s] = await Promise.all([json("/v1/models"), json("/api/status").catch(() => null)]);
  const rows = list.data.filter((m) => !kind || m.kind === kind);
  out(rows, () => {
    for (const k of ["chat", "image", "video", "music"]) {
      const g = rows.filter((m) => m.kind === k);
      if (!g.length) continue;
      console.log(gold(`\n  ${k.toUpperCase()}`));
      for (const m of g) {
        const live = s?.models.find((x) => x.id === m.id);
        const state = !live || live.ok ? green("open  ") : red("paused");
        const price = m.pricing.input_per_1m != null ? `${usd(m.pricing.input_per_1m)} in · ${usd(m.pricing.output_per_1m)} out / 1M` : `${usd(m.pricing.usd)} / ${m.pricing.per}`;
        console.log(`  ${state} ${m.id.padEnd(24)} ${price.padEnd(30)} ${m.free ? gold("free to try") : ""}`);
      }
    }
    console.log(dim(`\n  psykhe chat -m <id> "question"`));
  });
}

async function free() {
  const t = await json("/api/trial");
  out(t, () => console.log(`  ${t.left} of ${t.total} free chat prompts · ${t.mediaLeft} free images left ${dim("(on this machine)")}`));
}

async function privacy() {
  const model = flags.model || "nemotron-3.5-lightning";
  const j = await json("/v1/outgoing", { method: "POST", body: JSON.stringify({ model, messages: [{ role: "user", content: pos.slice(1).join(" ") || "hello" }] }) });
  out(j, () => {
    console.log(gold("  We received from you"));
    console.log(`  ${dim(JSON.stringify(j.received))}`);
    console.log(gold("\n  The model host would receive"));
    console.log(`  ${dim(JSON.stringify(j.sent_to_model_host, null, 2).split("\n").join("\n  "))}`);
    if (j.note) console.log(`\n  ${dim(j.note)}`);
  });
}

function key() {
  if (flags.clear) { delete conf.key; save(conf); return console.log("  Key removed."); }
  const k = pos[1];
  if (!k || !/^psykhe_[a-f0-9]{20,}$/.test(k)) throw new Error("Usage: psykhe key psykhe_... (make one in the console at " + BASE + ")");
  conf.key = k; save(conf);
  console.log(`  Saved to ${CONF} ${dim("(readable by you only)")}`);
}

/** Streams one reply; returns the text, prints the receipt. */
async function ask(messages, model) {
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  process.once("SIGINT", stop);
  const r = await call("/v1/chat/completions", { method: "POST", signal: ctrl.signal, body: JSON.stringify({ model, stream: true, messages }) });
  if (!r.ok) {
    process.removeListener("SIGINT", stop);
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !KEY) throw new Error(`${model} needs an API key. Free models: psykhe models · save a key: psykhe key psykhe_...`);
    throw new Error(j.error?.message || `HTTP ${r.status}`);
  }
  let text = "", receipt = null, fail = null, buf = "", thinking = false;
  const dec = new TextDecoder();
  try {
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (line.startsWith(": receipt ")) { receipt = JSON.parse(line.slice(10)); continue; }
        if (line.startsWith(": error ")) { fail = JSON.parse(line.slice(8)); continue; }
        if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
        const d = JSON.parse(line.slice(6)).choices?.[0]?.delta || {};
        if (d.reasoning_content && flags.think) { if (!thinking) { process.stdout.write(dim("thinking: ")); thinking = true; } process.stdout.write(dim(d.reasoning_content)); }
        if (d.content) { if (thinking) { process.stdout.write("\n\n"); thinking = false; } text += d.content; process.stdout.write(d.content); }
      }
    }
  } catch (e) { if (!ctrl.signal.aborted) throw e; }
  process.removeListener("SIGINT", stop);
  process.stdout.write("\n");
  if (fail) throw new Error(fail.message || "The model stopped.");
  if (ctrl.signal.aborted) console.log(dim("  stopped · you pay only for what arrived"));
  if (receipt) console.log(dim(`  ${receipt.model} · ${receipt.tokens_in} in / ${receipt.tokens_out} out · ${KEY ? `charged ${usd(receipt.charged)}` : "free prompt"} · removed: ${receipt.removed.join(", ")}`));
  return text;
}

/** Streams one reply from your own server; returns the text. */
async function askOwn(o, messages, model) {
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  process.once("SIGINT", stop);
  const r = await ownCall(o, "/chat/completions", { method: "POST", signal: ctrl.signal, body: JSON.stringify({ model, stream: true, messages, stream_options: { include_usage: true } }) });
  if (!r.ok) {
    process.removeListener("SIGINT", stop);
    const j = await r.json().catch(() => ({}));
    throw new Error(`${hostOf(o.base)}: ${j.error?.message || `HTTP ${r.status}`}`);
  }
  let text = "", buf = "", usage = null, thinking = false;
  const dec = new TextDecoder();
  try {
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith("data:") || line.endsWith("[DONE]")) continue;
        let j; try { j = JSON.parse(line.slice(5)); } catch { continue; }
        if (j.usage) usage = j.usage;
        const d = j.choices?.[0]?.delta || {};
        const th = d.reasoning_content || d.reasoning;
        if (th && flags.think) { if (!thinking) { process.stdout.write(dim("thinking: ")); thinking = true; } process.stdout.write(dim(th)); }
        if (d.content) { if (thinking) { process.stdout.write("\n\n"); thinking = false; } text += d.content; process.stdout.write(d.content); }
      }
    }
  } catch (e) { if (!ctrl.signal.aborted) throw e; }
  process.removeListener("SIGINT", stop);
  process.stdout.write("\n");
  if (ctrl.signal.aborted) console.log(dim("  stopped"));
  console.log(dim(`  ${model} · ${hostOf(o.base)}${usage ? ` · ${usage.prompt_tokens ?? "?"} in / ${usage.completion_tokens ?? "?"} out` : ""} · your own AI, not billed`));
  return text;
}

async function pickModel(kind) {
  if (flags.model) return flags.model;
  const [list, s] = await Promise.all([json("/v1/models"), json("/api/status").catch(() => null)]);
  const open = list.data.filter((m) => m.kind === kind && (!s || s.models.find((x) => x.id === m.id)?.ok !== false));
  const pick = (KEY ? open : open.filter((m) => m.free))[0] || open[0];
  if (!pick) throw new Error(`${kind[0].toUpperCase() + kind.slice(1)} is paused right now. Try chat, or later.`);
  return pick.id;
}

async function chat() {
  const model = OWN ? (typeof flags.model === "string" ? flags.model : OWN.model) : await pickModel("chat");
  const reply = OWN ? (m, md) => askOwn(OWN, m, md) : ask;
  const q = pos.slice(1).join(" ");
  if (q) return void (await reply([{ role: "user", content: q }], model));
  const history = [];
  const turn = async (line) => {
    history.push({ role: "user", content: line });
    try { history.push({ role: "assistant", content: await reply(history, model) }); }
    catch (e) { console.log(red(`  ${e.message}`)); history.pop(); }
  };
  // piped in: one question per line, answered in order
  if (!process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin });
    for await (const raw of rl) { const line = raw.trim(); if (line) { console.log(gold(`› ${line}`)); await turn(line); } }
    return;
  }
  console.log(`${gold(OWN ? "Your own AI" : "Psykhe")} ${dim(`· ${model}${OWN ? ` on ${hostOf(OWN.base)}` : ""} · empty line or Ctrl+C to leave`)}`);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let closed = false;
  rl.on("close", () => { closed = true; });
  rl.on("SIGINT", () => rl.close());
  while (!closed) {
    const line = await new Promise((res) => { rl.question(gold("› "), res); rl.once("close", () => res("")); });
    if (!line.trim()) break;
    await turn(line.trim());
  }
  rl.close();
}

const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "audio/mpeg": "mp3", "audio/wav": "wav", "video/mp4": "mp4" };
async function media(kind) {
  const prompt = pos.slice(1).join(" ");
  if (!prompt) throw new Error(`Usage: psykhe ${kind} "what to make"`);
  const model = await pickModel(kind);
  const body = { model, prompt, ...(kind === "video" && flags.seconds ? { seconds: Number(flags.seconds) } : {}) };
  let j = await json("/v1/jobs", { method: "POST", body: JSON.stringify(body) });
  const t = Date.now();
  const frames = ["◜", "◝", "◞", "◟"];
  let f = 0;
  while (!["succeeded", "failed"].includes(j.status)) {
    if (tty) process.stdout.write(`\r  ${gold(frames[f++ % 4])} making the ${kind} with ${model} ${dim(`${Math.round((Date.now() - t) / 1000)}s`)}   `);
    await new Promise((r) => setTimeout(r, 3000));
    j = await json(`/v1/jobs/${j.id}`);
  }
  if (tty) process.stdout.write("\r\x1b[K");
  if (j.status === "failed") throw new Error(j.error || `The ${kind} did not come out. Nothing was charged.`);
  const r = await call(j.content_url.replace(/^https?:\/\/[^/]+/, ""));
  if (!r.ok) throw new Error("Made, but the file could not be fetched. It is handed over once; ask again.");
  const mime = j.mime || r.headers.get("content-type") || "";
  const file = typeof flags.out === "string" ? flags.out : `psykhe-${kind}-${Date.now()}.${EXT[mime.split(";")[0]] || "bin"}`;
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  console.log(`  ${green("✓")} ${file}  ${dim(`${model} · ${Math.round((Date.now() - t) / 1000)}s · ${KEY ? `charged ${usd(j.charged)}` : "free prompt"}`)}`);
}

const RUN = {
  help: () => console.log(HELP),
  version: () => console.log(VERSION),
  status, models, free, privacy, key, chat, use,
  image: () => media("image"), music: () => media("music"), video: () => media("video"),
};

Promise.resolve()
  .then(RUN[cmd] || (() => { throw new Error(`Unknown command "${cmd}". Try: psykhe help`); }))
  .catch((e) => { console.error(red(`  ${e.message}`)); process.exit(1); });
