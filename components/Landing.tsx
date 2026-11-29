"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { scene, pulse } from "@/lib/bus";
import { api, priceLine, type ApiModel, type Status } from "@/lib/client";
import { BRAND } from "@/lib/brand";
import type { GalleryArtifact, HeroMetrics, LiveMetadata, ModuleCard, PanelId, Seed } from "@/types/ui";
import { PersistentChrome } from "./PersistentChrome";
import { ChapterHero } from "./chapters/ChapterHero";
import { ChapterModules } from "./chapters/ChapterModules";
import { ChapterTimeline } from "./chapters/ChapterTimeline";
import { ChapterEngine } from "./chapters/ChapterEngine";
import { ChapterGallery } from "./chapters/ChapterGallery";
import { ModelsPanel } from "./panels/Models";
import { ChatPanel } from "./panels/Chat";
import { ConsolePanel } from "./panels/Console";
import { PrivacyPanel } from "./panels/Privacy";
import { TokenPanel } from "./panels/Token";
import s from "./ui.module.css";
import e from "./editorial.module.css";

const SculptureCanvas = dynamic(() => import("./stage/SculptureCanvas"), { ssr: false });

const PANELS: Record<PanelId, { title: string; note: string }> = {
  chat: { title: "Chat", note: "Ask any model. Each reply shows what it cost." },
  models: { title: "Models", note: "Every model on one key, priced before you call it." },
  privacy: { title: "Privacy", note: "What reaches us, and what reaches the model." },
  token: { title: "Token", note: "The contract, and what holding it does." },
  console: { title: "Console", note: "Your balance, deposits and API keys." },
};
const ORDER: PanelId[] = ["chat", "models", "privacy", "token", "console"];
const isPanel = (h: string): h is PanelId => h in PANELS;
const HOSTS: Record<string, string> = { nvidia: "Nvidia", kie: "kie.ai" };

const GALLERY: GalleryArtifact[] = [
  { id: "chat", label: "Ask", img: "/art/thumb-scriverius.jpg", alt: "Petrus Scriverius, Frans Hals", body: "Pick a model and ask. The reply streams in with a receipt under it: tokens used and the exact charge.", cta: "Open chat" },
  { id: "console", label: "Build", img: "/art/thumb-hals.jpg", alt: "Frans Hals, self-portrait", body: "Sign in with your wallet, deposit USDG and make a key. Any OpenAI-compatible client works with one changed URL.", cta: "Open console" },
  { id: "token", label: "Hold", img: "/art/thumb-auctioneer.jpg", alt: "Portrait of a Man, Rembrandt", body: `${BRAND.ticker} lives on ${BRAND.chain}. See the contract, the supply, and what holding it is planned to do.`, cta: "Open token" },
];

