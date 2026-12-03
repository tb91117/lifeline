"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { ExchangeRisk } from "@/lib/risk/market";
import { usePolling } from "@/lib/usePolling";
import { pct, price, shortAddr, usd } from "@/lib/format";
import { Card, Kpi, Skeleton, TierBadge } from "./ui";
import { LiquidationLadder } from "./LiquidationLadder";
import { StressPanel } from "./StressPanel";

export function RadarView() {
  const { data, error, updatedAt } = usePolling<ExchangeRisk>("/api/exchange", 15_000);
  const [selected, setSelected] = useState<string | null>(null);
  const [range, setRange] = useState(25);
  const [query, setQuery] = useState("");

  const market = useMemo(() => {
    if (!data) return null;
    return data.markets.find((m) => m.symbol === (selected ?? "SOL")) ?? data.markets[0];
  }, [data, selected]);

  const rows = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toUpperCase();
    return data.markets.filter((m) => !q || m.symbol.includes(q) || m.name.toUpperCase().includes(q));
  }, [data, query]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">See your liquidation coming.</h1>
        <p className="text-ink-2 mt-2 max-w-2xl">
          Lifeline reads every open position on Phoenix straight from Solana and runs Phoenix&apos;s own margin math on
          each one. Check how close your positions are to liquidation, get a Telegram message before it happens, and
          see where the whole exchange would break.
        </p>
        <div className="flex flex-wrap gap-2 mt-4">
          <Link
            href="/wallet"
            className="rounded-md bg-accent text-black font-medium px-4 py-2 text-sm hover:opacity-90"
          >
            Check my positions →
          </Link>
          <a href="#how" className="rounded-md border border-border px-4 py-2 text-sm hover:bg-surface-2">
            How it works
          </a>
        </div>
        <div className="text-xs text-ink-3 mt-2">
          {error ? (
            <span style={{ color: "var(--status-serious)" }}>Update failed: {error}. Showing last data.</span>
          ) : updatedAt ? (
            <>Live · slot {data?.slot} · refreshed {new Date(updatedAt).toLocaleTimeString()}</>
          ) : (
            "Loading on-chain state…"
          )}
        </div>
      </div>

      {data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi
            label="Open positions tracked"
            value={usd(data.totals.openNotionalUsd, { compact: true })}
            hint={`${data.totals.accountsWithPositions} accounts, ${data.markets.length} markets`}
          />
          <Kpi
            label="Within 5% of liquidation"
            value={usd(data.totals.atRisk5PctUsd, { compact: true })}
            hint="Notional a 5% move would liquidate"
          />
          <Kpi
            label="Within 10% of liquidation"
            value={usd(data.totals.atRisk10PctUsd, { compact: true })}
            hint="Notional a 10% move would liquidate"
          />
          <Kpi
            label="Accounts below initial margin"
            value={data.totals.accountsAtRisk}
            hint="Can't add risk; closest to the edge"
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      )}

      {market && (
        <Card
          title={
            <span className="flex items-center gap-2">
              {market.symbol} liquidation ladder
              <span className="text-ink-3 font-normal">{market.name}</span>
            </span>
          }
          subtitle={`${usd(market.atRisk5PctUsd, { compact: true })} liquidates within 5% of the mark, ${usd(market.atRisk10PctUsd, { compact: true })} within 10%.`}
          right={
            <div className="flex gap-1">
              {[10, 25, 50].map((r) => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={`text-xs rounded-md px-2 py-1 border ${range === r ? "border-accent text-ink" : "border-border text-ink-2"}`}
                >
                  ±{r}%
                </button>
              ))}
            </div>
          }
        >
          <LiquidationLadder levels={market.levels} mark={market.markPriceUsd} rangePct={range} symbol={market.symbol} />
        </Card>
      )}

      {data && <StressPanel markets={data.markets} />}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card
          className="lg:col-span-3"
          title="Markets"
          subtitle="Click a market to see its ladder."
          right={
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              className="text-sm bg-surface-2 border border-border rounded-md px-2 py-1 w-28"
              aria-label="Search markets"
            />
          }
        >
          <div className="overflow-x-auto max-h-[28rem] overflow-y-auto -mx-4">
            <table className="w-full text-sm num">
              <thead className="text-xs text-ink-2 sticky top-0 bg-surface-1">
                <tr className="text-right">
                  <th className="text-left font-normal px-4 py-2">Market</th>
                  <th className="font-normal px-2">Mark</th>
                  <th className="font-normal px-2">24h</th>
                  <th className="font-normal px-2">Funding 8h</th>
                  <th className="font-normal px-2">Longs</th>
                  <th className="font-normal px-2">Shorts</th>
                  <th className="font-normal px-4">≤10% to liq.</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr
                    key={m.symbol}
                    onClick={() => setSelected(m.symbol)}
                    className={`text-right border-t border-border cursor-pointer hover:bg-surface-2 ${market?.symbol === m.symbol ? "bg-surface-2" : ""}`}
                  >
                    <td className="text-left px-4 py-2 font-medium">{m.symbol}</td>
                    <td className="px-2">{price(m.markPriceUsd)}</td>
                    <td className="px-2 text-ink-2">{pct(m.change24hPct, 1, true)}</td>
                    <td className="px-2 text-ink-2">{pct(m.fundingRate8h * 100, 4, true)}</td>
                    <td className="px-2">{usd(m.longNotionalUsd, { compact: true })}</td>
                    <td className="px-2">{usd(m.shortNotionalUsd, { compact: true })}</td>
                    <td className="px-4">{m.atRisk10PctUsd > 0 ? usd(m.atRisk10PctUsd, { compact: true }) : <span className="text-ink-3">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="lg:col-span-2" title="Closest to the edge" subtitle="Accounts ranked by Phoenix risk score (1000 = liquidation).">
          <div className="-mx-4">
            <table className="w-full text-sm num">
              <thead className="text-xs text-ink-2">
                <tr>
                  <th className="text-left font-normal px-4 py-2">Account</th>
                  <th className="text-left font-normal px-2">Status</th>
                  <th className="text-right font-normal px-4">Score</th>
                </tr>
              </thead>
              <tbody>
                {data?.accounts.slice(0, 10).map((a) => (
                  <tr key={a.trader} className="border-t border-border hover:bg-surface-2">
                    <td className="px-4 py-2">
                      {a.authority ? (
                        <Link href={`/wallet/${a.authority}`} className="font-mono hover:underline">
                          {shortAddr(a.authority)}
                        </Link>
                      ) : (
                        <span className="font-mono">{shortAddr(a.trader)}</span>
                      )}
                      <div className="text-xs text-ink-3">
                        {a.positions
                          .slice(0, 2)
                          .map((p) => `${p.side} ${p.symbol}`)
                          .join(", ")}
                      </div>
                    </td>
                    <td className="px-2">
                      <TierBadge tier={a.riskTier} />
                    </td>
                    <td className="px-4 text-right">{a.riskScore}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
