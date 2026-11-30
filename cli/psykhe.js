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

// ---- terminal styling: the site's gold and emerald; plain text when piped or NO_COLOR ----
const tty = (!!process.stdout.isTTY || /^(1|true|2|3)$/.test(process.env.FORCE_COLOR || "")) && !process.env.NO_COLOR;
const truecolor = /truecolor|24bit/i.test(process.env.COLORTERM || "");
const rgb = (r, g, b, n256) => (tty ? (truecolor ? `38;2;${r};${g};${b}` : `38;5;${n256}`) : "");
const paint = (...codes) => (s) => (tty ? `\x1b[${codes.filter(Boolean).join(";")}m${s}\x1b[0m` : String(s));
const C = { gold: rgb(205, 168, 102, 179), hi: rgb(231, 190, 148, 223), jade: rgb(127, 191, 154, 115), ink: rgb(243, 239, 230, 255), mute: rgb(150, 160, 156, 247), faint: rgb(98, 110, 106, 241), rose: rgb(224, 138, 110, 174) };
const gold = paint(C.gold), hi = paint(C.hi), jade = paint(C.jade), ink = paint(C.ink), mute = paint(C.mute), faint = paint(C.faint), rose = paint(C.rose);
const bold = paint(1), dim = faint, red = rose, green = jade;
const strong = (s) => paint(1, C.ink)(s);
const W = () => Math.max(40, Math.min((process.stdout.columns || 80) - 2, 96));
const vlen = (s) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
const pad = (s, n) => s + " ".repeat(Math.max(0, n - vlen(s)));
const rule = (n = W() - 2) => faint("─".repeat(n));
const usd = (x) => (x == null ? "–" : x === 0 ? "$0" : x < 0.01 ? `$${x.toFixed(6).replace(/0+$/, "")}` : `$${x.toFixed(2)}`);
const secs = (ms) => (ms < 10000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms / 1000)}s`);
const MARK = "✦";

function banner(sub) {
  console.log(`\n  ${gold(MARK)} ${strong("Psykhe")}  ${mute(sub || "anonymized AI · paid per call")}`);
  console.log(`  ${rule()}`);
}
function heading(t, right = "") {
  const label = gold(t.toUpperCase().split("").join(" "));
  const line = Math.max(4, W() - 4 - vlen(label) - vlen(right) - (right ? 2 : 0));
  console.log(`\n  ${label} ${faint("─".repeat(line))}${right ? " " + right : ""}`);
}
const note = (s) => console.log(`  ${faint(s)}`);
const ok = (s) => console.log(`  ${jade("✓")} ${s}`);

/** A braille spinner with a live timer; silent when not on a terminal. */
function spinner(label) {
  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  const t0 = Date.now();
  let i = 0, text = label, on = tty;
  const draw = () => on && process.stdout.write(`\r\x1b[K  ${gold(frames[i++ % frames.length])} ${mute(text)} ${faint(secs(Date.now() - t0))}`);
  const timer = on ? setInterval(draw, 90) : null;
  draw();
  return {
    set(t) { text = t; },
    stop() { if (!on) return; on = false; clearInterval(timer); process.stdout.write("\r\x1b[K"); },
    get ms() { return Date.now() - t0; },
  };
}

/** Streams markdown-ish model text to the terminal: indented, word-wrapped, **bold**, `code`, # headings,
 *  bullets and fenced blocks. Piped output gets the raw text untouched. */
class Md {
  constructor(base = C.ink) { this.base = base; this.ind = 2; this.col = 0; this.start = true; this.head = ""; this.fence = false; this.fline = "";
    this.bold = false; this.code = false; this.h = false; this.star = false; this.word = []; this.hang = 0; this.any = false; }
  out(s) { process.stdout.write(s); }
  write(text) {
    if (!text) return;
    this.last = text[text.length - 1];
    if (!tty) return this.out(text);
    for (const ch of text) this.ch(ch);
  }
  ch(c) {
    if (this.fence) {
      if (c !== "\n") { this.fline += c; return; }
      if (this.fline.trim().startsWith("```")) { this.fence = false; this.fline = ""; this.start = true; this.out(`  ${faint("╰─")}\n`); return; }
      this.out(`  ${faint("│")} ${paint(C.hi)(this.fline)}\n`); this.fline = ""; return;
    }
    if (this.start) {
      if (c === "\n") { this.flushHead(); this.newline(); return; }
      this.head += c;
      const h = this.head;
      if (/^\s*```/.test(h)) { this.fenceWait = true; return; }
      if (this.fenceWait) return;
      if (/^\s*`{1,2}$/.test(h) || /^\s*#{1,6}$/.test(h) || /^\s*[-*+]$/.test(h) || /^\s*\d+$/.test(h) || /^\s*>?$/.test(h) || /^\s*\d+\.$/.test(h)) return;
      if (/^\s*#{1,6} $/.test(h)) { this.h = true; this.head = ""; this.begin(); return; }
      if (/^\s*[-*+] $/.test(h)) { this.head = ""; this.begin(); this.out(gold("• ")); this.col += 2; this.hang = 2; return; }
      if (/^\s*\d+\. $/.test(h)) { const n = h.trim(); this.head = ""; this.begin(); this.out(gold(n + " ")); this.col += n.length + 1; this.hang = n.length + 1; return; }
      if (/^\s*> $/.test(h)) { this.head = ""; this.begin(); this.out(faint("▎ ")); this.col += 2; this.hang = 2; return; }
      this.flushHead(); return;
    }
    this.inline(c);
  }
  begin() { if (this.start) { this.out(" ".repeat(this.ind)); this.col = this.ind; this.start = false; this.any = true; } }
  flushHead() {
    const h = this.head; this.head = "";
    if (this.fenceWait) { this.fenceWait = false; if (/^\s*```/.test(h)) { this.fence = true; this.fline = ""; const lang = h.replace(/^\s*```/, "").trim(); this.out(`  ${faint("╭─")}${lang ? " " + faint(lang) : ""}`); return; } }
    if (!h) return;
    this.begin();
    for (const c of h.replace(/^\s+/, "")) this.inline(c);
  }
  style() {
    if (this.code) return paint(C.hi);
    if (this.h) return paint(1, C.hi);
    if (this.bold) return paint(1, C.ink);
    if (this.it) return paint(3, C.ink);
    return paint(this.base);
  }
  inline(c) {
    if (this.fenceWait && c === "\n") { this.flushHead(); return; }
    if (c === "*" && !this.code) { if (this.star) { this.star = false; this.bold = !this.bold; } else this.star = true; return; }
    // a lone * opens or closes italics; "5 * 3" keeps its star
    if (this.star) { this.star = false; if (c === " " && !this.it) this.word.push(this.style()("*")); else this.it = !this.it; }
    if (c === "`") { this.code = !this.code; return; }
    if (c === "\n") { this.flushWord(); this.newline(); return; }
    this.begin();
    if (c === " ") { this.flushWord(); if (this.col > this.ind + this.hang && this.col < W()) { this.out(" "); this.col++; } return; }
    this.word.push(this.style()(c));
  }
  flushWord() {
    if (!this.word.length) return;
    const n = this.word.length;
    if (this.col + n > W() && this.col > this.ind + this.hang) { this.out("\n" + " ".repeat(this.ind + this.hang)); this.col = this.ind + this.hang; }
    this.out(this.word.join("")); this.col += n; this.word = [];
  }
  newline() { if (this.star) { this.star = false; this.word.push(this.style()("*")); } this.flushWord(); this.out("\n"); this.col = 0; this.start = true; this.h = false; this.bold = false; this.it = false; this.code = false; this.hang = 0; }
  end() {
    if (!tty) { if (this.last && this.last !== "\n") this.out("\n"); return; }
    if (this.fence && this.fline) this.out(`  ${faint("│")} ${paint(C.hi)(this.fline)}\n`);
    if (this.head) this.flushHead();
    this.flushWord();
    if (!this.start) this.out("\n");
  }
}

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

