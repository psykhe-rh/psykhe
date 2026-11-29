// Every name the engine shows or sets lives here, so a rebrand is one file.
export const BRAND = {
  name: "Psykhe",
  slug: "psykhe", // cookie, header, key and db file prefix
  ticker: "$PSYK",
  chain: "Robinhood Chain",
  chainId: Number(process.env.NEXT_PUBLIC_CHAIN_ID || 4663),
  initialSupply: "1,000,000,000",
  holderMinUsd: Number(process.env.HOLDER_MIN_USD || 20),
  npm: "https://www.npmjs.com/package/psykhe",
  github: "https://github.com/psykhe-rh/psykhe",
  cli: "npx psykhe",
  x: "https://x.com/psykhe_rh",
  contractPlaceholder: process.env.NEXT_PUBLIC_CONTRACT || "[CONTRACT ADDRESS]",
};

const S = BRAND.slug;
export const COOKIE = { session: `${S}_session`, trial: `${S}_trial`, admin: `${S}_admin` };
export const KEY_PREFIX = `${S}_`;
// response headers carrying the per-call receipt
export const HDR = { charged: `X-${cap(S)}-Charged`, held: `X-${cap(S)}-Held`, list: `X-${cap(S)}-List` };
function cap(s: string) { return s[0].toUpperCase() + s.slice(1); }
