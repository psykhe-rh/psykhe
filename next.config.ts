import type { NextConfig } from "next";

// Never moved under /console or /chat: API, assets, files with an extension, paths already in the section.
// Not "any dot": model ids like flux.1-schnell have dots.
const KEEP = "(?!api(?:/|$)|v1(?:/|$)|_next(?:/|$)|console(?:/|$)|chat(?:/|$)|admin(?:/|$)|.*\\.(?:png|jpe?g|webp|gif|svg|ico|txt|xml|webmanifest|woff2?|css|js|map|mp4|wav)$)";

const config: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  output: "standalone",
  // the deploy sets BUILD_SHA so anyone can match the live build to a commit
  env: { NEXT_PUBLIC_BUILD_SHA: process.env.BUILD_SHA || "" },
  // console.<domain> → /console/*, chat.<domain> → /chat, as internal rewrites (work behind a TLS proxy)
  async rewrites() {
    return {
      beforeFiles: (["console", "chat"] as const).flatMap((sub) => [
        { source: "/", has: [{ type: "host" as const, value: `${sub}\\..+` }], destination: `/${sub}` },
        { source: `/:path(${KEEP}.+)`, has: [{ type: "host" as const, value: `${sub}\\..+` }], destination: `/${sub}/:path` },
      ]),
    };
  },
};
export default config;