const sep = faint(" · ");
const row = (c, d, w = 34) => console.log(`  ${pad(ink(c), w)}${mute(d)}`);

function help() {
  banner(`v${VERSION} · anonymized AI, paid per call`);
  heading("ask");
  row('psykhe chat "question"', "one answer, streamed, then its receipt");
  row("psykhe chat", "a conversation · empty line to leave");
  heading("make");
  row('psykhe image "prompt"', "saves the picture   -o file");
  row('psykhe music "prompt"', "saves the song      -o file");
  row('psykhe video "prompt"', "saves the clip      -o file  -s seconds");
  heading("look");
  row("psykhe models [kind]", "every model, its price, open or paused");
  row("psykhe status", "the engine, live");
  row("psykhe free", "free prompts left on this machine");
  row("psykhe privacy", "the exact request the model host would get");
  row("psykhe key psykhe_...", "save your API key   --clear to remove");
  heading("your own ai", faint("chat only"));
  row("psykhe use ollama", "a model on this computer · also lmstudio");
  row("psykhe use openai --key sk-...", "your own key · also openrouter, groq");
  row("psykhe use <url> [--key ...]", "any OpenAI-compatible API");
  row("psykhe use", "what is in use · psykhe use psykhe to go back");
  heading("options");
  row("-m, --model <id>", "pick a model");
  row("--think", "let the model reason first, and show it");
  row("--json", "raw JSON");
  row("--psykhe", "run one command on Psykhe, not your own AI");
  console.log();
  note(`No key needed to start: free prompts run on the models marked free.`);
  note(`Every model: connect a wallet at ${BASE.replace(/^https?:\/\//, "")}, top up in USDG, make a key.`);
  note(`Env PSYKHE_API_KEY, PSYKHE_URL · OpenAI SDKs: base_url ${BASE}/v1`);
  console.log();
}

