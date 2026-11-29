"use client";
import { useEffect, useRef, useState } from "react";
import { Mark } from "./Logo";
import { BRAND } from "@/lib/brand";
import { SocialLinks } from "./SocialLinks";
import { scene } from "@/lib/bus";
import type { PanelId } from "@/types/ui";
import e from "./editorial.module.css";

const LINKS = [
  { label: "Overview", chapter: 0 },
  { label: "Models", chapter: 1 },
  { label: "Privacy", chapter: 2 },
  { label: "Engine", chapter: 4 },
];
const MENU: { id: PanelId; label: string; note: string }[] = [
  { id: "chat", label: "Chat", note: "Ask any model" },
  { id: "models", label: "Models", note: "Prices and live status" },
  { id: "privacy", label: "Privacy", note: "What the model receives" },
  { id: "token", label: "Token", note: "Contract and holding" },
  { id: "console", label: "Console", note: "Balance, deposits, keys" },
];

/** The dot grid (every panel), three chapter links, and the short margin rule with the slide number. */
export function PersistentChrome({ onChapter, onOpen }: { onChapter: (i: number) => void; onOpen: (id: PanelId) => void }) {
  const [ch, setCh] = useState(0);
  const [menu, setMenu] = useState(false);
  const fill = useRef<HTMLSpanElement>(null);
  const lens = useRef<HTMLSpanElement>(null);
  const links = useRef<HTMLElement>(null);

  // the glass lens slides (with a little overshoot) to the active link; on slide 04 it rests on the last one it knew
  useEffect(() => {
    const place = () => {
      const btns = links.current?.querySelectorAll("button");
      const at = LINKS.findIndex((l) => l.chapter === ch);
      const b = btns?.[at < 0 ? 2 : at] as HTMLButtonElement | undefined;
      if (!b || !lens.current) return;
      lens.current.style.width = `${b.offsetWidth}px`;
      lens.current.style.transform = `translateX(${b.offsetLeft + 4}px)`;
      lens.current.style.opacity = at < 0 ? "0.35" : "1";
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [ch]);

  useEffect(() => {
    let raf = 0, last = -1;
    const tick = () => {
      const p = scene.progress;
      const c = scene.page === 4 ? 4 : Math.min(3, Math.round(p * 3));
      // the rule fills within the current slide
      if (fill.current) fill.current.style.transform = `scaleY(${0.25 + 0.75 * Math.min(1, Math.max(0, (p * 3 - c + 0.5)))})`;
      if (c !== last) { last = c; setCh(c); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = (ev: KeyboardEvent) => { if (ev.key === "Escape") setMenu(false); };
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [menu]);

  return (
    <>
      <header className={e.nav}>
        <button className={e.grid} aria-label="Open the app: chat, models, privacy, token, console" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
          {Array.from({ length: 9 }, (_, i) => <i key={i} />)}
        </button>
        <div className={e.navGlass}>
          <span ref={lens} className={e.lens} aria-hidden="true" />
          <nav ref={links} className={e.links} aria-label="Chapters">
            {LINKS.map((l) => (
              <button key={l.label} aria-current={ch === l.chapter} onClick={() => onChapter(l.chapter)}>{l.label}</button>
            ))}
          </nav>
        </div>
        <SocialLinks className={e.social} />
        <button className={e.brand} onClick={() => onChapter(0)} aria-label={`${BRAND.name}, back to the start`}>
          <span data-brand-mark style={{ display: "inline-flex", transition: "opacity 0.35s ease" }}><Mark size={34} /></span>
          <span>{BRAND.name}</span>
        </button>
      </header>

      {menu && (
        <div className={e.menuWrap} onClick={() => setMenu(false)}>
          <nav className={e.menu} aria-label="App" onClick={(ev) => ev.stopPropagation()}>
            <div className={e.menuHead}><Mark size={22} /><span>Open the app</span></div>
            {MENU.map((m, i) => (
              <button key={m.id} style={{ "--i": i } as React.CSSProperties} onClick={() => { setMenu(false); onOpen(m.id); }}>
                <span>{m.label}</span><small>{m.note}</small>
              </button>
            ))}
          </nav>
        </div>
      )}

      <div className={e.rail} aria-hidden="true">
        <span className={e.railLine}><span ref={fill} className={e.railFill} /></span>
        <span className={`${e.railCount} num`} key={ch}>0{ch + 1}</span>
      </div>
    </>
  );
}
