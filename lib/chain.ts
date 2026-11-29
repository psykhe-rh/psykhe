import { createPublicClient, defineChain, fallback, http, formatUnits, erc20Abi, type Address } from "viem";
import { english, generateMnemonic, mnemonicToAccount } from "viem/accounts";
import { db, meta, setMeta, now, tx } from "./db";
import { credit } from "./billing";
import { scanTransfers } from "./chainscan";
import { getContract, isPlaceholder } from "./settings";
import { BRAND } from "./brand";

const E = process.env;
const RPCS = (E.RPC_URL || "").split(",").map((s) => s.trim()).filter(Boolean);
export const MOCK_CHAIN = RPCS.length === 0;
export const CHAIN_ID = Number(E.CHAIN_ID || 4663);
const TOKEN_PRICE = Number(E.TOKEN_PRICE_USD || 0); // 0 = unknown: token deposits wait for review
const HOLDER_MIN = Number(E.HOLDER_MIN_USD || 20);
const HOLDER_MIN_TOKENS = Number(E.HOLDER_MIN_TOKENS || 0); // used while there is no price
const POOL = Number(E.HOLDER_POOL_USD_PER_HOUR || 0);
export const HOLDER_CREDIT_ON = POOL > 0;
const REVIEW = Number(E.TOKEN_REVIEW_USD || 500);
const CHUNK = BigInt(E.LOG_CHUNK_BLOCKS || 1000);
const CONFIRM = BigInt(E.CONFIRMATIONS || 20);
const MAX_CHUNKS_PER_PASS = 60n;

const chain = defineChain({
  id: CHAIN_ID,
  name: BRAND.chain,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: RPCS.length ? RPCS : ["http://127.0.0.1:8545"] } },
});
const client = MOCK_CHAIN ? null : createPublicClient({ chain, transport: fallback(RPCS.map((u) => http(u, { timeout: 15_000, retryCount: 1 }))) });

const tokenAddress = (): Address | null => {
  const ca = getContract();
  return (isPlaceholder(ca) ? E.TOKEN_ADDRESS || null : ca) as Address | null;
};

// One HD child address per account. The server never signs: funds are swept offline with the seed.
function mnemonic() {
  if (E.DEPOSIT_MNEMONIC) return E.DEPOSIT_MNEMONIC;
  if (!MOCK_CHAIN) throw new Error("DEPOSIT_MNEMONIC must be set when a real RPC is configured");
  return meta("deposit_mnemonic", () => generateMnemonic(english))!;
}
const addrCache = new Map<number, string>();
export function depositAddress(accountId: number) {
  let a = addrCache.get(accountId);
  if (!a) addrCache.set(accountId, (a = mnemonicToAccount(mnemonic(), { addressIndex: accountId }).address));
  return a;
}

export type Deposit = { ref: string; token: string; amount: number; credit: number; status: string; created: number };
export const listDeposits = (accountId: number) =>
  db.prepare("select ref, token, amount, credit, status, created from deposits where account_id = ? order by created desc limit 100").all(accountId) as Deposit[];

/** Record a transfer once (ref = tx:logIndex) and credit it. Token top-ups wait for review when unpriced or large. */
export function recordDeposit(accountId: number, ref: string, token: "USDG" | "TOKEN", amount: number) {
  const value = token === "USDG" ? amount : amount * TOKEN_PRICE;
  const micro = Math.round(value * 1e6);
  const status = token === "TOKEN" && (TOKEN_PRICE <= 0 || value > REVIEW) ? "review" : "credited";
  tx(() => {
    const r = db.prepare("insert or ignore into deposits (ref, account_id, token, amount, credit, status, created) values (?, ?, ?, ?, ?, ?, ?)")
      .run(ref, accountId, token, amount, micro, status, now());
    if (r.changes === 1 && status === "credited") credit(accountId, micro);
  });
}

async function scanPass() {
  if (!client) return;
  const head = (await client.getBlockNumber()) - CONFIRM;
  const cursor = BigInt(meta("scan_cursor", () => String(head))!); // a fresh install starts at the head
  if (cursor > head) return;
  const book = new Map<string, number>();
  for (const { id } of db.prepare("select id from accounts").all() as { id: number }[]) book.set(depositAddress(id).toLowerCase(), id);
  const cap = cursor + CHUNK * MAX_CHUNKS_PER_PASS - 1n;
  const until = cap < head ? cap : head;
  const save = (b: bigint) => setMeta("scan_cursor", String(b + 1n));
  if (!book.size) return void save(until);

  const tokens: ["USDG" | "TOKEN", Address | null, number][] = [
    ["USDG", (E.USDG_ADDRESS || null) as Address | null, Number(E.USDG_DECIMALS || 6)],
    ["TOKEN", tokenAddress(), Number(E.TOKEN_DECIMALS || 18)],
  ];
  // chunk by chunk across both tokens: the cursor only passes blocks finished for every token
  for (let a = cursor; a <= until; a += CHUNK) {
    const b = a + CHUNK - 1n < until ? a + CHUNK - 1n : until;
    for (const [name, addr, dec] of tokens) {
      if (!addr) continue;
      await scanTransfers({
        client, token: addr, decimals: dec, to: [...book.keys()], from: a, until: b, chunk: CHUNK,
        onLog: (t) => { const id = book.get(t.to); if (id != null) recordDeposit(id, t.ref, name, t.amount); },
      });
    }
    save(b);
  }
}

