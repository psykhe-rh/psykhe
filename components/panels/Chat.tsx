"use client";
import { useEffect, useRef, useState } from "react";
import { scene } from "@/lib/bus";
import { BRAND } from "@/lib/brand";
import { api, ApiError, post, streamChat, usd, type ApiModel, type Receipt, modelState, type Status } from "@/lib/client";
import type { Kind, PanelId, Seed } from "@/types/ui";
import { hostOf, loadOwn, streamOwn, type Own, type OwnUsage } from "@/lib/own";
import { OwnSetup } from "./OwnSetup";
import s from "../ui.module.css";
import c from "./chat.module.css";

type Media = { kind: Kind; url: string; mime: string | null };
type Turn = { role: "user" | "assistant"; content: string; receipt?: Receipt | null; free?: boolean; own?: { host: string; model: string; usage: OwnUsage }; thinking?: boolean; error?: string; media?: Media; making?: Kind; charged?: number | null };
type Trial = { left: number; total: number };
type Job = { id: string; status: string; error?: string | null; mime?: string | null; charged?: number | null; content_url?: string | null };

const ext = (mime: string | null) => ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav" } as Record<string, string>)[mime ?? ""] ?? "bin";
const KINDS: { kind: Kind; label: string }[] = [{ kind: "chat", label: "Chat" }, { kind: "image", label: "Image" }, { kind: "video", label: "Video" }, { kind: "music", label: "Music" }];
const MAKING: Record<Kind, string> = { chat: "Thinking", image: "Painting your image", video: "Filming your clip", music: "Writing your song" };
const wait = (ms: number, sig: AbortSignal) => new Promise<void>((ok, no) => { const t = setTimeout(ok, ms); sig.addEventListener("abort", () => { clearTimeout(t); no(new Error("aborted")); }); });

