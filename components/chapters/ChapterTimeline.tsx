"use client";
import type { LiveMetadata, PanelId } from "@/types/ui";
import e from "../editorial.module.css";

/** 03 — what reaches the model; the veiled marble on the right: seen, never known. */
export function ChapterTimeline({ meta, onOpen }: { meta: LiveMetadata; onOpen: (id: PanelId) => void }) {
  return (
    <section className={`${e.chapter} ${e.ch3}`} data-chapter="2" aria-labelledby="ch3-title">
      <div className={e.bgRight} aria-hidden="true" />
      <figure className={`${e.dress} ${e.wipe}`}>
        <img decoding="async" src="/art/veiled.webp" width={784} height={2400} alt="The Veiled Woman, marble, Raffaelle Monti, 1854, The Metropolitan Museum of Art" />
      </figure>

      <div className={e.copy}>
        <h2 id="ch3-title" className={e.heading}>
          <span className={e.mask}><span style={{ "--i": 0 } as React.CSSProperties}>Nothing Personal</span></span>
        </h2>
        <p className={`${e.subtitle} ${e.fade}`}>what the model receives, from the first call to the last</p>

        <dl className={`${e.meta} ${e.fade}`}>
          <div>
            <dt><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="1.5" y="3" width="13" height="11.5" rx="1.5" fill="currentColor" /><path d="M1.5 6.5h13" stroke="#14221F" strokeWidth="1.2" /><path d="M5 1.5v3M11 1.5v3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg></dt>
            <dd>Billing rows kept {meta.deletedAfterDays ?? 30} days, then deleted</dd>
          </div>
          <div>
            <dt><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 15s5-4.6 5-8.6A5 5 0 0 0 3 6.4C3 10.4 8 15 8 15z" fill="currentColor" /><circle cx="8" cy="6.5" r="1.8" fill="#14221F" /></svg></dt>
            <dd>{meta.chain} · USDG to a deposit address of your own</dd>
          </div>
        </dl>

        <p className={`${e.body} ${e.bodyWide} ${e.fade}`}>
          Your wallet, IP address and device are stripped before a request leaves us. The host sees one pooled key and your prompt, nothing that points back to you. Prompts and replies are not stored.
        </p>
        <button className={`${e.link} ${e.fade}`} onClick={() => onOpen("privacy")}>See it, live <span aria-hidden="true">→</span></button>
      </div>
      <span className={`${e.sign} ${e.signTwo} ${e.fade}`}>The Veiled Woman, 1854<br />Raffaelle Monti</span>
    </section>
  );
}