// ---- commands ----
async function use() {
  const t = pos[1];
  if (!t) {
    heading("in use");
    if (!conf.own) { row("Psykhe", BASE.replace(/^https?:\/\//, ""), 14); console.log(); return note("Your own: psykhe use ollama · psykhe use openai --key sk-..."); }
    const o = conf.own;
    row("Your own AI", `${o.model || "?"} on ${hostOf(o.base)}${ownKey(o) ? " · key set" : ""}`, 14);
    console.log(); return note("psykhe use psykhe to go back · --psykhe for one command");
  }
  if (t === "psykhe") { delete conf.own; save(conf); return ok(`Back on ${gold("Psykhe")} ${faint("· every model, paid per call")}`); }
  const pre = PRESETS[t];
  const base = (pre ? pre.base : t).replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
  if (!/^https?:\/\//.test(base)) throw new Error(`Unknown source "${t}". Try: ollama, lmstudio, openai, openrouter, groq, or a URL like http://localhost:8080/v1`);
  const o = { name: pre ? t : "custom", base, key: typeof flags.key === "string" ? flags.key : "" };
  if (!pre?.local && !ownKey(o) && pre) throw new Error(`${t} needs your key: psykhe use ${t} --key <key>${pre.env ? ` (or set ${pre.env})` : ""}`);
  const sp = spinner(`connecting to ${hostOf(base)}`);
  let ids;
  try { ids = await ownModels(o); } finally { sp.stop(); }
  if (!ids.length) throw new Error(pre?.local ? `Connected, but no models are installed.${t === "ollama" ? " Pull one: ollama pull qwen2.5:3b" : ""}` : "Connected, but the server lists no models.");
  o.model = typeof flags.model === "string" ? flags.model : ids[0];
  if (!ids.includes(o.model)) throw new Error(`${o.model} is not on ${hostOf(base)}. It has: ${ids.slice(0, 12).join(", ")}`);
  conf.own = o; save(conf);
  ok(`Chat now runs on ${gold(o.model)} ${faint("at")} ${ink(hostOf(base))}`);
  note(`${ids.length} model${ids.length > 1 ? "s" : ""} there · another: psykhe use ${t} -m <id> · not billed by Psykhe${o.key ? " · key saved, readable by you only" : ""}`);
}

async function status() {
  const sp = spinner("checking the engine");
  let s; try { s = await json("/api/status"); } finally { sp.stop(); }
  out(s, () => {
    const open = s.models.filter((m) => m.ok).length;
    heading("engine", faint(`build ${s.build || "–"}`));
    for (const x of s.services) console.log(`  ${x.ok ? jade("●") : rose("●")} ${pad(ink(x.name), 12)}${mute(x.note || (x.ok ? "up" : "down"))}`);
    heading("models", `${jade(String(open))}${faint(` of ${s.models.length} open`)}`);
    const paused = s.models.filter((m) => !m.ok);
    if (paused.length) for (const m of paused) console.log(`  ${rose("○")} ${pad(ink(m.id), 26)}${mute("paused")}`);
    else note("all open");
    console.log();
  });
}

async function models() {
  const kind = pos[1];
  if (OWN && (!kind || kind === "chat")) {
    const ids = await ownModels(OWN);
    return out(ids, () => {
      heading("your own", faint(hostOf(OWN.base)));
      for (const id of ids) console.log(`  ${id === OWN.model ? gold("●") : faint("○")} ${id === OWN.model ? ink(id) : mute(id)}`);
      console.log();
      note(`psykhe use ${OWN.name === "custom" ? OWN.base : OWN.name} -m <id> · psykhe models --psykhe for Psykhe's catalog`);
    });
  }
  const sp = spinner("reading the catalog");
  let list, s;
  try { [list, s] = await Promise.all([json("/v1/models"), json("/api/status").catch(() => null)]); } finally { sp.stop(); }
  const rows = list.data.filter((m) => !kind || m.kind === kind);
  out(rows, () => {
    for (const k of ["chat", "image", "video", "music"]) {
      const g = rows.filter((m) => m.kind === k);
      if (!g.length) continue;
      heading(k, faint(`${g.length}`));
      for (const m of g) {
        const live = s?.models.find((x) => x.id === m.id);
        const up = !live || live.ok;
        const price = m.pricing.input_per_1m != null ? `${usd(m.pricing.input_per_1m)} in · ${usd(m.pricing.output_per_1m)} out  ${faint("/ 1M tokens")}` : `${usd(m.pricing.usd)}  ${faint(`/ ${m.pricing.per}`)}`;
        console.log(`  ${up ? jade("●") : rose("○")} ${pad(up ? ink(m.id) : mute(m.id), 26)}${pad(mute(price), 40)}${!up ? rose("paused") : m.free ? gold("free to try") : ""}`);
        if (m.host_note) console.log(`    ${faint(m.host_note)}`);
      }
    }
    console.log();
    note(`psykhe chat -m <id> "question"  ·  ${jade("●")} ${faint("open")}  ${rose("○")} ${faint("paused")}`);
  });
}

const bar = (n, total, w = 24) => { const f = Math.round((n / Math.max(1, total)) * w); return gold("━".repeat(f)) + faint("━".repeat(w - f)); };
async function free() {
  const t = await json("/api/trial");
  out(t, () => {
    heading("free prompts", faint("on this machine"));
    console.log(`  ${pad(ink("Chat"), 10)}${bar(t.left, t.total)}  ${ink(String(t.left))}${faint(` of ${t.total}`)}`);
    console.log(`  ${pad(ink("Images"), 10)}${bar(t.mediaLeft, 10)}  ${ink(String(t.mediaLeft))}${faint(" of 10")}`);
    console.log();
    note(t.left ? "They run on the models marked free to try." : "Used up. Make a key at " + BASE + " for every model.");
  });
}

function kv(obj, removed = false) {
  const keys = Object.keys(obj);
  const w = Math.max(...keys.map((k) => k.length)) + 3;
  for (const k of keys) {
    const v = obj[k];
    const val = v == null ? faint("none") : typeof v === "string" ? v : JSON.stringify(v);
    const cut = val.length > W() - w - 6 ? val.slice(0, W() - w - 7) + "…" : val;
    console.log(`  ${pad(mute(k), w)}${removed ? rose(cut) : ink(cut)}`);
  }
}
async function privacy() {
  const model = flags.model || "nemotron-3.5-lightning";
  const j = await json("/v1/outgoing", { method: "POST", body: JSON.stringify({ model, messages: [{ role: "user", content: pos.slice(1).join(" ") || "hello" }] }) });
  out(j, () => {
    heading("what we received from you");
    kv(j.received, true);
    heading("what the model host would get");
    kv(j.sent_to_model_host);
    console.log();
    if (j.note) note(j.note);
    note(`${rose("rose")}${faint(" stops here · ")}${ink("white")}${faint(" leaves · nothing was sent or charged")}`);
  });
}

function key() {
  if (flags.clear) { delete conf.key; save(conf); return ok("Key removed."); }
  const k = pos[1];
  if (!k || !/^psykhe_[a-f0-9]{20,}$/.test(k)) throw new Error("Usage: psykhe key psykhe_... (make one in the console at " + BASE + ")");
  conf.key = k; save(conf);
  ok(`Key saved ${faint(`to ${CONF.replace(os.homedir(), "~")} · readable by you only`)}`);
}

/** The line under every answer. */
function receiptLine(parts) { console.log(`  ${faint("└")} ${parts.filter(Boolean).join(sep)}`); }

/** Reads an OpenAI-style SSE stream, prints it as it comes; returns the text and anything extra. */
async function stream(r, ctrl, sp, extra = () => {}) {
  const md = new Md();
  let text = "", buf = "", thinking = false, first = true, usage = null;
  const dec = new TextDecoder();
  const begin = () => { if (first) { sp.stop(); first = false; } };
  try {
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (extra(line)) continue;
        if (!line.startsWith("data:") || line.endsWith("[DONE]")) continue;
        let j; try { j = JSON.parse(line.slice(5)); } catch { continue; }
        if (j.usage) usage = j.usage;
        const d = j.choices?.[0]?.delta || {};
        const th = d.reasoning_content || d.reasoning;
        if (th && flags.think) { begin(); if (!thinking) { process.stdout.write(`  ${faint("thinking")}\n  `); thinking = true; } process.stdout.write(faint(th.replace(/\n/g, "\n  "))); }
        else if (th && first) sp.set("thinking");
        if (d.content) { begin(); if (thinking) { process.stdout.write("\n\n"); thinking = false; } text += d.content; md.write(d.content); }
      }
    }
  } catch (e) { if (!ctrl.signal.aborted) { sp.stop(); throw e; } }
  sp.stop(); md.end();
  return { text, usage };
}

/** Streams one reply; returns the text, prints the receipt. */
async function ask(messages, model) {
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  process.once("SIGINT", stop);
  const sp = spinner(`asking ${model}`);
  let r;
  try { r = await call("/v1/chat/completions", { method: "POST", signal: ctrl.signal, body: JSON.stringify({ model, stream: true, messages, ...(flags.think ? {} : { reasoning: false }) }) }); }
  catch (e) { sp.stop(); process.removeListener("SIGINT", stop); throw new Error(`Could not reach ${hostOf(BASE)}. Check your connection.`); }
  if (!r.ok) {
    sp.stop(); process.removeListener("SIGINT", stop);
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !KEY) throw new Error(`${model} needs an API key. Free models: psykhe models · save a key: psykhe key psykhe_...`);
    throw new Error(j.error?.message || `HTTP ${r.status}`);
  }
  let receipt = null, fail = null;
  const { text } = await stream(r, ctrl, sp, (line) => {
    if (line.startsWith(": receipt ")) { receipt = JSON.parse(line.slice(10)); return true; }
    if (line.startsWith(": error ")) { fail = JSON.parse(line.slice(8)); return true; }
    return false;
  });
  process.removeListener("SIGINT", stop);
  if (fail) throw new Error(fail.message || "The model stopped.");
  const ms = sp.ms;
  if (!text && !ctrl.signal.aborted) note("The model spent its whole reply thinking and wrote no answer. Ask again, or pick another model: psykhe models");
  if (ctrl.signal.aborted) receiptLine([rose("stopped"), mute("you pay only for what arrived")]);
  if (receipt) receiptLine([mute(receipt.model), mute(`${receipt.tokens_in} → ${receipt.tokens_out} tokens`), KEY ? gold(`charged ${usd(receipt.charged)}`) : gold("free prompt"), mute(`${receipt.removed.join(", ")} removed`), faint(secs(ms))]);
  return text;
}

/** Streams one reply from your own server; returns the text. */
async function askOwn(o, messages, model) {
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  process.once("SIGINT", stop);
  const sp = spinner(`asking ${model}`);
  let r;
  try { r = await ownCall(o, "/chat/completions", { method: "POST", signal: ctrl.signal, body: JSON.stringify({ model, stream: true, messages, stream_options: { include_usage: true } }) }); }
  catch (e) { sp.stop(); process.removeListener("SIGINT", stop); throw e; }
  if (!r.ok) {
    sp.stop(); process.removeListener("SIGINT", stop);
    const j = await r.json().catch(() => ({}));
    throw new Error(`${hostOf(o.base)}: ${j.error?.message || `HTTP ${r.status}`}`);
  }
  const { text, usage } = await stream(r, ctrl, sp);
  process.removeListener("SIGINT", stop);
  receiptLine([ctrl.signal.aborted && rose("stopped"), mute(model), mute(hostOf(o.base)), usage && mute(`${usage.prompt_tokens ?? "?"} → ${usage.completion_tokens ?? "?"} tokens`), jade("your own AI · not billed"), faint(secs(sp.ms))]);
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
  if (q) { if (tty) console.log(); const t = await reply([{ role: "user", content: q }], model); if (tty) console.log(); return void t; }
  const history = [];
  const turn = async (line) => {
    history.push({ role: "user", content: line });
    try { history.push({ role: "assistant", content: await reply(history, model) }); }
    catch (e) { console.log(`  ${rose("✕")} ${rose(e.message)}`); history.pop(); }
  };
  // piped in: one question per line, answered in order
  if (!process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin });
    for await (const raw of rl) { const line = raw.trim(); if (line) { console.log(`${tty ? "\n" : ""}${gold("›")} ${ink(line)}`); await turn(line); } }
    return;
  }
  banner(OWN ? `your own AI · ${model} on ${hostOf(OWN.base)}` : `chat · ${model}${KEY ? "" : " · free prompts"}`);
  note("Type and press Enter · an empty line or Ctrl+C leaves");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let closed = false;
  rl.on("close", () => { closed = true; });
  rl.on("SIGINT", () => rl.close());
  while (!closed) {
    const line = await new Promise((res) => { rl.question(`\n  ${gold("›")} `, res); rl.once("close", () => res("")); });
    if (!line.trim()) break;
    console.log();
    await turn(line.trim());
  }
  rl.close();
  console.log(`\n  ${faint(`${Math.floor(history.length / 2)} turn${history.length === 2 ? "" : "s"} · nothing of this was stored`)}\n`);
}

