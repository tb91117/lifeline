"use client";

import { useEffect, useMemo, useState } from "react";
import type { MarketRiskSummary, StressResult } from "@/lib/risk/market";
import { pct, usd } from "@/lib/format";
import { Card } from "./ui";

const PRESETS = [
  { label: "Crypto −10%", crypto: -10, equities: 0 },
  { label: "Crypto −25%", crypto: -25, equities: 0 },
  { label: "Risk-off: crypto −15%, stocks −5%", crypto: -15, equities: -5 },
  { label: "Short squeeze: crypto +20%", crypto: 20, equities: 0 },
];

/**
 * Exchange-wide stress test: move whole asset classes and re-run Phoenix's
 * margin math on every account (cross-margin included).
 */
export function StressPanel({ markets }: { markets: MarketRiskSummary[] }) {
  const [crypto, setCrypto] = useState(-10);
  const [equities, setEquities] = useState(0);
  const [result, setResult] = useState<StressResult | null>(null);
  const [loading, setLoading] = useState(false);

  const shocks = useMemo(() => {
    const s: Record<string, number> = {};
    for (const m of markets) {
      if (m.assetClass === "crypto" && crypto !== 0) s[m.symbol] = crypto;
      if (m.assetClass === "equities" && equities !== 0) s[m.symbol] = equities;
    }
    return s;
  }, [markets, crypto, equities]);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch("/api/stress", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ shocks }),
          signal: ctrl.signal,
        });
        if (res.ok) setResult(await res.json());
      } catch {
        /* aborted or offline: keep last result */
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [shocks]);

  return (
    <Card
      title="Stress test the whole exchange"
      subtitle="Move prices and re-run Phoenix margin math on every open account, cross-margin included."
    >
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-4 min-w-0">
          <Slider label="Crypto" value={crypto} onChange={setCrypto} />
          <Slider label="Stocks" value={equities} onChange={setEquities} />
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                onClick={() => {
                  setCrypto(p.crypto);
                  setEquities(p.equities);
                }}
                className="text-xs rounded-full border border-border px-2.5 py-1 text-ink-2 hover:text-ink hover:bg-surface-2"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className={`min-w-0 ${loading ? "opacity-60 transition-opacity" : "transition-opacity"}`}>
          {result ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-xs text-ink-2">Accounts liquidated</div>
                  <div className="text-2xl font-semibold num">{result.liquidatedAccounts}</div>
                </div>
                <div>
                  <div className="text-xs text-ink-2" title="Total size of positions in accounts that become liquidatable. Phoenix liquidates in steps, so the amount actually closed can be smaller.">Notional at liquidation (max)</div>
                  <div className="text-2xl font-semibold num">{usd(result.liquidatedNotionalUsd, { compact: true })}</div>
                </div>
              </div>
              <div className="text-xs text-ink-3 mt-1">
                {result.newlyAtRisk} more account{result.newlyAtRisk === 1 ? "" : "s"} would drop below initial margin.
              </div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {result.bySymbol.slice(0, 5).map((r) => (
                  <li key={r.symbol + r.side} className="flex items-center gap-2">
                    <span
                      className="inline-block size-2 rounded-sm"
                      style={{ background: r.side === "long" ? "var(--series-long)" : "var(--series-short)" }}
                    />
                    <span className="font-medium">{r.symbol}</span>
                    <span className="text-ink-2">{r.side}s</span>
                    <span className="ml-auto num">{usd(r.notionalUsd, { compact: true })}</span>
                    <span className="text-ink-3 text-xs w-20 text-right">
                      {r.accounts} acct{r.accounts === 1 ? "" : "s"}
                    </span>
                  </li>
                ))}
                {result.bySymbol.length === 0 && <li className="text-ink-3">Nobody gets liquidated at these prices.</li>}
              </ul>
            </>
          ) : (
            <div className="text-sm text-ink-3">Running…</div>
          )}
        </div>
      </div>
    </Card>
  );
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <div className="flex text-sm">
        <span className="text-ink-2">{label}</span>
        <span className="ml-auto font-medium num">{pct(value, 0, true)}</span>
      </div>
      <input
        type="range"
        min={-40}
        max={40}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full mt-1"
        aria-label={`${label} price move`}
      />
    </label>
  );
}
