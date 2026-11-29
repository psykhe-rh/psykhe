import { newNonce } from "@/lib/auth";
import { CHAIN_ID } from "@/lib/chain";
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ nonce: newNonce(), chainId: CHAIN_ID });
}
