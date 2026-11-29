import { BRAND } from "@/lib/brand";

/**
 * The Psykhe emblem: an arch on two fluted columns framing a compass rose, an ivory star at its heart.
 * Small sizes use the reduced mark (arch, columns, four points, star) so it stays clear; the full
 * emblem, with its rings and ticks, is for 56 px and up. Both are drawn by tools/build-emblem.py.
 */
export function Mark({ size = 30, full }: { size?: number; full?: boolean }) {
  const big = full ?? size >= 56;
  return <img src={big ? "/brand/emblem.svg" : "/brand/mark.svg"} width={size} height={size} alt="" aria-hidden="true" decoding="async" style={{ display: "block", flex: "none" }} />;
}

export function Wordmark() {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10, fontFamily: "var(--font-serif)", fontWeight: 700, fontSize: 26, letterSpacing: "-0.01em" }}>
      <Mark size={28} />
      {BRAND.name}
    </span>
  );
}
