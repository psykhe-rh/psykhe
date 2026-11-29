// Writes Robinhood Chain mainnet settings into .env.local and creates DEPOSIT_MNEMONIC if empty (never printed).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { english, generateMnemonic } from "viem/accounts";

const FILE = ".env.local";
const text = existsSync(FILE) ? readFileSync(FILE, "utf8") : "";
const env = new Map(text.split("\n").filter((l) => l && !l.startsWith("#") && l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const RPC = "https://rpc.mainnet.chain.robinhood.com";
const set = {
  CHAIN_ID: "4663", NEXT_PUBLIC_CHAIN_ID: "4663",
  RPC_URL: env.get("RPC_URL") || RPC, NEXT_PUBLIC_RPC_URL: env.get("NEXT_PUBLIC_RPC_URL") || RPC,
  CONFIRMATIONS: "20", LOG_CHUNK_BLOCKS: "1000",
  USDG_ADDRESS: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168", USDG_DECIMALS: "6",
  HOLDER_POOL_USD_PER_HOUR: "0", TOKEN_PRICE_USD: "0", REDEEM_CODES: "", MOCK_UPSTREAM: "0",
};
for (const [k, v] of Object.entries(set)) env.set(k, v);
let made = false;
if (!env.get("DEPOSIT_MNEMONIC")) { env.set("DEPOSIT_MNEMONIC", generateMnemonic(english)); made = true; }
if (!env.get("SESSION_SECRET")) env.set("SESSION_SECRET", randomBytes(32).toString("hex"));
writeFileSync(FILE, [...env].map(([k, v]) => `${k}=${v}`).join("\n") + "\n", { mode: 0o600 });
console.log(`wrote ${FILE} for chain 4663.${made ? " A new DEPOSIT_MNEMONIC was created: BACK IT UP, every deposit address comes from it." : ""}`);
