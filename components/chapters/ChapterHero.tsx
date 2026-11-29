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

/** The terminal way in: the CLI command; a click copies it. */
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
    </div>
  );
}
