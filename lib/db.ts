import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { BRAND } from "./brand";

export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
export const JOBS_DIR = path.join(DATA_DIR, "jobs");
mkdirSync(JOBS_DIR, { recursive: true });

// Money columns are integer micro-USD.
const SCHEMA = `
create table if not exists meta (k text primary key, v text);
create table if not exists accounts (
  id integer primary key, addr_hash text unique not null, address text not null,
  balance integer not null default 0, mock_holding real not null default 0, created integer not null);
create table if not exists nonces (nonce text primary key, created integer not null);
create table if not exists sessions (token_hash text primary key, account_id integer not null, expires integer not null);
create table if not exists admin_sessions (token_hash text primary key, expires integer not null);
create table if not exists api_keys (
  id integer primary key, account_id integer not null, name text not null, prefix text not null,
  key_hash text unique not null, cap integer, spent integer not null default 0, expires integer,
  models text, revoked integer not null default 0, created integer not null, last_used integer);
create table if not exists calls (
  id integer primary key, account_id integer, key_id integer, model text not null, kind text not null,
  tok_in integer not null default 0, tok_out integer not null default 0, units real not null default 0,
  held integer not null default 0, cost integer not null default 0, list_cost integer,
  status text not null, source text not null, created integer not null);
create index if not exists calls_acct on calls(account_id, created);
create table if not exists deposits (
  ref text primary key, account_id integer not null, token text not null, amount real not null,
  credit integer not null, status text not null, created integer not null);
create table if not exists codes (code text primary key, amount integer not null);
create table if not exists redemptions (code text, account_id integer, created integer, primary key (code, account_id));
create table if not exists trial (client_hash text primary key, used integer not null default 0, media integer not null default 0);
create table if not exists trial_daily (day text primary key, media integer not null default 0);
create table if not exists jobs (
  id text primary key, account_id integer, call_id integer, model text not null, kind text not null,
  status text not null, file text, mime text, error text, created integer not null);
create table if not exists holder_credits (hour integer not null, account_id integer not null, amount integer not null, primary key (hour, account_id));
`;

function open() {
  const d = new DatabaseSync(path.join(DATA_DIR, `${BRAND.slug}.db`));
  // busy_timeout before WAL: switching journal mode can itself wait on a lock during parallel builds
  d.exec("pragma busy_timeout = 5000; pragma journal_mode = wal;");
  d.exec(SCHEMA);
  const ins = d.prepare("insert or ignore into codes (code, amount) values (?, ?)");
  for (const pair of (process.env.REDEEM_CODES || "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const [code, dollars] = pair.split(":");
    if (code && Number(dollars) > 0) ins.run(code.toUpperCase(), Math.round(Number(dollars) * 1e6));
  }
  return d;
}

// one handle per process: Next loads modules more than once (instrumentation, routes)
const g = globalThis as unknown as { __engineDb?: DatabaseSync };
export const db: DatabaseSync = (g.__engineDb ??= open());

export const now = () => Date.now();

export function tx<T>(fn: () => T): T {
  db.exec("begin immediate");
  try {
    const out = fn();
    db.exec("commit");
    return out;
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
}

export function meta(k: string, init?: () => string): string | undefined {
  const row = db.prepare("select v from meta where k = ?").get(k) as { v: string } | undefined;
  if (row) return row.v;
  if (!init) return undefined;
  const v = init();
  db.prepare("insert into meta (k, v) values (?, ?)").run(k, v);
  return v;
}
export const setMeta = (k: string, v: string) =>
  db.prepare("insert into meta (k, v) values (?, ?) on conflict(k) do update set v = excluded.v").run(k, v);

/** Billing rows tie an account to its usage, so they live only as long as usage views read them. */
export const CALL_RETENTION_DAYS = 30;
export function purgeOldCalls(at = now()) {
  // an open hold still has to settle or be released, so it is never purged
  return db.prepare("delete from calls where status != 'held' and created < ?").run(at - CALL_RETENTION_DAYS * 86400_000).changes;
}