const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "audio/mpeg": "mp3", "audio/wav": "wav", "video/mp4": "mp4" };
async function media(kind) {
  const prompt = pos.slice(1).join(" ");
  if (!prompt) throw new Error(`Usage: psykhe ${kind} "what to make"`);
  const sp = spinner(`sending the ${kind}`);
  let j, model;
  try {
    model = await pickModel(kind);
    const body = { model, prompt, ...(kind === "video" && flags.seconds ? { seconds: Number(flags.seconds) } : {}) };
    j = await json("/v1/jobs", { method: "POST", body: JSON.stringify(body) });
    sp.set(`making the ${kind} with ${model}`);
    while (!["succeeded", "failed"].includes(j.status)) {
      await new Promise((r) => setTimeout(r, 3000));
      j = await json(`/v1/jobs/${j.id}`);
    }
    if (j.status === "failed") throw new Error(j.error || `The ${kind} did not come out. Nothing was charged.`);
    sp.set("saving");
    const r = await call(j.content_url.replace(/^https?:\/\/[^/]+/, ""));
    if (!r.ok) throw new Error("Made, but the file could not be fetched. It is handed over once; ask again.");
    const mime = j.mime || r.headers.get("content-type") || "";
    const file = typeof flags.out === "string" ? flags.out : `psykhe-${kind}-${Date.now()}.${EXT[mime.split(";")[0]] || "bin"}`;
    const buf = Buffer.from(await r.arrayBuffer());
    fs.writeFileSync(file, buf);
    sp.stop();
    ok(`${ink(file)} ${faint(`${(buf.length / 1024).toFixed(0)} KB`)}`);
    receiptLine([mute(model), KEY ? gold(`charged ${usd(j.charged)}`) : gold("free prompt"), mute("deleted from our server"), faint(secs(sp.ms))]);
  } finally { sp.stop(); }
}

const RUN = {
  help, version: () => console.log(VERSION),
  status, models, free, privacy, key, chat, use,
  image: () => media("image"), music: () => media("music"), video: () => media("video"),
};

Promise.resolve()
  .then(RUN[cmd] || (() => { throw new Error(`Unknown command "${cmd}". Try: psykhe help`); }))
  .catch((e) => { console.error(`  ${rose("✕")} ${rose(e.message)}`); process.exit(1); });
