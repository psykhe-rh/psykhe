"use client";
import { useEffect, useState } from "react";
import { post, type Status } from "@/lib/client";
import s from "../ui.module.css";

type Outgoing = {
  received: { ip: string | null; user_agent: string | null; authorization: string | null; cookies: string[]; body_fields: string[] };
  sent_to_model_host: { url: string; headers: Record<string, string>; body: Record<string, unknown> };
};

const SAMPLE = { model: "nemotron-3.5-lightning", messages: [{ role: "user", content: "Write a regex for ISO dates." }], user: "your-wallet-or-user-id", temperature: 0.3 };

export function PrivacyPanel({ status }: { status: Status | null }) {
  const [out, setOut] = useState<Outgoing | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { post<Outgoing>("/v1/outgoing", SAMPLE).then(setOut).catch((e) => setError(e.message)); }, []);

  const host = out ? new URL(out.sent_to_model_host.url).host : "";
  const rows = out ? [
    ["Your IP address", out.received.ip ?? "seen by our server", "not sent"],
    ["Your browser", out.received.user_agent ? "seen by our server" : "—", "not sent"],
    ["Your cookies", out.received.cookies.length ? `${out.received.cookies.length} seen` : "none", "not sent"],
    ["Fields in your request", out.received.body_fields.join(", "), Object.keys(out.sent_to_model_host.body).join(", ")],
  ] : [];

  return (
    <div>
      <p className={s.explain}>
        This is a live check, built by the same code as a real call. Nothing was sent to a model and nothing was charged.
      </p>
      {error && <p className={s.err}>{error}</p>}
      {out && (
        <>
          <div className={s.label}>Your request, and what leaves for {host}</div>
          <div className={s.card}>
            <div className={`${s.row} ${s.small} ${s.muted}`} style={{ fontWeight: 600 }}>
              <span style={{ flex: 1 }}>&nbsp;</span><span style={{ width: "34%" }}>Reaches us</span><span style={{ width: "34%" }}>Reaches the model</span>
            </div>
            {rows.map(([what, us, them]) => (
              <div key={what} className={`${s.row} ${s.small}`} style={{ alignItems: "flex-start" }}>
                <span style={{ flex: 1, fontWeight: 600 }}>{what}</span>
                <span style={{ width: "34%", overflowWrap: "anywhere" }} className={s.muted}>{us}</span>
                <span style={{ width: "34%", overflowWrap: "anywhere", color: them === "not sent" ? "var(--ok-t)" : undefined }}>{them}</span>
              </div>
            ))}
          </div>
          <p className={`${s.small} ${s.muted}`} style={{ marginTop: 8 }}>
            The <span className={s.mono}>user</span> field above carried an identifier and was dropped. Calls leave under one shared key, the same for everyone.
          </p>

          <div className={s.label}>Exact body sent to the model</div>
          <pre className={`${s.card} ${s.mono}`} style={{ margin: 0, padding: 14, overflow: "auto", lineHeight: 1.55, maxHeight: 220 }}>
            {JSON.stringify(out.sent_to_model_host.body, null, 2)}
          </pre>
        </>
      )}

      <div className={s.label}>What we keep</div>
      <div className={s.card}>
        <div className={s.row}><span>Your prompt and the reply</span><span style={{ color: "var(--ok-t)" }}>not stored</span></div>
        <div className={s.row}><span>Images, video and music</span><span className={s.muted}>deleted after your download</span></div>
        <div className={s.row}>
          <span>One billing row per call</span>
          <span className={`${s.muted} num`}>model, tokens, cost · {status?.billing_rows.deleted_after_days ?? 30} days</span>
        </div>
        {status && (
          <div className={`${s.row} ${s.small} ${s.muted} num`}>
            <span>Right now</span>
            <span>{status.billing_rows.count} rows, oldest {status.billing_rows.oldest_days ?? 0} days</span>
          </div>
        )}
      </div>
    </div>
  );
}
