"use client";
import { useState } from "react";
import type { ModuleCard, PanelId } from "@/types/ui";
import e from "../editorial.module.css";

const KINDS: { kind: "chat" | "image" | "media"; label: string; img: string; alt: string }[] = [
  { kind: "chat", label: "Chat", img: "/art/thumb-scriverius.jpg", alt: "Petrus Scriverius, Frans Hals" },
  { kind: "image", label: "Image", img: "/art/roundel-wheat.jpg", alt: "Wheat Fields, Jacob van Ruisdael" },
  { kind: "media", label: "Video and music", img: "/art/thumb-auctioneer.jpg", alt: "Portrait of a Man, Rembrandt" },
];

/** 02 — gallery on the left, the bust in the middle, the collection on the right. */
export function ChapterModules({ cards, onOpen }: { cards: ModuleCard[]; onOpen: (id: PanelId) => void }) {
  const [sel, setSel] = useState(0);
  const k = KINDS[sel];
  const mine = cards.filter((c) => (k.kind === "media" ? c.kind === "video" || c.kind === "music" : c.kind === k.kind));
  const cheapest = mine.slice().sort((a, b) => a.sortPrice - b.sortPrice)[0];

  return (
    <section className={`${e.chapter} ${e.ch2}`} data-chapter="1" aria-labelledby="ch2-title">
      <div className={e.bgGallery} aria-hidden="true" />
      <p className={`${e.galleryNote} ${e.fade}`}>
        Since the first call, every model has sat behind one key: chat from NVIDIA, image, video and music from kie.ai.
      </p>

      <div className={`${e.copy} ${e.copyRight}`}>
        <h2 id="ch2-title" className={e.heading}>
          <span className={e.mask}><span style={{ "--i": 0 } as React.CSSProperties}>Every Model</span></span>
        </h2>
        <p className={`${e.subtitle} ${e.fade}`}>{cards.length || "…"} models · one key · priced before the call</p>
        <p className={`${e.body} ${e.fade}`}>
          {mine.length ? <>{k.label}: {mine.length} model{mine.length > 1 ? "s" : ""}{cheapest ? <>, from <span className="num">{cheapest.price}</span> on {cheapest.name}</> : null}.</> : "Loading the models…"}
        </p>
        <p className={`${e.body} ${e.fade}`}>
          A call holds its worst-case cost, then settles to what it really used. The rest returns to your balance the moment it finishes.
        </p>

        <div className={`${e.thumbs} ${e.fade}`} role="tablist" aria-label="Kinds of model">
          <button className={e.round} onClick={() => setSel((sel + 2) % 3)} aria-label="Previous kind">‹</button>
          {KINDS.map((x, i) => (
            <button key={x.kind} role="tab" aria-selected={i === sel} className={e.thumbSm} onClick={() => setSel(i)} title={x.label}>
              <img decoding="async" src={x.img} alt={x.alt} />
            </button>
          ))}
          <button className={e.round} onClick={() => setSel((sel + 1) % 3)} aria-label="Next kind">›</button>
        </div>
        <span className={`${e.rule} ${e.fade}`}><i style={{ transform: `translateX(${sel * 100}%)` }} /></span>
        <button className={`${e.link} ${e.fade}`} onClick={() => onOpen("models")}>See every price <span aria-hidden="true">→</span></button>
      </div>
      <span className={`${e.sign} ${e.fade}`} aria-label="Sculpture: Michelangelo, David">Michelangelo</span>
    </section>
  );
}
