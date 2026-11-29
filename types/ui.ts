// The page's data contracts. Landing fills them from the engine; chapters only render them.
export type PanelId = "models" | "chat" | "console" | "privacy" | "token";

export type HeroMetrics = {
  answering: number | null; // models that answered the last health check
  total: number | null;
  cheapestPer1M: number | null; // USD per 1M input tokens, cheapest chat model
};

export type ModuleCard = {
  id: string;
  name: string;
  host: string;
  kind: "chat" | "image" | "video" | "music";
  price: string; // already formatted, e.g. "$0.05 / $0.20 per 1M"
  sortPrice: number; // USD, for ordering cheapest first
  live: boolean | null;
  free: boolean;
};

export type LiveMetadata = {
  hosts: { name: string; ok: boolean }[];
  chain: string;
  deletedAfterDays: number | null;
  chatLive: (boolean | null)[]; // one square per chat model
};

export type GalleryArtifact = {
  id: PanelId;
  label: string;
  body: string;
  cta: string;
  img: string; // a portrait from the collection
  alt: string;
};

export type Kind = "chat" | "image" | "video" | "music";
/** A question asked from the hero; the chat panel picks it up and runs it. `n` makes each ask unique. */
export type Seed = { kind: Kind; model: string; text: string; n: number; own?: boolean };
