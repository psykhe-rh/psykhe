"use client";
import { useEffect, useState } from "react";
import { PRESETS, hostOf, isLocal, listOwnModels, saveOwn, trimBase, type Own } from "@/lib/own";
import s from "../ui.module.css";
import c from "./chat.module.css";

/** Where your own model lives: a preset, its address, an optional key, then the model to talk to. */
export function OwnSetup({ own, onChange, busy }: { own: Own | null; onChange: (o: Own | null) => void; busy: boolean }) {
  const [preset, setPreset] = useState(own?.preset ?? "ollama");
  const [base, setBase] = useState(own?.base ?? PRESETS[0].base);
  const [key, setKey] = useState(own?.key ?? "");
  const [models, setModels] = useState<string[]>(own?.model ? [own.model] : []);
  const [model, setModel] = useState(own?.model ?? "");
  const [state, setState] = useState<"idle" | "checking" | "ok" | "err">(own?.model ? "ok" : "idle");
  const [msg, setMsg] = useState("");
  const [origin, setOrigin] = useState("https://psykherh.xyz");
  useEffect(() => { setOrigin(location.origin); }, []);

  const p = PRESETS.find((x) => x.id === preset) ?? PRESETS[PRESETS.length - 1];
  const local = isLocal(base);

  function pick(id: string) {
    const np = PRESETS.find((x) => x.id === id)!;
    setPreset(id); setBase(np.base); setModels([]); setModel(""); setState("idle"); setMsg("");
    if (np.local) setKey("");
  }

  async function connect(e?: React.FormEvent) {
    e?.preventDefault();
    const b = trimBase(base);
    if (!/^https?:\/\//.test(b)) { setState("err"); setMsg("The address starts with http:// or https://"); return; }
    setState("checking"); setMsg("");
    try {
      const ids = await listOwnModels(b, key);
      if (!ids.length) throw new Error(local ? "Connected, but no models are installed yet. Pull one first (for Ollama: ollama pull qwen2.5:3b)." : "Connected, but the server lists no models.");
      setModels(ids);
      const m = ids.includes(model) ? model : ids[0];
      setModel(m); setState("ok"); setMsg(`${ids.length} model${ids.length > 1 ? "s" : ""} on ${hostOf(b)}`);
      const o = { preset, base: b, key, model: m }; saveOwn(o); onChange(o);
    } catch (err) {
      setState("err"); setMsg((err as Error).message);
    }
  }

  function choose(m: string) {
    setModel(m);
    const o = { preset, base: trimBase(base), key, model: m }; saveOwn(o); onChange(o);
  }

  function forget() {
    saveOwn(null); onChange(null); setKey(""); setModels([]); setModel(""); setState("idle"); setMsg("");
  }

  return (
    <div className={c.own}>
      <form className={c.ownGrid} onSubmit={connect}>
        <label>
          <span className={s.muted}>Source</span>
          <select value={preset} onChange={(e) => pick(e.target.value)} disabled={busy}>
            {PRESETS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        <label>
          <span className={s.muted}>Address</span>
          <input className={s.input} value={base} onChange={(e) => { setBase(e.target.value); setState("idle"); }} placeholder="https://…/v1" spellCheck={false} autoComplete="off" disabled={busy} />
        </label>
        {!p.local && (
          <label>
            <span className={s.muted}>Your key</span>
            <input className={s.input} type="password" value={key} onChange={(e) => { setKey(e.target.value); setState("idle"); }} placeholder={p.keyHint ?? "optional"} autoComplete="off" spellCheck={false} disabled={busy} />
          </label>
        )}
        <div className={c.ownRow}>
          {state === "ok" && models.length > 0 ? (
            <label className={c.pick}>
              <span className={s.muted}>Model</span>
              <select value={model} onChange={(e) => choose(e.target.value)} disabled={busy} aria-label="Your model">
                {models.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
          ) : <span />}
          <span className={c.ownBtns}>
            {own && <button type="button" className={s.btn} onClick={forget} disabled={busy}>Forget</button>}
            <button className={`${s.btn} ${state === "ok" ? "" : s.btnInk}`} disabled={busy || state === "checking" || !base.trim()}>{state === "checking" ? "Connecting…" : state === "ok" ? "Refresh" : "Connect"}</button>
          </span>
        </div>
      </form>

      {msg && <p className={`${s.small} ${state === "err" ? c.ownErr : s.muted}`}>{state === "ok" ? "● " : ""}{msg}</p>}
      <p className={`${s.small} ${s.muted}`}>
        {local ? "Runs on your computer. " : ""}Calls go straight from this browser to {hostOf(base) || "your server"}. They never pass through Psykhe, and nothing is billed here.{!p.local && key ? " Your key stays in this browser only." : ""}
      </p>

      {(local || state === "err") && (
        <details className={c.steps} open={state === "err" && local}>
          <summary>Allow this site on your local server</summary>
          <p className={c.stepsNote}>Your browser may ask to let this site reach apps on this device. Choose Allow: that is how it talks to your local model.</p>
          {preset === "lmstudio" ? (
            <ol>
              <li>Open LM Studio → Developer → start the server.</li>
              <li>In Server settings, turn on <b>Enable CORS</b>.</li>
              <li>Load a model, then press Connect here.</li>
            </ol>
          ) : (
            <ol>
              <li>Ollama app on a Mac: run this once in Terminal, then quit and reopen Ollama.
                <code>launchctl setenv OLLAMA_ORIGINS &quot;{origin}&quot;</code></li>
              <li>Ollama from a terminal (any system):
                <code>OLLAMA_ORIGINS=&quot;{origin}&quot; ollama serve</code></li>
              <li>No model yet? <code>ollama pull qwen2.5:3b</code></li>
            </ol>
          )}
        </details>
      )}
    </div>
  );
}
