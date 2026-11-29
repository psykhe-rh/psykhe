// Pure ERC-20 transfer scanner (viem only): transfers into a set of addresses over a block range,
// chunked to what public RPCs accept. No app imports, so it can be checked against mainnet directly.
import { formatUnits, parseAbiItem, type Address, type PublicClient } from "viem";

export const TRANSFER = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");
export type FoundTransfer = { ref: string; to: string; amount: number; block: bigint };
const ADDR_BATCH = 100; // OR-ed `to` topics per request

export async function scanTransfers(o: {
  client: Pick<PublicClient, "getLogs">;
  token: Address; decimals: number; to: string[];
  from: bigint; until: bigint; chunk: bigint;
  onLog: (t: FoundTransfer) => void;
  onChunkDone?: (lastBlock: bigint) => void;
}) {
  for (let a = o.from; a <= o.until; a += o.chunk) {
    const b = a + o.chunk - 1n < o.until ? a + o.chunk - 1n : o.until;
    for (let i = 0; i < o.to.length; i += ADDR_BATCH) {
      const logs = await o.client.getLogs({ address: o.token, event: TRANSFER, args: { to: o.to.slice(i, i + ADDR_BATCH) as Address[] }, fromBlock: a, toBlock: b });
      for (const l of logs) {
        if (l.args.to == null || l.args.value == null) continue;
        o.onLog({ ref: `${l.transactionHash}:${l.logIndex}`, to: l.args.to.toLowerCase(), amount: Number(formatUnits(l.args.value, o.decimals)), block: l.blockNumber! });
      }
    }
    o.onChunkDone?.(b);
  }
}
