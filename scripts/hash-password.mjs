// node scripts/hash-password.mjs "PASSWORD" → value for ADMIN_PASSWORD_HASH (same format as lib/password.ts)
import { randomBytes, scryptSync } from "node:crypto";
const pw = process.argv[2];
if (!pw) { console.error("usage: node scripts/hash-password.mjs PASSWORD"); process.exit(1); }
const salt = randomBytes(16);
console.log(`scrypt:${salt.toString("hex")}:${scryptSync(pw, salt, 32).toString("hex")}`);
