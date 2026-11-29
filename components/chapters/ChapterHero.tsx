"use client";
import { useEffect, useRef, useState } from "react";
import { BRAND } from "@/lib/brand";
import { scene } from "@/lib/bus";
import { usd, type ApiModel, type Status } from "@/lib/client";
import { HeroAsk } from "./HeroAsk";
import type { HeroMetrics, PanelId, Seed } from "@/types/ui";
import e from "../editorial.module.css";

/** 01 — the name, one line on what it is, the ask bar, two live figures in glass, the pair of marbles on the right. */
export function ChapterHero({ metrics, models, status, onAsk, onOpen }: { metrics: HeroMetrics; models: ApiModel[]; status: Status | null; onAsk: (s: Seed) => void; onOpen: (id: PanelId) => void }) {
  const fig = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // depth: the marble leans a little with the pointer, then drifts back and fades as 02 arrives
    let raf = 0, x = 0, y = 0;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tick = () => {
      x += ((reduce ? 0 : scene.mx) - x) * 0.05;
      y += ((reduce ? 0 : scene.my) - y) * 0.05;
      const out = Math.min(1, Math.max(0, (scene.progress - 0.02) / 0.26));
      const el = fig.current;
      if (el) {
        el.style.transform = `translate3d(${-x * 14 + out * 90}px, ${-y * 8 - out * 30}px, 0) rotateY(${x * 3 - out * 10}deg) rotateX(${y * -2}deg) scale(${1 - out * 0.08})`;
        el.style.opacity = String(1 - Math.min(1, Math.max(0, (scene.progress - 0.1) / 0.18)));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <section className={`${e.chapter} ${e.ch1}`} data-chapter="0" aria-labelledby="ch1-title">
      <div className={e.bgHero} aria-hidden="true" />

      <div className={e.copy}>
        <h1 id="ch1-title" className={e.display}>
          <span className={e.mask}><span className={e.upper} style={{ "--i": 0 } as React.CSSProperties}>Anonymized AI</span></span>
          <span className={e.mask}><span className={e.main} style={{ "--i": 1 } as React.CSSProperties}>{BRAND.name}</span></span>
        </h1>
        <p className={`${e.lede} ${e.fade}`}>
          Every major model on one key, paid per call. Your wallet, IP and device never reach the model.
        </p>
        <HeroAsk models={models} status={status} onAsk={onAsk} onOpen={onOpen} />
        <HeroDev />
      </div>

      <div className={e.statueWrap} aria-hidden="false">
        <div ref={fig} className={e.statue}>
          <img decoding="async" src="/art/cupid-psyche.webp" alt="Cupid and Psyche, marble, State Hermitage Museum" width={1612} height={2500} />
        </div>
      </div>

      {/* the copper sweep crosses in front of the marble, as in the reference */}
      <svg className={e.sweep} viewBox="0 0 1440 900" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="copper" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#C9925F" stopOpacity="0" />
            <stop offset=".18" stopColor="#D9A577" />
            <stop offset=".62" stopColor="#E7BE94" />
            <stop offset="1" stopColor="#C9925F" stopOpacity=".7" />
          </linearGradient>
        </defs>
        <path d="M-20 880 C 260 860, 520 780, 760 735 S 1180 640, 1460 520" fill="none" stroke="url(#copper)" strokeWidth="2.2" pathLength={1} />
      </svg>

      <figure className={`${e.roundel} ${e.roundelA} ${e.fade}`}>
        <img decoding="async" src="/art/roundel-wheat.jpg" alt="Wheat Fields, Jacob van Ruisdael" width={110} height={110} />
        <figcaption>Ruisdael</figcaption>
      </figure>
      <figure className={`${e.roundel} ${e.roundelB} ${e.fade}`}>
        <img decoding="async" src="/art/roundel-titus.jpg" alt="Rembrandt's Son Titus, Rembrandt" width={110} height={110} />
        <figcaption>Rembrandt</figcaption>
      </figure>

      <button className={`${e.pill} ${e.pillA} ${e.fade}`} onClick={() => onOpen("models")}>
        <strong className="num">{metrics.answering == null ? "…" : `${metrics.answering} models`}</strong>
        <span>answering right now</span>
      </button>
      <button className={`${e.pill} ${e.pillB} ${e.fade}`} onClick={() => onOpen("models")}>
        <strong className="num">{metrics.cheapestPer1M == null ? "…" : usd(metrics.cheapestPer1M)}</strong>
        <span>per 1M tokens, cheapest chat</span>
      </button>

      <span className={`${e.sign} ${e.fade}`} aria-label="Sculpture: Cupid and Psyche, State Hermitage Museum">Cupid &amp; Psyche</span>
    </section>
  );
}

/** The terminal way in: the CLI command (click copies it), the package on npm and the source on GitHub. */
function HeroDev() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(BRAND.cli); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch {}
  };
  return (
    <div className={`${e.dev} ${e.fade}`}>
      <button type="button" className={e.devCmd} onClick={copy} aria-label={`Copy ${BRAND.cli}`}>
        <span aria-hidden="true" className={e.devPrompt}>$</span>
        <code>{BRAND.cli}</code>
        <span className={e.devCopy} aria-live="polite">{copied ? "copied" : "copy"}</span>
      </button>
      <a className={e.devLink} href={BRAND.npm} target="_blank" rel="noopener noreferrer">
        <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M2 6h20v11h-10v1.6H7.6V17H2V6Zm1.6 9.4h2.6V9.2h1.6v6.2h1.4V7.6H3.6v7.8Zm6.6-7.8v9.4h2.8v-1.6h2.6V7.6h-5.4Zm2.8 1.6h1.4v4.6h-1.4V9.2Zm4.2-1.6v7.8h2.6V9.2h1.4v6.2h1.4V9.2h1.2v6.2h.8V7.6h-7.4Z"/></svg>
        npm
      </a>
      <a className={e.devLink} href={BRAND.github} target="_blank" rel="noopener noreferrer">
        <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1.8a10.2 10.2 0 0 0-3.2 19.9c.5.1.7-.2.7-.5v-1.8c-2.9.6-3.5-1.2-3.5-1.2-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.6 1.1 1.6 1.1.9 1.6 2.4 1.1 3 .8.1-.7.4-1.1.7-1.4-2.3-.3-4.7-1.1-4.7-5 0-1.1.4-2 1.1-2.7-.1-.3-.5-1.3.1-2.7 0 0 .9-.3 2.8 1a9.6 9.6 0 0 1 5.1 0c1.9-1.3 2.8-1 2.8-1 .6 1.4.2 2.4.1 2.7.7.7 1.1 1.6 1.1 2.7 0 3.9-2.4 4.7-4.7 5 .4.3.7 1 .7 1.9v2.8c0 .3.2.6.7.5A10.2 10.2 0 0 0 12 1.8Z"/></svg>
        GitHub
      </a>
      <a className={e.devLink} href={BRAND.x} target="_blank" rel="noopener noreferrer" aria-label="Psykhe on X">
        <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.8 2.5h3.3l-7.2 8.2 8.5 10.8h-6.6l-5.2-6.6-5.9 6.6H1.4l7.7-8.8L1 2.5h6.8l4.7 6.1 5.3-6.1Zm-1.2 17.1h1.8L6.6 4.3H4.6l12 15.3Z"/></svg>
        @psykhe_rh
      </a>
    </div>
  );
}
