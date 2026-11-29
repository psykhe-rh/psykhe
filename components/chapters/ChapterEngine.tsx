"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { BRAND } from "@/lib/brand";
import { api, modelState, usd, type ApiModel, type Status } from "@/lib/client";
import type { Kind, PanelId, Seed } from "@/types/ui";
import { Mark } from "../Logo";
import x from "./engine.module.css";

const KIND_LABEL: Record<Kind, string> = { chat: "Chat", image: "Image", video: "Video", music: "Music" };
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

function price(m: ApiModel) {
  if ("input_per_1m" in m.pricing) return { v: `${usd(m.pricing.input_per_1m)} / ${usd(m.pricing.output_per_1m)}`, u: "per 1M tokens, in / out" };
  return { v: usd(m.pricing.usd), u: `per ${m.pricing.per}` };
}

function Head({ n, label, title, lede }: { n: number; label: string; title: React.ReactNode; lede?: React.ReactNode }) {
  return (
    <header className={x.head}>
      <p className={x.eyebrow}><span>{ROMAN[n]}</span>{label}</p>
      <h3 className={x.title}>{title}</h3>
      {lede && <p className={x.lede}>{lede}</p>}
    </header>
  );
}

/** 05 — the engine, explained from the top: how a call travels, every model and price, the hold, what is kept, the API, paying, questions. */
export function ChapterEngine({ models, status, onOpen, onAsk }: { models: ApiModel[]; status: Status | null; onOpen: (id: PanelId) => void; onAsk: (s: Seed) => void }) {
  const [filter, setFilter] = useState<Kind | "all">("all");
  const [trial, setTrial] = useState<number | null>(null);
  const [origin, setOrigin] = useState("https://your-psykhe-host");
  const [copied, setCopied] = useState(false);
  const me = useRef<HTMLElement>(null);
  // each block rises in once it is a fifth of the way into view
  useEffect(() => {
    const els = me.current!.querySelectorAll<HTMLElement>(`.${x.intro}, .${x.block}, .${x.close}`);
    const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { en.target.setAttribute("data-seen", "true"); io.unobserve(en.target); } }), { threshold: 0.18 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    setOrigin(location.origin);
    api<{ total: number }>("/api/trial").then((t) => setTrial(t.total)).catch(() => {});
  }, []);

  const names = useMemo(() => new Map(status?.models.map((m) => [m.id, m]) ?? []), [status]);
  const makers = new Set(models.map((m) => m.owned_by)).size;
  const chat = models.filter((m) => m.kind === "chat");
  const cheapest = chat.slice().sort((a, b) => ("input_per_1m" in a.pricing ? a.pricing.input_per_1m : 0) - ("input_per_1m" in b.pricing ? b.pricing.input_per_1m : 0))[0];
  const answering = status ? status.models.filter((m) => m.ok).length : null;
  const rows = models.filter((m) => filter === "all" || m.kind === filter);
  const keep = status?.billing_rows.deleted_after_days ?? 30;

  // the worked example uses the cheapest chat model's real prices
  const ex = (() => {
    if (!cheapest || !("input_per_1m" in cheapest.pricing)) return null;
    const { input_per_1m: pi, output_per_1m: po } = cheapest.pricing;
    const held = (500 * 1.2 * pi + 2048 * po) / 1e6, charged = (500 * pi + 300 * po) / 1e6;
    return { name: names.get(cheapest.id)?.name ?? cheapest.id, held, charged, back: held - charged };
  })();

  const code = `from openai import OpenAI

client = OpenAI(
    base_url="${origin}/v1",
    api_key="${BRAND.slug}_…",  # from the console, shown once
)

reply = client.chat.completions.create(
    model="${cheapest?.id ?? "nemotron-3.5-lightning"}",
    messages=[{"role": "user", "content": "Hello"}],
)
print(reply.choices[0].message.content)`;

  const try_ = (m: ApiModel) => onAsk({ kind: m.kind, model: m.id, text: "", n: Date.now() });

  return (
    <section ref={me} className={x.engine} data-chapter="4" aria-labelledby="ch5-title">
      <div className={x.scroll} data-engine-scroll>
        <div className={x.inner}>
          {/* ---- intro ---- */}
          <header className={x.intro}>
            <p className={x.kicker}>The engine</p>
            <h2 id="ch5-title" className={x.big}>How {BRAND.name} works</h2>
            <p className={x.introLede}>
              One gateway stands between you and every model. It takes your question in, sends it out under one shared key, and hands the answer back with a receipt. The model never learns who asked.
            </p>
            <dl className={x.stats}>
              <div><dt>Models on one key</dt><dd className="num">{models.length || "…"}</dd><small>from {makers || "…"} makers</small></div>
              <div><dt>Answering now</dt><dd className="num">{answering ?? "…"}</dd><small>last health check</small></div>
              <div><dt>Cheapest chat</dt><dd className="num">{cheapest && "input_per_1m" in cheapest.pricing ? usd(cheapest.pricing.input_per_1m) : "…"}</dd><small>per 1M input tokens</small></div>
              <div><dt>Billing rows kept</dt><dd className="num">{keep}<span> days</span></dd><small>then deleted</small></div>
            </dl>
          </header>

          {/* ---- I. a call ---- */}
          <section className={x.block}>
            <Head n={0} label="A call, step by step" title={<>Your identity stops <em>at the gateway</em></>}
              lede="Every request, from the chat or from your code, takes the same four steps." />
            <ol className={x.steps}>
              <li><span className="num">01</span><h4>You ask</h4><p>A prompt and its settings, from the chat here or from your own code with a key.</p></li>
              <li><span className="num">02</span><h4>{BRAND.name} removes you</h4><p>Wallet, IP address, device and cookies come off. The call leaves under one pooled key.</p></li>
              <li><span className="num">03</span><h4>The model answers</h4><p>The host sees a prompt from {BRAND.name} and nothing that points back to you.</p></li>
              <li><span className="num">04</span><h4>You get a receipt</h4><p>Tokens used and the exact charge, under every reply and in every API response.</p></li>
            </ol>
            <div className={x.diff} aria-label="Example request, before and after the gateway">
              <div>
                <p className={x.diffHead}>What you send <small>example</small></p>
                <pre className={x.code}>
                  <span className={x.cut}>wallet      0x7a3f…14ec</span>{"\n"}
                  <span className={x.cut}>ip          103.47.12.8</span>{"\n"}
                  <span className={x.cut}>device      Chrome 142, macOS</span>{"\n"}
                  <span className={x.cut}>cookie      {BRAND.slug}_session=…</span>{"\n"}
                  model       {cheapest?.id ?? "nemotron-3.5-lightning"}{"\n"}
                  messages    "Plan a quiet weekend in Kyoto"{"\n"}
                  temperature 0.7
                </pre>
              </div>
              <span className={x.diffArrow} aria-hidden="true">→</span>
              <div>
                <p className={x.diffHead}>What the model receives</p>
                <pre className={x.code}>
                  key         one pooled key{"\n"}
                  model       {cheapest?.id ?? "nemotron-3.5-lightning"}{"\n"}
                  messages    "Plan a quiet weekend in Kyoto"{"\n"}
                  temperature 0.7
                </pre>
              </div>
            </div>
          </section>

          {/* ---- II. catalog ---- */}
          <section className={x.block}>
            <Head n={1} label="Catalog" title={<>Every model we run, <em>priced up front</em></>}
              lede="Live from the engine. The price is the price: a call is never charged more than what is shown here." />
            <div className={x.filters} role="tablist" aria-label="Filter by kind">
              {(["all", "chat", "image", "video", "music"] as const).map((k) => (
                <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}>
                  {k === "all" ? "All" : KIND_LABEL[k]} <span className="num">{k === "all" ? models.length : models.filter((m) => m.kind === k).length}</span>
                </button>
              ))}
            </div>
            <div className={x.table} role="table" aria-label="Models and prices">
              <div className={x.tr} role="row">
                <span role="columnheader">Model</span><span role="columnheader">Maker</span><span role="columnheader">Kind</span><span role="columnheader">Price</span><span role="columnheader">Status</span><span />
              </div>
              {rows.map((m) => {
                const p = price(m), st = names.get(m.id);
                return (
                  <div key={m.id} className={x.tr} role="row">
                    <span role="cell" className={x.mName}>{st?.name ?? m.id}{m.free && <i className={x.free}>free to try</i>}</span>
                    <span role="cell">{m.owned_by}</span>
                    <span role="cell">{KIND_LABEL[m.kind]}</span>
                    <span role="cell" className="num"><b>{p.v}</b> <small>{p.u}</small></span>
                    <span role="cell" className={x.live} data-ok={st ? String(st.ok) : "unknown"}>{!st ? "checking" : { open: "answering", slow: "slow lately", paused: "paused" }[modelState(m.id, status)]}</span>
                    <span role="cell">{modelState(m.id, status) !== "paused" && <button className={x.try} onClick={() => try_(m)}>Try <span aria-hidden="true">→</span></button>}</span>
                  </div>
                );
              })}
              {!models.length && <div className={x.tr}><span>Loading the models…</span></div>}
            </div>
          </section>

          {/* ---- III. hold ---- */}
          <section className={`${x.block} ${x.split}`}>
            <Head n={2} label="Billing" title={<>Held, <em>then settled</em></>}
              lede="Before a call starts, its worst case is held from your balance. When it finishes, you pay what it really used and the rest comes straight back." />
            <div className={x.ledger}>
              {ex ? (
                <>
                  <p className={x.ledgerHead}>One question to {ex.name} <small>example: 500 tokens in, 300 out</small></p>
                  {[
                    { k: "Held at the start", v: ex.held, w: 1 },
                    { k: "Charged at the end", v: ex.charged, w: ex.charged / ex.held, gold: true },
                    { k: "Back in your balance", v: ex.back, w: ex.back / ex.held },
                  ].map((r) => (
                    <div key={r.k} className={x.bar}>
                      <span>{r.k}</span>
                      <i style={{ "--w": r.w } as React.CSSProperties} data-gold={r.gold ? "" : undefined} />
                      <b className="num">{usd(r.v)}</b>
                    </div>
                  ))}
                  <p className={x.note}>A call that fails before any output costs nothing. Stop a reply halfway and you pay only for what arrived.</p>
                </>
              ) : <p className={x.note}>Loading prices…</p>}
            </div>
          </section>

          {/* ---- IV. kept ---- */}
          <section className={x.block}>
            <Head n={3} label="Privacy" title={<>What goes where, <em>and what stays</em></>} />
            <div className={x.three}>
              <div><h4>The model receives</h4><ul><li>Your prompt</li><li>Your settings: model, temperature, length</li><li>One pooled key, shared by everyone</li></ul></div>
              <div><h4>Removed before the call</h4><ul className={x.struck}><li>Wallet address</li><li>IP address</li><li>Device and browser</li><li>Cookies and session</li></ul></div>
              <div><h4>Kept by {BRAND.name}</h4><ul><li>One billing row per call: model, tokens, cost</li><li>Deleted after <span className="num">{keep}</span> days</li><li>Prompts and replies are not stored</li><li>Images, video and music are deleted once you download them</li></ul></div>
            </div>
            <button className={x.more} onClick={() => onOpen("privacy")}>See it live, on a real call <span aria-hidden="true">→</span></button>
          </section>

          {/* ---- V. builders ---- */}
          <section className={`${x.block} ${x.split}`}>
            <Head n={4} label="For builders" title={<>Keep your code, <em>change one line</em></>}
              lede="The API speaks the OpenAI format. Point base_url at Psykhe, use a key from the console, and every model in the catalog is one string away." />
            <div>
              <div className={x.codeCard}>
                <div className={x.codeBar}><span>python</span>
                  <button onClick={async () => { await navigator.clipboard.writeText(code).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>{copied ? "Copied" : "Copy"}</button>
                </div>
                <pre className={x.code}>{code}</pre>
              </div>
              <ul className={x.facts}>
                <li><b>/v1/chat/completions</b> streaming, with the receipt in each response</li>
                <li><b>/v1/jobs</b> image, video and music: start a job, then fetch the file</li>
                <li><b>Keys</b> shown once, with an optional spend cap, expiry and model list</li>
              </ul>
              <button className={x.more} onClick={() => onOpen("console")}>Create a key <span aria-hidden="true">→</span></button>
            </div>
          </section>

          {/* ---- VI. paying ---- */}
          <section className={x.block}>
            <Head n={5} label="Paying" title={<>No card, <em>no subscription</em></>} />
            <ol className={x.pay}>
              <li><span className="num">1</span><h4>Try it free</h4><p>{trial ?? 30} free prompts in this browser on the free models. No account, no wallet.</p></li>
              <li><span className="num">2</span><h4>Connect a wallet</h4><p>Sign one message to open your balance. Signing costs nothing and moves nothing.</p></li>
              <li><span className="num">3</span><h4>Top up with USDG</h4><p>Send USDG on {BRAND.chain} to a deposit address that is yours alone. It lands in your balance as dollars.</p></li>
              <li><span className="num">4</span><h4>Use every model</h4><p>One balance pays for chat, image, video and music, in the app or through your keys.</p></li>
            </ol>
            <div className={x.token}>
              <Mark size={34} />
              <div>
                <h4>{BRAND.ticker} on {BRAND.chain}</h4>
                <p>From launch, wallets holding about ${BRAND.holderMinUsd} of {BRAND.ticker} or more share a pool of model credit every hour, in step with their balance. {BRAND.ticker} also tops up a balance at market value.</p>
              </div>
              <button className={x.more} onClick={() => onOpen("token")}>The token <span aria-hidden="true">→</span></button>
            </div>
          </section>

          {/* ---- VII. questions ---- */}
          <section className={`${x.block} ${x.split}`}>
            <Head n={6} label="Questions" title={<>Asked <em>first</em></>} />
            <div className={x.faq}>
              {[
                ["Does the model know who I am?", `No. The host receives your prompt and settings under one pooled key. Your wallet, IP address and device are removed before the call leaves ${BRAND.name}.`],
                ["Do I need an account?", `No. You get ${trial ?? 30} free prompts in your browser. Connect a wallet when you want every model and your own balance.`],
                ["What does a call cost?", "The price in the catalog. The worst case is held first, then you pay what was actually used and the rest returns at once."],
                ["Can I use a model on my own computer, or my own key?", "Yes. In the chat, pick Your own AI: Ollama or LM Studio on your computer, or your own key for OpenAI, OpenRouter, Groq or any OpenAI-compatible API. Those calls go straight from your browser to that address and are never billed here. In the terminal: psykhe use ollama."],
                ["Can I use my existing code?", "Yes. Any OpenAI SDK works: change base_url and the key. Streaming and the usual parameters behave the same."],
                ["What do you keep?", `One billing row per call with the model, tokens and cost, deleted after ${keep} days. Prompts and replies are not stored.`],
                ["How do image, video and music work?", "You describe it, the price is shown before you send, and the file is yours to download. It is deleted from our server after that."],
              ].map(([q, a]) => (
                <details key={q}><summary>{q}</summary><p>{a}</p></details>
              ))}
            </div>
          </section>

          {/* ---- close ---- */}
          <footer className={x.close}>
            <Mark size={132} />
            <h3>Ask anything. <em>Stay no one.</em></h3>
            <div className={x.ctas}>
              <button className={x.gold} onClick={() => onOpen("chat")}>Open the chat</button>
              <button className={x.glass} onClick={() => onOpen("console")}>Get an API key</button>
            </div>
            <p className={x.foot}><Mark size={20} /> {BRAND.name} · anonymized AI, paid per use · {BRAND.chain}</p>
            <nav className={x.social} aria-label="Psykhe elsewhere">
              <a href={BRAND.x} target="_blank" rel="noopener noreferrer">X @psykhe_rh</a>
              <a href={BRAND.github} target="_blank" rel="noopener noreferrer">GitHub</a>
              <a href={BRAND.npm} target="_blank" rel="noopener noreferrer">npm</a>
            </nav>
          </footer>
        </div>
      </div>
    </section>
  );
}
