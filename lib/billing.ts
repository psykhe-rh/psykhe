import { db, now, tx } from "./db";

export type Hold = { callId: number; held: number };

/** Reserve the worst case for a call. null when the balance can't cover it. accountId null = free trial. */
export function hold(p: { accountId: number | null; keyId?: number; model: string; kind: string; amount: number; source: string }): Hold | null {
  return tx(() => {
    if (p.accountId != null) {
      const r = db.prepare("update accounts set balance = balance - ? where id = ? and balance >= ?").run(p.amount, p.accountId, p.amount);
      if (r.changes !== 1) return null;
    }
    const r = db
      .prepare("insert into calls (account_id, key_id, model, kind, held, status, source, created) values (?, ?, ?, ?, ?, 'held', ?, ?)")
      .run(p.accountId, p.keyId ?? null, p.model, p.kind, p.amount, p.source, now());
    return { callId: Number(r.lastInsertRowid), held: p.amount };
  });
}

/** Charge what was used, never more than the hold, and give back the rest. Idempotent. */
export function settle(h: Hold, u: { cost: number; listCost: number | null; tokIn?: number; tokOut?: number; units?: number; failed?: boolean }) {
  const cost = u.failed ? 0 : Math.min(Math.max(0, u.cost), h.held);
  tx(() => {
    const c = db.prepare("select account_id, key_id from calls where id = ? and status = 'held'").get(h.callId) as
      | { account_id: number | null; key_id: number | null }
      | undefined;
    if (!c) return;
    db.prepare("update calls set cost = ?, list_cost = ?, tok_in = ?, tok_out = ?, units = ?, status = ? where id = ?")
      .run(cost, u.listCost, u.tokIn ?? 0, u.tokOut ?? 0, u.units ?? 0, u.failed ? "failed" : "settled", h.callId);
    if (c.account_id != null) db.prepare("update accounts set balance = balance + ? where id = ?").run(h.held - cost, c.account_id);
    if (c.key_id != null) db.prepare("update api_keys set spent = spent + ?, last_used = ? where id = ?").run(cost, now(), c.key_id);
  });
  return cost;
}

/** At boot: any hold still open belongs to work the last process never finished. Refund it and fail its job. */
export function releaseOrphanHolds() {
  const open = db.prepare("select id, held from calls where status = 'held'").all() as { id: number; held: number }[];
  for (const c of open) settle({ callId: c.id, held: c.held }, { cost: 0, listCost: null, failed: true });
  db.prepare("update jobs set status = 'failed', error = ? where status = 'running'")
    .run("Stopped by a server restart before it finished. Nothing was charged.");
  return open.length;
}

export function credit(accountId: number, amount: number) {
  db.prepare("update accounts set balance = balance + ? where id = ?").run(amount, accountId);
}
