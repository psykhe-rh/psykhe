import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// scrypt:<salt hex>:<hash hex>. No "$" so .env files don't expand it.
export function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt:${salt.toString("hex")}:${scryptSync(pw, salt, 32).toString("hex")}`;
}

export function verifyPassword(pw: string, stored: string | undefined) {
  const [kind, salt, hash] = (stored || "").split(":");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "hex");
  const got = scryptSync(pw, Buffer.from(salt, "hex"), want.length);
  return want.length === got.length && timingSafeEqual(want, got);
}