export default function Landing() {
  const [open, setOpen] = useState<PanelId | null>(null);
  const [shown, setShown] = useState<PanelId>("chat");
  const [seed, setSeed] = useState<Seed | null>(null);
  const [swapKey, setSwapKey] = useState(0);
  const [models, setModels] = useState<ApiModel[]>([]);
  const [status, setStatus] = useState<Status | null>(null);
  const lenis = useRef<Lenis | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const go = useCallback((id: PanelId | null) => {
    setOpen((cur) => {
      if (id && cur && id !== cur) setSwapKey((k) => k + 1);
      return id;
    });
    if (id) { setShown(id); pulse(); }
    history.replaceState(null, "", id ? `#${id}` : location.pathname + location.search);
  }, []);

  // deep links (#chat), back/forward, Esc
  useEffect(() => {
    const read = () => { const h = location.hash.slice(1); go(isPanel(h) ? h : null); };
    read();
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") go(null); };
    addEventListener("hashchange", read);
    addEventListener("keydown", onKey);
    return () => { removeEventListener("hashchange", read); removeEventListener("keydown", onKey); };
  }, [go]);

  // engine data
  useEffect(() => {
    api<{ data: ApiModel[] }>("/v1/models").then((r) => setModels(r.data)).catch(() => {});
    const load = () => api<Status>("/api/status").then(setStatus).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, []);

  // Desktop: one slide at a time, moved by a morphing card transition (wheel, swipe, keys, links).
  // Phones and reduced motion: plain inertial scroll.
  const pager = useRef<{ on: boolean; i: number; busy: boolean; go: (j: number) => void } | null>(null);
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wide = matchMedia("(min-width: 861px)").matches;
    const rootEl = root.current!;
    const main = rootEl.querySelector("main")!;
    const secs = Array.from(main.querySelectorAll<HTMLElement>(":scope > section"));
    const slides = secs.length - 1; // the four slides; the last section is the engine page
    const onMove = (ev: PointerEvent) => {
      scene.mx = (ev.clientX / innerWidth) * 2 - 1; scene.my = (ev.clientY / innerHeight) * 2 - 1;
      rootEl.style.setProperty("--px", `${ev.clientX}px`); rootEl.style.setProperty("--py", `${ev.clientY}px`);
    };
    addEventListener("pointermove", onMove, { passive: true });

    if (!wide || reduce) {
      const l = new Lenis({ lerp: reduce ? 1 : 0.085, smoothWheel: !reduce });
      lenis.current = l;
      l.on("scroll", ScrollTrigger.update);
      const tick = (t: number) => l.raf(t * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
      const st = ScrollTrigger.create({ trigger: main, start: "top top", endTrigger: secs[slides - 1], end: "bottom bottom", onUpdate: (self) => { scene.progress = self.progress; } });
      const eng = ScrollTrigger.create({ trigger: secs[slides], start: "top 60%", onToggle: (self) => { scene.page = self.isActive ? slides : Math.round(scene.progress * (slides - 1)); } });
      const reveals = secs.map((sec, i) =>
        ScrollTrigger.create({ trigger: sec, start: i === 0 ? "top bottom" : "top 62%", onEnter: () => sec.setAttribute("data-in", "true"), onEnterBack: () => sec.setAttribute("data-in", "true") }),
      );
      return () => { st.kill(); eng.kill(); reveals.forEach((r) => r.kill()); gsap.ticker.remove(tick); removeEventListener("pointermove", onMove); l.destroy(); };
    }

    rootEl.setAttribute("data-pager", "on");
    const edge = rootEl.querySelector<HTMLElement>("[data-edge]")!;
    const last = secs.length - 1;
    const state = { on: true, i: 0, busy: false, go: (_j: number) => {} };
    pager.current = state;
    secs.forEach((sec, k) => { gsap.set(sec, { autoAlpha: k === 0 ? 1 : 0, zIndex: k === 0 ? 2 : 1 }); });
    secs[0].setAttribute("data-in", "true");
    const prog = { v: 0 };
    let tl: gsap.core.Timeline | null = null;

    state.go = (j: number) => {
      j = Math.max(0, Math.min(last, j));
      if (j === state.i || state.busy) return;
      const from = secs[state.i], to = secs[j], dir = j > state.i ? 1 : -1;
      state.busy = true;
      tl?.kill();
      gsap.set(to, { autoAlpha: 1, zIndex: 3 });
      gsap.set(from, { zIndex: 2 });
      to.removeAttribute("data-in");
      const D = 1.15, EASE = "expo.inOut";
      tl = gsap.timeline({
        defaults: { duration: D, ease: EASE },
        onComplete: () => {
          gsap.set(from, { autoAlpha: 0, zIndex: 1, clearProps: "clipPath,transform,opacity" });
          from.removeAttribute("data-in");
          gsap.set(to, { zIndex: 2, clearProps: "clipPath,transform" });
          state.i = j;
          setTimeout(() => { state.busy = false; }, 120);
        },
      });
      // the next slide arrives as a rounded glass card that opens to full bleed
      tl.fromTo(to,
        { clipPath: dir > 0 ? "inset(100% 3% 0% 3% round 44px)" : "inset(0% 3% 100% 3% round 44px)" },
        { clipPath: "inset(0% 0% 0% 0% round 0px)" }, 0);
      tl.fromTo(to, { yPercent: dir * 8 }, { yPercent: 0 }, 0);
      // the current one recedes into the stack
      tl.to(from, { scale: 0.9, yPercent: -dir * 4, opacity: 0.35, clipPath: "inset(3% 4% 3% 4% round 36px)" }, 0);
      // a line of light rides the opening edge
      tl.fromTo(edge, { yPercent: dir > 0 ? 100 : 0, opacity: 0 }, { yPercent: dir > 0 ? 0 : 100, keyframes: { opacity: [0, 1, 1, 0] } }, 0);
      tl.to(prog, { v: Math.min(j, slides - 1) / (slides - 1), onUpdate: () => { scene.progress = prog.v; } }, 0);
      scene.page = j;
      tl.call(() => to.setAttribute("data-in", "true"), [], D * 0.42);
    };

    const scroller = secs[last].querySelector<HTMLElement>("[data-engine-scroll]")!;
    const inner = new Lenis({ wrapper: scroller, content: scroller.firstElementChild as HTMLElement, lerp: 0.09 });
    lenis.current = inner;
    const innerTick = (t: number) => inner.raf(t * 1000);
    gsap.ticker.add(innerTick);
    const atTop = () => inner.scroll <= 1;
    const onEngine = () => state.i === last && !state.busy;

    // input: wheel (one step per gesture), swipe, keys
    // one gesture moves one slide: after a move, trackpad momentum is ignored until the wheel goes quiet
    let acc = 0, idle = 0, quiet = true, wasTop = true;
    const onWheel = (ev: WheelEvent) => {
      if (scene.panel) return;
      clearTimeout(idle);
      idle = window.setTimeout(() => { acc = 0; quiet = true; }, 200);
      if (onEngine()) {
        const top = atTop();
        if (top && !wasTop) quiet = false; // momentum that just reached the top does not leave the page
        wasTop = top;
        if (!(ev.deltaY < 0 && top)) { acc = 0; return; } // the engine page scrolls itself
      }
      ev.preventDefault();
      if (state.busy || !quiet) { acc = 0; return; }
      acc += ev.deltaY;
      if (Math.abs(acc) > 38) { state.go(state.i + Math.sign(acc)); acc = 0; quiet = false; wasTop = true; }
    };
    let ty0 = 0;
    const onTouchStart = (ev: TouchEvent) => { ty0 = ev.touches[0].clientY; };
    const onTouchEnd = (ev: TouchEvent) => { const dy = ty0 - ev.changedTouches[0].clientY; if (onEngine() && !(dy < 0 && atTop())) return; if (!scene.panel && Math.abs(dy) > 50) state.go(state.i + Math.sign(dy)); };
    const onKey = (ev: KeyboardEvent) => {
      if (scene.panel || (ev.target as HTMLElement).closest("input,textarea,select")) return;
      const k = ev.key;
      if (onEngine()) {
        // inside the engine page the keys scroll it; up at the very top goes back to slide 04
        if ((k === "ArrowUp" || k === "PageUp") && atTop()) { ev.preventDefault(); state.go(last - 1); }
        else if (k === "ArrowDown" || k === "PageDown" || k === " ") { ev.preventDefault(); inner.scrollTo(inner.scroll + (k === "ArrowDown" ? 120 : innerHeight * 0.85)); }
        else if (k === "ArrowUp" || k === "PageUp") { ev.preventDefault(); inner.scrollTo(inner.scroll - (k === "ArrowUp" ? 120 : innerHeight * 0.85)); }
        else if (k === "Home") state.go(0);
        return;
      }
      if (k === "ArrowDown" || k === "PageDown" || (k === " " && !ev.shiftKey)) { ev.preventDefault(); state.go(state.i + 1); }
      else if (k === "ArrowUp" || k === "PageUp" || (k === " " && ev.shiftKey)) { ev.preventDefault(); state.go(state.i - 1); }
      else if (k === "Home") state.go(0); else if (k === "End") state.go(last);
    };
    addEventListener("wheel", onWheel, { passive: false });
    addEventListener("touchstart", onTouchStart, { passive: true });
    addEventListener("touchend", onTouchEnd, { passive: true });
    addEventListener("keydown", onKey);
    return () => {
      tl?.kill();
      gsap.ticker.remove(innerTick); inner.destroy(); lenis.current = null;
      removeEventListener("wheel", onWheel); removeEventListener("touchstart", onTouchStart); removeEventListener("touchend", onTouchEnd);
      removeEventListener("keydown", onKey); removeEventListener("pointermove", onMove);
      rootEl.removeAttribute("data-pager");
      pager.current = null;
    };
  }, []);

  // a panel holds the page still
  useEffect(() => {
    scene.panel = open ? 1 : 0;
    if (open) lenis.current?.stop(); else lenis.current?.start();
  }, [open]);

  const toChapter = useCallback((i: number) => {
    if (pager.current?.on) { pager.current.go(i); return; }
    const sec = root.current?.querySelectorAll("main > section")[i] as HTMLElement | undefined;
    if (sec) lenis.current?.scrollTo(sec, { duration: 1.8, easing: (t) => 1 - Math.pow(1 - t, 4) });
  }, []);

  // engine → the chapters' props
  const okById = useMemo(() => new Map(status?.models.map((m) => [m.id, m.ok]) ?? []), [status]);
  const chat = models.filter((m) => m.kind === "chat");
  const metrics: HeroMetrics = {
    answering: status ? status.models.filter((m) => m.ok).length : null,
    total: status ? status.models.length : null,
    cheapestPer1M: chat.length ? Math.min(...chat.map((m) => ("input_per_1m" in m.pricing ? m.pricing.input_per_1m : Infinity))) : null,
  };
  const cards: ModuleCard[] = models.map((m) => {
    const pl = priceLine(m);
    return { id: m.id, name: status?.models.find((x) => x.id === m.id)?.name ?? m.id, host: m.owned_by, kind: m.kind, price: `${pl.value} ${pl.unit.replace(", in / out", "")}`, sortPrice: "input_per_1m" in m.pricing ? m.pricing.input_per_1m : m.pricing.usd, live: okById.has(m.id) ? okById.get(m.id)! : null, free: m.free };
  });
  const meta: LiveMetadata = {
    hosts: Object.entries(HOSTS).map(([k, name]) => {
      const mine = models.filter((m) => (k === "kie" ? m.kind !== "chat" : m.kind === "chat" && m.owned_by.toLowerCase().includes(k)));
      return { name, ok: !status || mine.some((m) => okById.get(m.id)) };
    }),
    chain: BRAND.chain,
    deletedAfterDays: status?.billing_rows.deleted_after_days ?? null,
    chatLive: chat.map((m) => (okById.has(m.id) ? okById.get(m.id)! : null)),
  };

  return (
    <div ref={root} className={e.root} data-panel={open ? "open" : "closed"}>
      <div className={e.backdrop} />
      <SculptureCanvas className={e.stage} />

      <PersistentChrome onChapter={toChapter} onOpen={go} />

      <main className={e.chapters} aria-hidden={!!open}>
        <i className={e.edge} data-edge aria-hidden="true" />
        <ChapterHero metrics={metrics} models={models} status={status} onAsk={(x) => { setSeed(x); go("chat"); }} onOpen={go} />
        <ChapterModules cards={cards} onOpen={go} />
        <ChapterTimeline meta={meta} onOpen={go} />
        <ChapterGallery items={GALLERY} onOpen={go} />
        <ChapterEngine models={models} status={status} onOpen={go} onAsk={(x) => { setSeed(x); go("chat"); }} />
      </main>

      <aside className={s.panel} data-open={String(!!open)} aria-hidden={!open} aria-label={PANELS[shown].title} role="dialog">
        <div className={s.tabs}>
          {ORDER.map((id) => (
            <button key={id} aria-current={open === id} onClick={() => go(id)}>{PANELS[id].title}</button>
          ))}
        </div>
        <div className={s.phead}>
          <div key={`h${swapKey}`} className={swapKey ? s.swap : ""}>
            <h2 className={s.ptitle}>{PANELS[shown].title}</h2>
            <p className={s.pnote}>{PANELS[shown].note}</p>
          </div>
          <button className={s.close} onClick={() => go(null)} aria-label="Close panel (Esc)">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
          </button>
        </div>
        <div className={s.pbody} data-lenis-prevent>
          {swapKey > 0 && <span key={`s${swapKey}`} className={s.sweep} />}
          <div key={`b${swapKey}`} className={swapKey ? s.swap : ""}>
            {shown === "chat" && <ChatPanel models={models} status={status} seed={seed} onOpen={go} />}
            {shown === "models" && <ModelsPanel models={models} status={status} onOpen={go} />}
            {shown === "console" && <ConsolePanel />}
            {shown === "privacy" && <PrivacyPanel status={status} />}
            {shown === "token" && <TokenPanel />}
          </div>
        </div>
      </aside>
      <div className={s.scrim} data-open={String(!!open)} onClick={() => go(null)} aria-hidden="true" />
    </div>
  );
}
