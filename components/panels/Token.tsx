"use client";
import { useEffect, useState } from "react";
import { api, short } from "@/lib/client";
import { BRAND } from "@/lib/brand";
import s from "../ui.module.css";

type Contract = { contract: string | null; ticker: string; supply: string; holderCredit: boolean };

export function TokenPanel() {
  const [c, setC] = useState<Contract | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { api<Contract>("/api/contract").then(setC).catch(() => {}); }, []);

  return (
    <div>
      <div className={s.card}>
        <div className={s.row}><span className={s.muted}>Ticker</span><strong>{c?.ticker ?? BRAND.ticker}</strong></div>
        <div className={s.row}><span className={s.muted}>Chain</span><span>{BRAND.chain}</span></div>
        <div className={s.row}><span className={s.muted}>Supply</span><span className="num">{c?.supply ?? BRAND.initialSupply}</span></div>
        <div className={s.row}>
          <span className={s.muted}>Contract</span>
          {c?.contract ? (
            <button className={s.btn} style={{ height: 30, fontSize: 12.5 }} onClick={async () => { await navigator.clipboard.writeText(c.contract!).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>
              <span className={s.mono}>{short(c.contract)}</span> · {copied ? "Copied" : "Copy"}
            </button>
          ) : <span className={s.muted}>posted here at launch</span>}
        </div>
      </div>

      <div className={s.label}>What it does</div>
      <div className={s.card}>
        <div className={s.row} style={{ alignItems: "flex-start", flexDirection: "column", gap: 4 }}>
          <strong style={{ fontSize: 14 }}>Holder Credit, every hour {c && <span className={s.tag} style={{ marginLeft: 6 }}>{c.holderCredit ? "on" : "starts after launch"}</span>}</strong>
          <span className={`${s.small} ${s.muted}`} style={{ lineHeight: 1.55 }}>
            A pool of model credit is shared each hour between wallets holding about ${BRAND.holderMinUsd} of {BRAND.ticker} or more, in step with each balance. It lands in your balance with nothing to claim. Credit is for models only and cannot be withdrawn.
          </span>
        </div>
        <div className={s.row} style={{ alignItems: "flex-start", flexDirection: "column", gap: 4 }}>
          <strong style={{ fontSize: 14 }}>Pay with {BRAND.ticker}</strong>
          <span className={`${s.small} ${s.muted}`} style={{ lineHeight: 1.55 }}>
            A top-up in {BRAND.ticker} is credited at its market value when it arrives: $1 of {BRAND.ticker} adds $1 of credit. Large top-ups are checked by hand first.
          </span>
        </div>
      </div>
      <p className={`${s.small} ${s.muted}`} style={{ marginTop: 12 }}>Nothing here promises a price, a return or a profit.</p>
    </div>
  );
}
