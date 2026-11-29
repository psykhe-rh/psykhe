"use client";
import { useCallback, useEffect, useState } from "react";
import { api, post, signIn, hasWallet, MOCK_CHAIN, ApiError, short, usd, type Key, type Me } from "@/lib/client";
import { BRAND } from "@/lib/brand";
import s from "../ui.module.css";

export function ConsolePanel() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [keys, setKeys] = useState<Key[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setMe(await api<Me>("/api/me"));
      setKeys((await api<{ keys: Key[] }>("/api/keys")).keys);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setMe(null);
      else setError((e as Error).message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function connect(test: boolean) {
    setBusy(true); setError("");
    try { await signIn(test); await load(); }
    catch (e) { setError((e as Error).message.split("\n")[0]); }
    finally { setBusy(false); }
  }

  if (me === undefined) return <p className={s.muted}>Loading…</p>;

  if (me === null) {
    return (
      <div>
        <p className={s.explain}>Sign in by signing one message with your wallet. No email, no password, no transaction, nothing to pay.</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
          <button className={`${s.btn} ${s.btnInk}`} disabled={busy} onClick={() => connect(false)}>
            {busy ? "Waiting for signature…" : hasWallet() ? "Connect wallet" : "Connect wallet"}
          </button>
          {MOCK_CHAIN && <button className={s.btn} disabled={busy} onClick={() => connect(true)}>Use a test wallet</button>}
        </div>
        {!hasWallet() && !MOCK_CHAIN && <p className={`${s.small} ${s.muted}`} style={{ marginTop: 12 }}>Needs a browser wallet such as MetaMask or Rabby.</p>}
        {error && <p className={s.err}>{error}</p>}
        <div className={s.label}>After you sign in</div>
        <div className={s.card}>
          <div className={s.row}><span>Your own deposit address</span><span className={s.muted}>top up in USDG</span></div>
          <div className={s.row}><span>Every model, not just the free ones</span><span className={s.muted}>paid per call</span></div>
          <div className={s.row}><span>API keys for your apps</span><span className={s.muted}>OpenAI-compatible</span></div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className={s.grid2}>
        <div className={`${s.card} ${s.stat}`}>
          <div className={`${s.small} ${s.muted}`}>Balance</div>
          <div className={`${s.statV} num`}>{usd(me.balance)}</div>
        </div>
        <div className={`${s.card} ${s.stat}`}>
          <div className={`${s.small} ${s.muted}`}>Last 30 days</div>
          <div className={`${s.statV} num`}>{usd(me.last30.spent)}</div>
          <div className={`${s.small} ${s.muted} num`}>{me.last30.calls} calls</div>
        </div>
      </div>

      <div className={s.label}>Top up</div>
      <Deposit me={me} onDone={load} />

      <div className={s.label}>API keys</div>
      <Keys keys={keys} onChange={load} />

      <div className={s.label}>Signed in</div>
      <div className={s.card}>
        <div className={s.row}>
          <span className={`${s.mono}`}>{short(me.address)}</span>
          <button className={s.btn} onClick={async () => { await post("/api/auth/logout", {}); setMe(null); setKeys([]); }}>Sign out</button>
        </div>
      </div>
      {error && <p className={s.err}>{error}</p>}
    </div>
  );
}

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className={s.btn} style={{ height: 30, padding: "0 10px", fontSize: 12.5 }} onClick={async () => { await navigator.clipboard.writeText(text).catch(() => {}); setDone(true); setTimeout(() => setDone(false), 1400); }}>
      {done ? "Copied" : "Copy"}
    </button>
  );
}

function Deposit({ me, onDone }: { me: Me; onDone: () => void }) {
  const [msg, setMsg] = useState("");
  return (
    <div className={s.card}>
      <div className={s.row} style={{ alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <div className={`${s.mono}`} style={{ overflowWrap: "anywhere" }}>{me.depositAddress}</div>
          <div className={`${s.small} ${s.muted}`} style={{ marginTop: 4 }}>
            Send USDG on {BRAND.chain} to this address. It is yours alone and is credited after 20 confirmations, about 2 seconds.
          </div>
        </div>
        <Copy text={me.depositAddress} />
      </div>
      {me.mockChain && (
        <div className={s.row}>
          <span className={`${s.small} ${s.muted}`}>Test chain: add credit without sending anything.</span>
          <button className={s.btn} onClick={async () => { await post("/api/deposits/mock", { token: "USDG", amount: 5 }); setMsg("Added $5.00 of test credit."); onDone(); }}>Add $5</button>
        </div>
      )}
      {msg && <div className={s.row}><span className={s.small} style={{ color: "var(--ok-t)" }}>{msg}</span></div>}
    </div>
  );
}

function Keys({ keys, onChange }: { keys: Key[]; onChange: () => void }) {
  const [name, setName] = useState("");
  const [cap, setCap] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState("");
  const live = keys.filter((k) => !k.revoked);

  async function create(e: React.FormEvent) {
    e.preventDefault(); setError("");
    try {
      const r = await post<{ key: string }>("/api/keys", { name: name || "My key", cap: cap ? Number(cap) : null });
      setFresh(r.key); setName(""); setCap(""); onChange();
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <div>
      <form onSubmit={create} style={{ display: "grid", gridTemplateColumns: "1fr 120px auto", gap: 8 }}>
        <input className={s.input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Key name" aria-label="Key name" maxLength={60} />
        <input className={`${s.input} num`} value={cap} onChange={(e) => setCap(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="Cap, $" aria-label="Spend cap in dollars (optional)" inputMode="decimal" />
        <button className={`${s.btn} ${s.btnInk}`}>Create</button>
      </form>
      {fresh && (
        <div className={s.okMsg}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
            <code className={s.mono} style={{ overflowWrap: "anywhere" }}>{fresh}</code>
            <Copy text={fresh} />
          </div>
          <div className={s.small} style={{ marginTop: 6 }}>Copy it now. It is shown once and only its hash is stored.</div>
        </div>
      )}
      {error && <p className={s.err}>{error}</p>}
      {live.length > 0 && (
        <div className={s.card} style={{ marginTop: 10 }}>
          {live.map((k) => (
            <div key={k.id} className={s.row}>
              <div>
                <div style={{ fontWeight: 600 }}>{k.name}</div>
                <div className={`${s.small} ${s.muted} num`}>
                  <span className={s.mono}>{k.prefix}</span> · spent {usd(k.spent)}{k.cap != null ? ` of ${usd(k.cap)}` : ""}
                </div>
              </div>
              <button className={s.btn} onClick={async () => { await api(`/api/keys/${k.id}`, { method: "DELETE" }); onChange(); }}>Revoke</button>
            </div>
          ))}
        </div>
      )}
      <p className={`${s.small} ${s.muted}`} style={{ marginTop: 10 }}>
        Use a key with any OpenAI client: base URL <span className={s.mono}>{typeof location !== "undefined" ? location.origin : ""}/v1</span>.
      </p>
    </div>
  );
}
