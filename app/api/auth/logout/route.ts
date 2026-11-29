import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { sha } from "@/lib/auth";
import { COOKIE } from "@/lib/brand";

export async function POST() {
  const jar = await cookies();
  const t = jar.get(COOKIE.session)?.value;
  if (t) db.prepare("delete from sessions where token_hash = ?").run(sha(t));
  jar.delete(COOKIE.session);
  return Response.json({ ok: true });
}
