"use client";
import { useEffect, useMemo, useState } from "react";
import { api, usd, type ApiModel, modelState, type Status } from "@/lib/client";
import { hostOf, loadOwn, type Own } from "@/lib/own";
import type { Kind, PanelId, Seed } from "@/types/ui";
import e from "../editorial.module.css";

const KINDS: { kind: Kind; label: string; hint: string }[] = [
  { kind: "chat", label: "Chat", hint: "Ask anything" },
  { kind: "image", label: "Image", hint: "Describe an image" },
  { kind: "video", label: "Video", hint: "Describe a short clip" },
  { kind: "music", label: "Music", hint: "Describe a song" },
];

function price(m?: ApiModel) {
  if (!m) return "";
  if (m.free) return "free to try";
  if ("input_per_1m" in m.pricing) return `${usd(m.pricing.input_per_1m)} / 1M in`;
  return `${usd(m.pricing.usd)} / ${m.pricing.per}`;
}

/** The ask bar on 01: pick a kind and a model, type, send. The answer opens in the chat panel. */
export function HeroAsk({ models, status, onAsk, onOpen }: { models: ApiModel[]; status: Status | null; onAsk: (s: Seed) => void; onOpen: (id: PanelId) => void }) {
  const [kind, setKind] = useState<Kind>("chat");
  const [model, setModel] = useState("");
  const [text, setText] = useState("");
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  const [own, setOwn] = useState<Own | null>(null);
  useEffect(() => { api("/api/me").then(() => setSignedIn(true)).catch(() => setSignedIn(false)); setOwn(loadOwn()); }, []);
  // "own" = the model you connected yourself (local or your own key); it answers chat only
  const mine = model === "own";

  // signed out: the free models only, the same list the chat panel offers
  const usable = useMemo(() => {
    const pool = models.filter((m) => m.kind === kind);
    const list = signedIn ? pool : pool.filter((m) => m.free);
    return list.length ? list : pool; // shown so the price is visible; sending needs a wallet (below)
  }, [models, kind, signedIn]);
  // never rest on a paused model
  useEffect(() => {
    if (model === "own" && kind === "chat" && own?.model) return;
    const ok = usable.filter((m) => modelState(m.id, status) !== "paused");
    if (ok.length && !ok.some((m) => m.id === model)) setModel(ok[0].id);
  }, [usable, model, status, kind, own]);
  const cur = usable.find((m) => m.id === model);
  // a kind is open when at least one of its models answered the last health check
  const open = (k: Kind) => !status || status.models.some((m) => m.kind === k && m.ok);
  const paused = !mine && !open(kind);
  // signed out and no free model of this kind: the wallet is the way in
  const needsWallet = !mine && signedIn === false && !models.some((m) => m.kind === kind && m.free);
  const idx = KINDS.findIndex((k) => k.kind === kind);

  function send(ev?: React.FormEvent) {
    ev?.preventDefault();
    const q = text.trim();
    if (!q || !model || paused) return;
    if (needsWallet) { onOpen("console"); return; }
    onAsk(mine ? { kind: "chat", model: "", text: q, n: Date.now(), own: true } : { kind, model, text: q, n: Date.now() });
    setText("");
  }

  return (
    <form className={`${e.ask} ${e.fade}`} onSubmit={send} aria-label="Ask a model">
      <div className={e.askKinds} role="tablist" aria-label="What to make">
        {KINDS.map((k) => (
          <button key={k.kind} type="button" role="tab" aria-selected={kind === k.kind} data-paused={open(k.kind) ? undefined : ""} onClick={() => setKind(k.kind)}>{k.label}</button>
        ))}
      </div>

      <div className={e.askField}>
        <input
          value={text} onChange={(ev) => setText(ev.target.value)} placeholder={KINDS[idx].hint}
          aria-label={KINDS[idx].hint} autoComplete="off" spellCheck={false}
        />
        <button className={e.askSend} disabled={!text.trim() || !model || paused} aria-label="Send">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </div>

      <div className={e.askMeta}>
        <label className={e.askModel}>
          <span className="sr-only">Model</span>
          <select value={model} aria-label="Model" onChange={(ev) => {
            const v = ev.target.value;
            // not connected yet: open the chat panel on "Your own AI" to set it up
            if (v === "own-setup") { onAsk({ kind: "chat", model: "", text: "", n: Date.now(), own: true }); return; }
            setModel(v);
          }}>
            {usable.map((m) => {
              const st = modelState(m.id, status);
              return <option key={m.id} value={m.id} disabled={st === "paused"}>{m.id}{st === "paused" ? " · paused" : st === "slow" ? " · slow lately" : ""}</option>;
            })}
            {kind === "chat" && (own?.model
              ? <option value="own">{own.model} · your own</option>
              : <option value="own-setup">Your own AI…</option>)}
          </select>
        </label>
        {paused
          ? <span className={e.askPaused}>{KINDS[idx].label} is paused right now. Chat is open.</span>
          : needsWallet
          ? <>
            <span className="num">{price(cur)}</span>
            <button type="button" className={e.askWallet} onClick={() => onOpen("console")}>Connect a wallet to make {kind === "music" ? "music" : "video"}</button>
          </>
          : mine && own
          ? <>
            <span>on {hostOf(own.base)}</span>
            <span>not billed</span>
          </>
          : <>
            <span className="num">{price(cur)}</span>
            <span title="Removed before the call reaches the model; prompts are not stored">wallet, IP &amp; device removed</span>
          </>}
        <button type="button" className={e.askKey} onClick={() => onOpen("console")}>API key <span aria-hidden="true">→</span></button>
      </div>
    </form>
  );
}