export function ChatPanel({ models, status, seed, onOpen }: { models: ApiModel[]; status?: Status | null; seed?: Seed | null; onOpen: (id: PanelId) => void }) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [balance, setBalance] = useState(0);
  const [trial, setTrial] = useState<Trial | null>(null);
  const [kind, setKind] = useState<Kind>("chat");
  const [model, setModel] = useState("nemotron-3-ultra");
  // where answers come from: Psykhe's models, or your own (a local server or your own key)
  const [source, setSource] = useState<"psykhe" | "own">("psykhe");
  const [own, setOwn] = useState<Own | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const seen = useRef(0);

  const pool = models.filter((m) => m.kind === kind);
  const usable = signedIn ? pool : pool.filter((m) => m.free);
  const open = (k: Kind) => !status || status.models.some((m) => m.kind === k && m.ok);
  const paused = !open(kind);

  useEffect(() => {
    api<{ balance: number }>("/api/me").then((me) => { setSignedIn(true); setBalance(me.balance ?? 0); }).catch(() => setSignedIn(false));
    api<Trial>("/api/trial").then(setTrial).catch(() => {});
    const o = loadOwn();
    if (o) setOwn(o);
    try { if (o && localStorage.getItem("psykhe-source") === "own") setSource("own"); } catch {}
  }, []);
  const switchSource = (v: "psykhe" | "own") => {
    setSource(v); if (v === "own") setKind("chat");
    try { localStorage.setItem("psykhe-source", v); } catch {}
  };
  const mine = source === "own";
  const ownReady = !!own?.model;
  useEffect(() => {
    if (busy) return;
    const ok = usable.filter((m) => modelState(m.id, status) !== "paused");
    if (ok.length && !ok.some((m) => m.id === model)) setModel(ok[0].id);
  }, [usable, model, busy, status]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [turns]);
  useEffect(() => () => { stop.current?.abort(); scene.activity = 0; }, []);

  // a question asked from the hero runs here, with the kind and model picked there
  useEffect(() => {
    if (!seed || seed.n === seen.current || busy) return;
    // deferred a tick so a remount (dev strict mode, panel swap) runs it once, not twice or aborted
    const t = setTimeout(() => {
      seen.current = seed.n;
      setKind(seed.kind); setModel(seed.model);
      if (seed.own) { const o = loadOwn(); if (o) setOwn(o); setSource("own"); }
      else setSource("psykhe");
      if (seed.text.trim()) send(undefined, seed); // an empty seed only picks the model (the catalog's Try)
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  async function send(e?: React.FormEvent, ask?: { kind: Kind; model: string; text: string }) {
    e?.preventDefault();
    const k = ask?.kind ?? kind, mdl = ask?.model ?? model, q = (ask?.text ?? text).trim();
    const viaOwn = ask ? !!(ask as Seed).own : mine;
    const o = viaOwn ? (own ?? loadOwn()) : null;
    if (!q || busy || (viaOwn ? !o?.model : !open(k))) return;
    const history = [...turns.filter((t) => !t.error && !t.media && !t.making).map(({ role, content }) => ({ role, content })), { role: "user", content: q }];
    // on the free prompts (no wallet, or a wallet with no credit yet on a free model) nothing comes off a balance
    const billed = signedIn === true && (balance >= 0.01 || !models.find((m) => m.id === mdl)?.free);
    setTurns((t) => [...t, { role: "user", content: q }, { role: "assistant", content: "", thinking: false, making: k === "chat" ? undefined : k, free: !o && !billed }]);
    if (!ask) setText("");
    setBusy(true);
    scene.activity = 1; // the coin rolls faster while a call is in flight
    const ctrl = new AbortController();
    stop.current = ctrl;
    const patch = (f: (t: Turn) => Turn) => setTurns((all) => [...all.slice(0, -1), f(all[all.length - 1])]);
    try {
      if (o) {
        const usage = await streamOwn(o, history, {
          signal: ctrl.signal,
          onText: (d) => patch((t) => ({ ...t, content: t.content + d, thinking: false })),
          onThinking: () => patch((t) => (t.content ? t : { ...t, thinking: true })),
        });
        patch((t) => (!t.content
          ? { ...t, thinking: false, error: "Your model sent back no text. Try again or pick another model." }
          : { ...t, thinking: false, own: { host: hostOf(o.base), model: o.model, usage } }));
      } else if (k === "chat") {
        const receipt = await streamChat({ model: mdl, messages: history }, {
          signal: ctrl.signal,
          onText: (d) => patch((t) => ({ ...t, content: t.content + d, thinking: false })),
          onThinking: () => patch((t) => (t.content ? t : { ...t, thinking: true })),
        });
        patch((t) => (!receipt && !t.content
          ? { ...t, thinking: false, error: "The model did not answer. Nothing was charged; try again or pick another model." }
          : { ...t, receipt, thinking: false }));
      } else {
        // image, video and music are jobs: start one, then poll until the file is ready
        let j = await post<Job>("/v1/jobs", { model: mdl, prompt: q });
        while (j.status !== "succeeded" && j.status !== "failed") {
          await wait(2500, ctrl.signal);
          j = await api<Job>(`/v1/jobs/${j.id}`, { signal: ctrl.signal });
        }
        if (j.status === "failed" || !j.content_url) throw new ApiError(500, j.error || "The model could not make it. Nothing was charged.");
        // the server hands a file over once, then deletes it: fetch it a single time and keep it in the browser
        const r = await fetch(j.content_url, { signal: ctrl.signal });
        if (!r.ok) throw new ApiError(r.status, "The file was made but could not be fetched. Check your connection and ask again.");
        const url = URL.createObjectURL(await r.blob());
        patch((t) => ({ ...t, making: undefined, media: { kind: k, url, mime: j.mime ?? r.headers.get("content-type") }, charged: j.charged ?? null }));
      }
      api<Trial>("/api/trial").then(setTrial).catch(() => {});
    } catch (err) {
      const msg = ctrl.signal.aborted ? (o ? "Stopped." : k === "chat" ? "Stopped. You pay only for what arrived." : "Stopped watching. If it finishes, the charge still settles.") : err instanceof ApiError || o ? (err as Error).message : "The call did not go through.";
      patch((t) => ({ ...t, thinking: false, making: undefined, error: msg }));
    } finally {
      setBusy(false);
      scene.activity = 0;
      stop.current = null;
    }
  }

  return (
    <div className={c.wrap}>
      <div className={c.sources} role="tablist" aria-label="Where answers come from">
        <button role="tab" aria-selected={!mine} disabled={busy} onClick={() => switchSource("psykhe")}>Psykhe models</button>
        <button role="tab" aria-selected={mine} disabled={busy} onClick={() => switchSource("own")}>Your own AI</button>
      </div>
      {mine && <OwnSetup own={own} onChange={setOwn} busy={busy} />}
      {!mine && <>
      <div className={c.kinds} role="tablist" aria-label="What to make">
        {KINDS.map((x) => (
          <button key={x.kind} role="tab" aria-selected={kind === x.kind} data-paused={open(x.kind) ? undefined : ""} disabled={busy} onClick={() => setKind(x.kind)}>{x.label}</button>
        ))}
      </div>
      <div className={c.bar}>
        <label className={c.pick}>
          <span className={s.muted}>Model</span>
          <select value={model} onChange={(e) => setModel(e.target.value)} disabled={busy} aria-label="Model">
            {usable.map((m) => {
              const st = modelState(m.id, status);
              return <option key={m.id} value={m.id} disabled={st === "paused"}>{m.id}{m.free ? " · free" : ""}{st === "paused" ? " · paused" : st === "slow" ? " · slow lately" : ""}</option>;
            })}
          </select>
        </label>
        <span className={`${s.small} ${s.muted} num`}>
          {/* a wallet with no credit yet still uses the free prompts on free models */}
          {signedIn && (balance >= 0.01 || !models.find((m) => m.id === model)?.free)
            ? "Billed to your balance"
            : trial ? `${trial.left} of ${trial.total} free prompts left` : ""}
        </span>
      </div>
      {paused && <p className={`${s.small} ${s.muted}`} style={{ margin: "0 0 6px" }}>{KINDS.find((k) => k.kind === kind)!.label} is paused right now, nothing can be charged for it. Chat is open.</p>}
      {signedIn === false && !usable.length && !paused && (
        <p className={`${s.small} ${s.muted}`} style={{ margin: "0 0 6px" }}>
          {KINDS.find((k) => k.kind === kind)!.label} has no free model. <button className={c.inline} onClick={() => onOpen("console")}>Connect a wallet</button> to use it.
        </p>
      )}
      {signedIn === false && !!usable.length && (
        <p className={`${s.small} ${s.muted}`} style={{ margin: "0 0 6px" }}>
          Free prompts use the models marked free. <button className={c.inline} onClick={() => onOpen("console")}>Connect a wallet</button> for every model.
        </p>
      )}
      </>}

      <div className={c.log} aria-live="polite">
        {!turns.length && (
          <div className={c.empty}>
            <p>{mine
              ? ownReady ? `Ask anything. ${own!.model} answers from ${hostOf(own!.base)}; nothing goes through Psykhe.` : "Connect your own model above: one running on this computer, or your own key."
              : "Ask anything. The model gets your words and settings, never your wallet, IP or device."}</p>
            <div className={c.ideas}>
              {["Explain gas fees in two sentences", "Write a regex for ISO dates", "Three names for a lantern shop"].map((q) => (
                <button key={q} onClick={() => setText(q)}>{q}</button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={t.role === "user" ? c.user : c.bot}>
            {t.making ? <span className={c.thinking}>{MAKING[t.making]}</span>
              : t.media ? (
                t.media.kind === "image" ? <img className={c.media} src={t.media.url} alt={turns[i - 1]?.content || "Generated image"} />
                : t.media.kind === "video" ? <video className={c.media} src={t.media.url} controls playsInline />
                : <audio className={c.audio} src={t.media.url} controls />
              )
              : t.thinking && !t.content ? <span className={c.thinking}>Thinking</span> : t.content ? <p>{t.content}</p> : null}
            {t.media && (
              <div className={`${c.receipt} num`}>
                {t.free ? <span>free prompt</span> : t.charged != null && <span>charged {usd(t.charged)}</span>}
                <a href={t.media.url} download={`${BRAND.slug}-${t.media.kind}.${ext(t.media.mime)}`}>Save</a>
                <span>wallet, IP, device removed</span>
              </div>
            )}
            {t.error && <p className={s.err}>{t.error}</p>}
            {t.own && (
              <div className={`${c.receipt} num`}>
                {t.own.usage && <span>{t.own.usage.tokens_in + t.own.usage.tokens_out} tokens</span>}
                <span>{t.own.model} on {t.own.host}</span>
                <span>your own AI · not billed</span>
              </div>
            )}
            {t.receipt && (
              <div className={`${c.receipt} num`}>
                <span>{t.receipt.tokens_in + t.receipt.tokens_out} tokens</span>
                <span>{t.free ? "free prompt" : `charged ${usd(t.receipt.charged)}`}</span>
                <span>wallet, IP, device removed</span>
              </div>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>

      <form className={c.compose} onSubmit={send}>
        <textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder={kind === "chat" ? "Ask anything" : `Describe the ${kind === "music" ? "song" : kind}`} aria-label="Message"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) send(e); }}
        />
        {busy
          ? <button type="button" className={s.btn} onClick={() => stop.current?.abort()}>Stop</button>
          : <button className={`${s.btn} ${s.btnInk}`} disabled={!text.trim() || (mine ? !ownReady : !usable.length || paused)}>Send</button>}
      </form>
    </div>
  );
}
