"use client";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { BRAND } from "@/lib/brand";
import s from "./intro.module.css";

const KEY = "psykhe-intro-seen";

/**
 * The opening: the emblem draws itself in gold, the name and one line on what Psykhe does,
 * then the veil lifts and the emblem flies to its place in the header.
 * Once per browser session; skipped with any click or key, and for reduced motion.
 */
export function Intro({ svg }: { svg: string }) {
  const root = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const el = root.current!, m = mark.current!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let seen = false;
    try { seen = sessionStorage.getItem(KEY) === "1"; } catch {}
    const hero = document.querySelector<HTMLElement>("main > section");
    const headMark = document.querySelector<HTMLElement>("[data-brand-mark]");
    if (seen) { setGone(true); return; }
    document.documentElement.setAttribute("data-intro", "on");

    // hold the page still underneath; replay the hero's entrance when the veil lifts
    const block = (ev: Event) => { ev.stopImmediatePropagation(); if (ev.cancelable && ev.type !== "keydown") ev.preventDefault(); };
    const types = ["wheel", "touchmove", "keydown"] as const;
    types.forEach((t) => addEventListener(t, block, { capture: true, passive: false }));
    hero?.removeAttribute("data-in");
    if (headMark) headMark.style.opacity = "0";

    const svgEl = m.querySelector("svg")!;
    const strokes = [...svgEl.querySelectorAll<SVGGeometryElement>("path, circle")];
    const filled = strokes.filter((p) => { const f = p.getAttribute("fill"); return f && f !== "none"; });
    // inner rings first, then outward, like light spreading from the star
    const dist = (p: SVGGeometryElement) => { const b = p.getBBox(); return Math.hypot(b.x + b.width / 2 - 963, b.y + b.height / 2 - 966) + (p.tagName === "circle" ? Number(p.getAttribute("r")) : 0); };
    const order = [...strokes].sort((a, b) => dist(a) - dist(b));
    order.forEach((p) => { const L = p.getTotalLength(); p.style.strokeDasharray = `${L}`; p.style.strokeDashoffset = `${L}`; });
    filled.forEach((p) => { p.style.fillOpacity = "0"; });
    el.setAttribute("data-ready", "");

    let done = false;
    const finish = () => {
      if (done) return; done = true;
      types.forEach((t) => removeEventListener(t, block, { capture: true } as EventListenerOptions));
      if (headMark) headMark.style.opacity = "";
      hero?.setAttribute("data-in", "true");
      document.documentElement.removeAttribute("data-intro");
      try { sessionStorage.setItem(KEY, "1"); } catch {}
      setGone(true);
    };

    const tl = gsap.timeline({ defaults: { ease: "power2.inOut" } });
    if (reduce) {
      tl.set(order, { strokeDashoffset: 0 }).set(filled, { fillOpacity: 1 })
        .fromTo(el.querySelectorAll("[data-t]"), { opacity: 0 }, { opacity: 1, duration: 0.4 })
        .to(el, { opacity: 0, duration: 0.5, delay: 1.2, onComplete: finish });
      return () => { tl.kill(); finish(); };
    }

    tl.to(order, { strokeDashoffset: 0, duration: 1.3, stagger: { each: 1.0 / order.length } }, 0.25)
      .to(filled, { fillOpacity: 1, duration: 0.7, ease: "power1.out" }, 1.25)
      .fromTo(m, { scale: 0.92, filter: "drop-shadow(0 0 0 rgba(205,168,102,0))" }, { scale: 1, filter: "drop-shadow(0 0 28px rgba(205,168,102,0.28))", duration: 2.2, ease: "power3.out" }, 0)
      .fromTo(el.querySelector("[data-glint]"), { xPercent: -160 }, { xPercent: 160, duration: 1.1, ease: "power2.inOut" }, 1.55)
      .fromTo(el.querySelector("[data-kicker]"), { opacity: 0, letterSpacing: "0.6em" }, { opacity: 1, letterSpacing: "0.34em", duration: 1.2, ease: "power3.out" }, 1.4)
      .fromTo(el.querySelectorAll("[data-ch]"), { yPercent: 110 }, { yPercent: 0, duration: 1.0, stagger: 0.055, ease: "power4.out" }, 1.55)
      .fromTo(el.querySelector("[data-rule]"), { scaleX: 0 }, { scaleX: 1, duration: 1.1, ease: "power3.inOut" }, 2.0)
      .fromTo(el.querySelectorAll("[data-line]"), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.9, stagger: 0.14, ease: "power3.out" }, 2.25)
      .addLabel("hold", 4.4)
      .to(el.querySelectorAll("[data-t]"), { opacity: 0, y: -14, duration: 0.6, stagger: 0.04, ease: "power2.in" }, "hold");

    // the emblem flies to the header mark while the veil lifts off the page
    tl.add(() => {
      const from = m.getBoundingClientRect();
      const to = headMark?.getBoundingClientRect();
      const fly = to && to.width
        ? { x: to.left + to.width / 2 - (from.left + from.width / 2), y: to.top + to.height / 2 - (from.top + from.height / 2), scale: to.width / from.width }
        : { x: 0, y: -40, scale: 0.4 };
      gsap.to(m, { ...fly, filter: "drop-shadow(0 0 0 rgba(205,168,102,0))", duration: 1.15, ease: "power3.inOut" });
      gsap.to(m, { opacity: 0, duration: 0.25, delay: 1.05, onStart: () => { if (headMark) headMark.style.opacity = ""; } });
    }, "hold+=0.35");
    tl.fromTo(el.querySelector("[data-veil]"), { yPercent: 0 }, { yPercent: -118, duration: 1.3, ease: "power3.inOut" }, "hold+=0.45");
    tl.call(() => hero?.setAttribute("data-in", "true"), [], "hold+=0.95");
    tl.call(finish, [], "hold+=1.6");

    // any click or key ends it early, straight into the lift
    const skip = () => { if (tl.time() < tl.labels.hold) tl.seek("hold"); };
    el.addEventListener("pointerdown", skip);
    const onKey = (ev: KeyboardEvent) => { if (!ev.metaKey && !ev.ctrlKey) skip(); };
    addEventListener("keydown", onKey, { capture: true });
    return () => { tl.kill(); el.removeEventListener("pointerdown", skip); removeEventListener("keydown", onKey, { capture: true }); types.forEach((t) => removeEventListener(t, block, { capture: true } as EventListenerOptions)); if (headMark) headMark.style.opacity = ""; };
  }, []);

  if (gone) return null;
  return (
    <div ref={root} className={s.intro} aria-label={`${BRAND.name}, opening`} role="presentation">
      <div className={s.veil} data-veil aria-hidden="true"><span className={s.grain} /></div>
      <div className={s.stack}>
        <div ref={mark} className={s.mark} aria-hidden="true">
          <div dangerouslySetInnerHTML={{ __html: svg }} />
          <span className={s.glintWrap}><span className={s.glint} data-glint /></span>
        </div>
        <p className={s.kicker} data-kicker data-t>Anonymized AI</p>
        <h1 className={s.name} data-t aria-label={BRAND.name}>
          {[...BRAND.name].map((c, i) => <span key={i} className={s.chMask}><span data-ch>{c}</span></span>)}
        </h1>
        <i className={s.rule} data-rule data-t aria-hidden="true" />
        <p className={s.line} data-line data-t>Every major model on one key, paid per call.</p>
        <p className={s.line} data-line data-t>Your wallet, IP and device never reach the model.</p>
        <p className={s.kinds} data-line data-t>Chat <i /> Image <i /> Video <i /> Music</p>
      </div>
      <button className={s.skip} data-t onClick={(ev) => { ev.stopPropagation(); root.current?.dispatchEvent(new PointerEvent("pointerdown")); }}>Enter <span aria-hidden="true">→</span></button>
    </div>
  );
}
