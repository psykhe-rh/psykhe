import { db, meta, setMeta } from "./db";
import { BRAND } from "./brand";

/** Live token contract: set in /admin, else the env placeholder. */
export const getContract = () => meta("contract") || BRAND.contractPlaceholder;
export const isPlaceholder = (ca: string) => !ca || ca.startsWith("[");
export function setContract(ca: string | null) {
  if (ca) setMeta("contract", ca);
  else db.prepare("delete from meta where k = 'contract'").run();
}
