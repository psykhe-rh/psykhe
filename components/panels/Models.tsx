"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { priceLine, type ApiModel, type Status } from "@/lib/client";
import type { PanelId } from "@/types/ui";
import s from "../ui.module.css";
import m from "./models.module.css";

const KINDS = [["all", "All"], ["chat", "Chat"], ["image", "Image"], ["video", "Video"], ["music", "Music"]] as const;

export function ModelsPanel({ models, status, onOpen }: { models: ApiModel[]; status: Status | null; onOpen: (id: PanelId) => void }) {
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("all");
  const [q, setQ] = useState("");
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") { e.preventDefault(); search.current?.focus(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const rows = useMemo(() => models.filter((x) => (kind === "all" || x.kind === kind) && (x.id + x.owned_by).toLowerCase().includes(q.toLowerCase())), [models, kind, q]);
  const health = (id: string) => status?.models.find((x) => x.id === id);

  return (
    <div>
      <div className={m.tools}>
        <div className={m.kinds} role="tablist" aria-label="Kind">
          {KINDS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}>
              {label} <span className="num">{k === "all" ? models.length : models.filter((x) => x.kind === k).length}</span>
            </button>
          ))}
        </div>
        <label className={m.search}>
          <input ref={search} className={s.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search models" aria-label="Search models" />
          <kbd>/</kbd>
        </label>
      </div>
      <div className={s.card}>
        {rows.map((x) => {
          const p = priceLine(x);
          const h = health(x.id);
          return (
            <div key={x.id} className={`${s.row} ${m.model}`}>
              <div className={m.who}>
                <span className={s.dot} data-ok={String(h ? h.ok : true)} title={h?.note || "Answering"} />
                <div>
                  <div className={m.name}>{x.id} {x.free && <span className={`${s.tag} ${s.tagGold}`}>free to try</span>}</div>
                  <div className={`${s.small} ${s.muted}`}>
                    {x.owned_by} · {x.kind}{x.context_window ? ` · ${Math.round(x.context_window / 1000)}K context` : ""}{x.vision ? " · reads images" : ""}
                    {h && !h.ok && h.note ? ` · ${h.note}` : ""}
                  </div>
                  {x.host_note && <div className={`${s.small} ${s.muted}`}>{x.host_note}</div>}
                </div>
              </div>
              <div className={m.price}>
                <div className="num">{p.value}</div>
                <div className={`${s.small} ${s.muted}`}>{p.unit}</div>
              </div>
            </div>
          );
        })}
        {!rows.length && <div className={s.row}><span className={s.muted}>No model matches “{q}”.</span></div>}
      </div>
      <p className={`${s.small} ${s.muted}`} style={{ marginTop: 14 }}>
        Prices are what you pay here, held before the call and settled on what it used.{" "}
        <button className={m.link} onClick={() => onOpen("chat")}>Try a model</button>
      </p>
    </div>
  );
}
