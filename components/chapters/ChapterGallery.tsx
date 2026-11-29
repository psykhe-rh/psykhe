"use client";
import { useState } from "react";
import type { GalleryArtifact, PanelId } from "@/types/ui";
import e from "../editorial.module.css";

/** 04 — three ways in, picked from three portraits; Flora on the right behind a sheer of lines. */
export function ChapterGallery({ items, onOpen }: { items: GalleryArtifact[]; onOpen: (id: PanelId) => void }) {
  const [sel, setSel] = useState(1);
  const it = items[sel];
  const pick = (i: number) => setSel((i + items.length) % items.length);

  return (
    <section className={`${e.chapter} ${e.ch4}`} data-chapter="3" aria-labelledby="ch4-title">
      <div className={e.bgFlora} aria-hidden="true" />
      <figure className={`${e.flora} ${e.wipe}`}>
        <img decoding="async" src="/art/flora.jpg" alt="Flora, Rembrandt, The Metropolitan Museum of Art" />
      </figure>
      <svg className={e.sheer} viewBox="0 0 300 900" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: 34 }, (_, i) => {
          const x = 40 + i * 7.5;
          return <path key={i} d={`M${x} -10 C ${x - 60 + i * 2} 260, ${x + 70 - i * 3} 520, ${x - 30 + i * 2.4} 910`} />;
        })}
      </svg>

      <div className={e.copy}>
        <h2 id="ch4-title" className={e.heading}>
          <span className={e.mask}><span style={{ "--i": 0 } as React.CSSProperties}>Three Ways In</span></span>
        </h2>
        <p className={`${e.ivory} ${e.fade}`}>Ask a question, build with a key, or hold the token</p>
        <p className={`${e.body} ${e.fade}`}>Every way starts the same: no account, no form, and nothing about you passed on to a model.</p>
        <p className={`${e.body} ${e.fade}`} key={it.id}><strong>{it.label}.</strong> {it.body}</p>
        <button className={`${e.link} ${e.fade}`} onClick={() => onOpen(it.id)}>{it.cta} <span aria-hidden="true">→</span></button>

        <div className={`${e.thumbs} ${e.thumbsLg} ${e.fade}`} role="tablist" aria-label="Ways to use it">
          <button className={e.round} onClick={() => pick(sel - 1)} aria-label="Previous">‹</button>
          {items.map((x, i) => (
            <button key={x.id} role="tab" aria-selected={i === sel} className={e.thumbLg} onClick={() => pick(i)} title={x.label}>
              <img decoding="async" src={x.img} alt={x.alt} />
            </button>
          ))}
          <button className={e.round} onClick={() => pick(sel + 1)} aria-label="Next">›</button>
        </div>
        <span className={`${e.rule} ${e.ruleLg} ${e.fade}`}><i style={{ transform: `translateX(${sel * 100}%)` }} /></span>
      </div>
      <span className={`${e.sign} ${e.signTwo} ${e.fade}`}>Rembrandt<br />Flora</span>
    </section>
  );
}
