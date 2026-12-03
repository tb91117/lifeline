"use client";

import { useMemo, useState } from "react";
import type { LiquidationLevel } from "@/lib/risk/market";
import { pct, price, usd } from "@/lib/format";

const W = 760;
const H = 240;
const PAD = { l: 8, r: 8, t: 16, b: 28 };

interface Bucket {
  lo: number;
  hi: number;
  side: "long" | "short";
  notional: number;
  count: number;
  cumulative: number;
}

/**
 * Liquidation ladder: where open positions liquidate relative to the current
 * mark. Longs liquidate below the mark (left), shorts above it (right). Each
 * bar is the notional that liquidates inside that price band.
 */
export function LiquidationLadder({
  levels,
  mark,
  rangePct,
  symbol,
}: {
  levels: LiquidationLevel[];
  mark: number;
  rangePct: number;
  symbol: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const nBuckets = 40;

  const buckets = useMemo<Bucket[]>(() => {
    const lo = mark * (1 - rangePct / 100);
    const hi = mark * (1 + rangePct / 100);
    const step = (hi - lo) / nBuckets;
    const out: Bucket[] = Array.from({ length: nBuckets }, (_, i) => {
      const bLo = lo + i * step;
      const bHi = bLo + step;
      return { lo: bLo, hi: bHi, side: bHi <= mark ? "long" : "short", notional: 0, count: 0, cumulative: 0 };
    });
    for (const l of levels) {
      const p = l.liquidationPriceUsd;
      if (p < lo || p >= hi) continue;
      const i = Math.min(nBuckets - 1, Math.floor((p - lo) / step));
      out[i].notional += l.notionalUsd;
      out[i].count += 1;
    }
    // Cumulative from the mark outward: "if price reaches this band".
    const mid = nBuckets / 2;
    let acc = 0;
    for (let i = mid - 1; i >= 0; i--) out[i].cumulative = acc += out[i].notional;
    acc = 0;
    for (let i = mid; i < nBuckets; i++) out[i].cumulative = acc += out[i].notional;
    return out;
  }, [levels, mark, rangePct]);

  const max = Math.max(1, ...buckets.map((b) => b.notional));
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const bw = plotW / nBuckets;
  const x = (i: number) => PAD.l + i * bw;
  const y = (v: number) => PAD.t + plotH - (v / max) * plotH;
  const markX = PAD.l + plotW / 2;
  const any = buckets.some((b) => b.notional > 0);
  const hb = hover != null ? buckets[hover] : null;

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center gap-4 text-xs text-ink-2 mb-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: "var(--series-long)" }} />
          Longs liquidate (price falls)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm" style={{ background: "var(--series-short)" }} />
          Shorts liquidate (price rises)
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto"
        role="img"
        aria-label={`${symbol} liquidation ladder within ${rangePct}% of the mark price`}
        onMouseLeave={() => setHover(null)}
      >
        {/* baseline */}
        <line x1={PAD.l} x2={W - PAD.r} y1={PAD.t + plotH} y2={PAD.t + plotH} stroke="var(--border)" />
        {buckets.map((b, i) => {
          const h = (b.notional / max) * plotH;
          const color = b.side === "long" ? "var(--series-long)" : "var(--series-short)";
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              {/* hit target: full column */}
              <rect x={x(i)} y={PAD.t} width={bw} height={plotH} fill="transparent" />
              {b.notional > 0 && (
                <rect
                  x={x(i) + 1}
                  y={y(b.notional)}
                  width={bw - 2}
                  height={Math.max(2, h)}
                  rx={2}
                  fill={color}
                  opacity={hover == null || hover === i ? 1 : 0.45}
                />
              )}
            </g>
          );
        })}
        {/* mark line */}
        <line x1={markX} x2={markX} y1={PAD.t - 6} y2={PAD.t + plotH} stroke="var(--text-secondary)" strokeDasharray="3 3" />
        <text x={markX} y={PAD.t - 6} textAnchor="middle" fontSize="10" fill="var(--text-secondary)">
          mark {price(mark)}
        </text>
        {/* x labels */}
        {[0, 0.25, 0.75, 1].map((f) => {
          const pctMove = (f - 0.5) * 2 * rangePct;
          const px = PAD.l + f * plotW;
          return (
            <text
              key={f}
              x={px}
              y={H - 8}
              textAnchor={f === 0 ? "start" : f === 1 ? "end" : "middle"}
              fontSize="10"
              fill="var(--text-muted)"
            >
              {price(mark * (1 + pctMove / 100))} ({pct(pctMove, 0, true)})
            </text>
          );
        })}
        {!any && (
          <text x={W / 2} y={H / 2} textAnchor="middle" fontSize="12" fill="var(--text-muted)">
            No liquidations within ±{rangePct}% of the mark
          </text>
        )}
      </svg>
      {hb && hb.notional > 0 && (
        <div
          className="pointer-events-none absolute top-8 z-10 rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs shadow-lg"
          style={{
            left: `${Math.min(70, Math.max(0, ((x(hover!) + bw / 2) / W) * 100 - 15))}%`,
          }}
        >
          <div className="font-medium">
            {price(hb.lo)} – {price(hb.hi)}
          </div>
          <div className="text-ink-2 mt-1">
            {hb.side === "long" ? "Longs" : "Shorts"} liquidating here: <span className="text-ink num">{usd(hb.notional)}</span> ({hb.count}{" "}
            {hb.count === 1 ? "position" : "positions"})
          </div>
          <div className="text-ink-2">
            If price reaches this band: <span className="text-ink num">{usd(hb.cumulative)}</span> liquidated in total
          </div>
        </div>
      )}
    </div>
  );
}
