import { getContract, isPlaceholder } from "@/lib/settings";
import { tokenSupplyLabel, HOLDER_CREDIT_ON } from "@/lib/chain";
import { BRAND } from "@/lib/brand";
export const dynamic = "force-dynamic";

/** Public: the live contract (null before launch) and its on-chain supply. */
export async function GET() {
  const ca = getContract();
  const live = !isPlaceholder(ca);
  return Response.json({ contract: live ? ca : null, ticker: BRAND.ticker, supply: (live && (await tokenSupplyLabel())) || BRAND.initialSupply, holderCredit: HOLDER_CREDIT_ON });
}
