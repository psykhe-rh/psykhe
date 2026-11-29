import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db, now } from "./db";
import { isHttps, sha } from "./auth";
import { COOKIE } from "./brand";
import { verifyPassword } from "./password";

const TTL = 12 * 3600_000;
const WINDOW = 15 * 60_000;
const MAX_PER_CLIENT = 5;
const MAX_ALL = 30; // x-forwarded-for can be forged, so "*" also caps everyone together

// in-memory: resets on restart, per process. Fine for a single instance.
const fails = new Map<string, number[]>();
function recent(k: string) {
  const r = (fails.get(k) || []).filter((t) => t > now() - WINDOW);
  fails.set(k, r);
  return r.length;
}
export const loginBlocked = (client: string) => recent(client) >= MAX_PER_CLIENT || recent("*") >= MAX_ALL;
function noteFail(client: string) {
  for (const k of [client, "*"]) fails.set(k, [...(fails.get(k) || []), now()]);
}
export const clientOf = (req: Request) => (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";

export async function adminLogin(req: Request, password: string): Promise<"ok" | "blocked" | "unset" | "wrong"> {
  const client = clientOf(req);
  if (loginBlocked(client)) return "blocked";
  if (!process.env.ADMIN_PASSWORD_HASH) return "unset";
  if (!verifyPassword(password, process.env.ADMIN_PASSWORD_HASH)) {
    noteFail(client);
    return "wrong";
  }
  fails.delete(client);
  const token = randomBytes(32).toString("hex");
  db.prepare("delete from admin_sessions where expires < ?").run(now());
  db.prepare("insert into admin_sessions (token_hash, expires) values (?, ?)").run(sha(token), now() + TTL);
  (await cookies()).set(COOKIE.admin, token, { httpOnly: true, sameSite: "strict", secure: isHttps(req), path: "/", maxAge: TTL / 1000 });
  return "ok";
}

export async function isAdmin() {
  const t = (await cookies()).get(COOKIE.admin)?.value;
  return !!t && !!db.prepare("select 1 from admin_sessions where token_hash = ? and expires > ?").get(sha(t), now());
}

export async function adminLogout() {
  const jar = await cookies();
  const t = jar.get(COOKIE.admin)?.value;
  if (t) db.prepare("delete from admin_sessions where token_hash = ?").run(sha(t));
  jar.delete(COOKIE.admin);
}