// shared on globalThis: instrumentation and route handlers load separate module copies
type ScanState = { ok: number; error: string; inflight: Promise<void> | null; last: number };
const S = ((globalThis as { __engineScan?: ScanState }).__engineScan ??= { ok: 0, error: "", inflight: null, last: 0 });

/** Scan now unless one ran in the last 5 s; concurrent callers share one pass. */
export function scanDeposits(): Promise<void> {
  if (MOCK_CHAIN) return Promise.resolve();
  if (S.inflight) return S.inflight;
  if (now() - S.last < 5000) return Promise.resolve();
  S.inflight = scanPass()
    .then(() => { S.ok = now(); S.error = ""; })
    .catch((e) => { S.error = (e as Error)?.message || String(e); throw e; })
    .finally(() => { S.inflight = null; S.last = now(); });
  return S.inflight;
}

/** Healthy only if a scan finished in the last 2 minutes. */
export function watcherHealth(): { ok: boolean; note: string } {
  if (MOCK_CHAIN) return { ok: true, note: "mock chain" };
  const cursor = meta("scan_cursor");
  if (!S.ok) return { ok: false, note: S.error ? `deposit scan failing: ${S.error.slice(0, 80)}` : "deposit scan starting" };
  const ago = Math.round((now() - S.ok) / 1000);
  return { ok: ago < 120, note: `deposits scanned to block ${cursor ? BigInt(cursor) - 1n : "?"}, ${ago} s ago` };
}

export function startChainWatcher() {
  const g = globalThis as unknown as { __engineWatcher?: boolean };
  if (g.__engineWatcher || MOCK_CHAIN) return;
  g.__engineWatcher = true;
  mnemonic(); // fail loudly at boot without a seed
  const log = (e: unknown) => console.error("[chain]", (e as Error)?.message || e);
  setInterval(() => scanDeposits().catch(log), 10_000).unref();
  setInterval(() => sweepHolderCredit().catch(log), 60_000).unref();
  scanDeposits().catch(log);
  console.log(`[chain] watching chain ${CHAIN_ID} via ${RPCS.length} RPC(s)`);
}

/** Whole tokens held. On the mock chain, the value set from the console. */
export async function holding(address: string, mock: number) {
  if (!client) return mock;
  const token = tokenAddress();
  if (!token) return 0;
  const raw = await client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [address as Address] });
  return Number(formatUnits(raw, Number(E.TOKEN_DECIMALS || 18)));
}
export const isEligible = (tokens: number) =>
  TOKEN_PRICE > 0 ? tokens * TOKEN_PRICE >= HOLDER_MIN : HOLDER_MIN_TOKENS > 0 && tokens >= HOLDER_MIN_TOKENS;

let sweeping = false;
/**
 * Pay each finished hour since the last sweep (24 back at most), pro rata to holdings, as platform credit.
 * Off while HOLDER_POOL_USD_PER_HOUR is 0. Splits by balance at sweep time, not the hour's average.
 */
export async function sweepHolderCredit() {
  if (sweeping || POOL <= 0) return;
  sweeping = true;
  try {
    const hourNow = Math.floor(now() / 3600_000);
    const last = Number(meta("last_sweep_hour", () => String(hourNow - 1)));
    const accounts = db.prepare("select id, address, mock_holding from accounts").all() as { id: number; address: string; mock_holding: number }[];
    for (let h = Math.max(last + 1, hourNow - 24); h < hourNow; h++) {
      const held: { id: number; amt: number }[] = [];
      for (const a of accounts) {
        const amt = await holding(a.address, a.mock_holding);
        if (isEligible(amt)) held.push({ id: a.id, amt });
      }
      const total = held.reduce((s, x) => s + x.amt, 0);
      tx(() => {
        for (const x of held) {
          const micro = Math.floor((POOL * 1e6 * x.amt) / total);
          const r = db.prepare("insert or ignore into holder_credits (hour, account_id, amount) values (?, ?, ?)").run(h, x.id, micro);
          if (r.changes === 1) credit(x.id, micro);
        }
        setMeta("last_sweep_hour", String(h));
      });
    }
  } finally {
    sweeping = false;
  }
}

const supplyCache = new Map<string, { at: number; label: string | null }>();
/** totalSupply of the set contract, e.g. "1,000,000,000". null before a CA or when unreadable. Cached 10 min. */
export async function tokenSupplyLabel(): Promise<string | null> {
  const token = tokenAddress();
  if (!token || !client) return null;
  const hit = supplyCache.get(token);
  if (hit && now() - hit.at < 600_000) return hit.label;
  try {
    const [raw, dec] = await Promise.all([
      client.readContract({ address: token, abi: erc20Abi, functionName: "totalSupply" }),
      client.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }),
    ]);
    const label = Number(formatUnits(raw, dec)).toLocaleString("en-US", { maximumFractionDigits: 2 });
    supplyCache.set(token, { at: now(), label });
    return label;
  } catch {
    return hit?.label ?? null;
  }
}

export const tokenConfig = { price: TOKEN_PRICE, min: HOLDER_MIN, minTokens: HOLDER_MIN_TOKENS, pool: POOL, review: REVIEW };
