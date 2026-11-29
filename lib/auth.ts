import { createHash, createHmac, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db, now } from "./db";
import { COOKIE, KEY_PREFIX } from "./brand";
import type { Model } from "./models";

const SECRET = process.env.SESSION_SECRET || "dev-only-secret";
const DAY = 86400_000;
const NONCE_TTL = 10 * 60_000;

/** HTTPS as the visitor sees it; behind the proxy the app only sees http on 127.0.0.1. */
export const isHttps = (req: Request) => req.headers.get("x-forwarded-proto") === "https" || req.url.startsWith("https");
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const addrHash = (a: string) => createHmac("sha256", SECRET).update(a.toLowerCase()).digest("hex");

export type Account = { id: number; address: string; balance: number; mock_holding: number; created: number };
export type ApiKey = {
  id: number; account_id: number; name: string; prefix: string; cap: number | null; spent: number;
  expires: number | null; models: string | null; revoked: number; created: number; last_used: number | null;
};
export type Auth = { account: Account; key?: ApiKey };

export function newNonce() {
  const n = randomBytes(12).toString("hex");
  db.prepare("delete from nonces where created < ?").run(now() - NONCE_TTL);
  db.prepare("insert into nonces (nonce, created) values (?, ?)").run(n, now());
  return n;
}
/** One-time: true only the first time a live nonce is used. */
export const useNonce = (n: string) => db.prepare("delete from nonces where nonce = ? and created > ?").run(n, now() - NONCE_TTL).changes === 1;

const ACCOUNT_COLS = "id, address, balance, mock_holding, created";
export function upsertAccount(address: string): Account {
  const h = addrHash(address);
  db.prepare("insert or ignore into accounts (addr_hash, address, created) values (?, ?, ?)").run(h, address.toLowerCase(), now());
  return db.prepare(`select ${ACCOUNT_COLS} from accounts where addr_hash = ?`).get(h) as Account;
}
export const getAccountById = (id: number) => db.prepare(`select ${ACCOUNT_COLS} from accounts where id = ?`).get(id) as Account | undefined;

export function createSession(accountId: number) {
  const token = randomBytes(32).toString("hex");
  db.prepare("delete from sessions where expires < ?").run(now());
  db.prepare("insert into sessions (token_hash, account_id, expires) values (?, ?, ?)").run(sha(token), accountId, now() + DAY);
  return token;
}

export async function sessionAccount(): Promise<Account | null> {
  const t = (await cookies()).get(COOKIE.session)?.value;
  if (!t) return null;
  const s = db.prepare("select account_id from sessions where token_hash = ? and expires > ?").get(sha(t), now()) as { account_id: number } | undefined;
  return s ? getAccountById(s.account_id) ?? null : null;
}

export function keyFromBearer(req: Request): ApiKey | null | "invalid" {
  const raw = (req.headers.get("authorization") || req.headers.get("x-api-key") || "").replace(/^Bearer\s+/i, "").trim();
  if (!raw) return null;
  const k = db.prepare("select * from api_keys where key_hash = ?").get(sha(raw)) as ApiKey | undefined;
  if (!k || k.revoked || (k.expires && k.expires < now())) return "invalid";
  return k;
}

/** A bearer key wins over the browser session. */
export async function authenticate(req: Request): Promise<Auth | null | "invalid"> {
  const k = keyFromBearer(req);
  if (k === "invalid") return "invalid";
  if (k) {
    const account = getAccountById(k.account_id);
    return account ? { account, key: k } : "invalid";
  }
  const account = await sessionAccount();
  return account ? { account } : null;
}

/** Why this key may not make this call, or null. */
export function keyBlocks(k: ApiKey | undefined, m: Model, amount: number): string | null {
  if (!k) return null;
  if (k.models) {
    const allowed = JSON.parse(k.models) as string[];
    if (allowed.length && !allowed.includes(m.id)) return `This key is not allowed to call ${m.id}`;
  }
  if (k.cap != null && k.spent + amount > k.cap) return "This key has reached its spend cap";
  return null;
}

/** The raw key is returned once; only its hash is stored. */
export function newApiKey() {
  const raw = KEY_PREFIX + randomBytes(24).toString("hex");
  return { raw, hash: sha(raw), prefix: raw.slice(0, KEY_PREFIX.length + 4) + "…" + raw.slice(-4) };
}

export const err = (status: number, message: string, type = "invalid_request_error") =>
  Response.json({ error: { message, type } }, { status });
