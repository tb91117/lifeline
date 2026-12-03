"use client";

import { useEffect, useMemo, useState } from "react";
import type { WalletRisk, SubaccountView } from "@/lib/risk/wallet";
import type { SubaccountRisk } from "@/lib/risk/evaluate";
import { usePolling } from "@/lib/usePolling";
import { distanceStatus, pct, price, shortAddr, usd } from "@/lib/format";
import { Card, Kpi, Skeleton, StatusDot, TierBadge } from "./ui";
import { AlertSettings } from "./AlertSettings";

export function WalletView({ address }: { address: string }) {
  const { data, error, updatedAt } = usePolling<WalletRisk>(`/api/wallet/${address}`, 15_000);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <div className="text-xs text-ink-2">Wallet</div>
          <h1 className="text-xl font-semibold font-mono break-all">{address}</h1>
        </div>
        <div className="ml-auto flex gap-2 text-sm">
          <a
            className="rounded-md border border-border px-3 py-1.5 hover:bg-surface-2"
            href={`https://solscan.io/account/${address}`}
            target="_blank"
            rel="noreferrer"
          >
            Solscan ↗
          </a>
          <a
            className="rounded-md border border-border px-3 py-1.5 hover:bg-surface-2"
            href="https://phoenix.trade"
            target="_blank"
            rel="noreferrer"
          >
            Open Phoenix ↗
          </a>
        </div>
      </div>
      <div className="text-xs text-ink-3">
        {error ? (
          <span style={{ color: "var(--status-serious)" }}>Update failed: {error}</span>
        ) : updatedAt ? (
          <>Live · refreshed {new Date(updatedAt).toLocaleTimeString()} · updates every 15s</>
        ) : (
          "Loading positions…"
        )}
      </div>

      {!data && !error && <Skeleton className="h-64" />}

      {data && data.subaccounts.length === 0 && (
        <Card>
          <p className="text-ink-2">
            No open Phoenix positions for {shortAddr(address)}. Lifeline tracks wallets with open perp positions; open one on
            Phoenix and it shows up here within seconds.
          </p>
        </Card>
      )}

      {data && data.subaccounts.length > 0 && <AlertSettings address={address} wallet={data} />}

      {data?.subaccounts.map((s) => (
        <SubaccountCard key={s.trader} address={address} sub={s} />
      ))}
    </div>
  );
}

function HealthMeter({ score }: { score: number }) {
  const clamped = Math.min(1000, Math.max(0, score));
  const color =
    score >= 1000
      ? "var(--status-critical)"
      : score >= 700
        ? "var(--status-serious)"
        : score >= 400
          ? "var(--status-warning)"
          : "var(--status-good)";
  return (
    <div>
      <div className="flex text-xs text-ink-2">
        <span>Risk score</span>
        <span className="ml-auto num text-ink">{score} / 1000</span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-surface-2 overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={1000} aria-valuenow={score}>
        <div className="h-full rounded-full" style={{ width: `${clamped / 10}%`, background: color }} />
      </div>
      <div className="flex text-[10px] text-ink-3 mt-1">
        <span>0 safe</span>
        <span className="ml-auto">1000 = liquidation</span>
      </div>
    </div>
  );
}

function SubaccountCard({ address, sub }: { address: string; sub: SubaccountView }) {
  const [shocks, setShocks] = useState<Record<string, number>>({});
  const [whatIf, setWhatIf] = useState<SubaccountRisk | null>(null);
  const active = Object.values(shocks).some((v) => v !== 0);

  useEffect(() => {
    if (!active) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/wallet/${address}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ shocks }),
          signal: ctrl.signal,
        });
        if (!res.ok) return;
        const body = (await res.json()) as { subaccounts: SubaccountRisk[] };
        setWhatIf(body.subaccounts.find((x) => x.subaccountIndex === sub.subaccountIndex) ?? null);
      } catch {}
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [shocks, active, address, sub.subaccountIndex]);

  const shown = active ? whatIf : null;
  const view = shown ?? sub;
  const driftBySymbol = useMemo(() => new Map(sub.fundingDrift.map((d) => [d.symbol, d])), [sub.fundingDrift]);

  return (
    <Card
      title={
        <span className="flex items-center gap-3">
          {sub.subaccountIndex === 0 ? "Cross-margin account" : `Subaccount ${sub.subaccountIndex}`}
          <TierBadge tier={view.riskTier} />
          {shown && <span className="text-xs rounded-full bg-surface-2 px-2 py-0.5 text-accent">what-if</span>}
        </span>
      }
    >
      <div className="grid gap-3 md:grid-cols-4">
        <div className="md:col-span-1 rounded-xl border border-border p-4">
          <HealthMeter score={view.riskScore} />
        </div>
        <Kpi label="Effective collateral" value={usd(view.effectiveCollateralUsd, { cents: true })} hint={`Deposited ${usd(view.collateralUsd, { cents: true })}`} />
        <Kpi
          label="Buffer before liquidation"
          value={usd(view.bufferUsd, { cents: true })}
          hint={`Maintenance margin ${usd(view.maintenanceMarginUsd, { cents: true })}`}
          tone={view.bufferUsd <= 0 ? "var(--status-critical)" : undefined}
        />
        <Kpi
          label="Funding per day"
          value={usd(view.fundingPerDayUsd, { cents: true })}
          hint={
            sub.daysToLiquidationFromFunding != null
              ? `Flat prices: funding alone liquidates you in ${sub.daysToLiquidationFromFunding < 1 ? "<1" : Math.round(sub.daysToLiquidationFromFunding)} days`
              : view.fundingPerDayUsd > 0
                ? "You are being paid funding"
                : "No funding drag"
          }
        />
      </div>

      <div className="overflow-x-auto -mx-4 mt-4">
        <table className="w-full text-sm num">
          <thead className="text-xs text-ink-2">
            <tr className="text-right">
              <th className="text-left font-normal px-4 py-2">Position</th>
              <th className="font-normal px-2">Size</th>
              <th className="font-normal px-2">Entry</th>
              <th className="font-normal px-2">Mark</th>
              <th className="font-normal px-2">Liq. price</th>
              <th className="text-left font-normal px-2 w-48">Distance to liquidation</th>
              <th className="font-normal px-2">uPnL</th>
              <th className="font-normal px-4">Liq. in 7d (funding)</th>
            </tr>
          </thead>
          <tbody>
            {view.positions.map((p) => {
              const st = distanceStatus(p.distancePct);
              const drift = driftBySymbol.get(p.symbol);
              const w = p.distancePct == null ? 100 : Math.max(0, Math.min(100, p.distancePct * 2));
              return (
                <tr key={p.symbol} className="text-right border-t border-border">
                  <td className="text-left px-4 py-2">
                    <span className="font-medium">{p.symbol}</span>{" "}
                    <span style={{ color: p.side === "long" ? "var(--series-long)" : "var(--series-short)" }}>
                      {p.side}
                    </span>
                  </td>
                  <td className="px-2">
                    {usd(p.notionalUsd)}
                    <div className="text-xs text-ink-3">{p.sizeBase.toLocaleString("en-US", { maximumFractionDigits: 4 })}</div>
                  </td>
                  <td className="px-2">{price(p.entryPriceUsd)}</td>
                  <td className="px-2">{price(p.markPriceUsd)}</td>
                  <td className="px-2 font-medium">{price(p.liquidationPriceUsd)}</td>
                  <td className="px-2 text-left">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-20 rounded-full bg-surface-2 overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${w}%`, background: st.color }} />
                      </div>
                      <span className="w-14">{pct(p.distancePct)}</span>
                      <StatusDot label={st.label} color={st.color} />
                    </div>
                  </td>
                  <td className="px-2" style={{ color: p.unrealizedPnlUsd >= 0 ? "var(--status-good)" : "var(--status-critical)" }}>
                    {p.unrealizedPnlUsd >= 0 ? "+" : ""}
                    {usd(p.unrealizedPnlUsd, { cents: true })}
                  </td>
                  <td className="px-4 text-ink-2">{drift?.in7d != null ? price(drift.in7d) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {sub.fixes.length > 0 && !shown && (
        <div className="mt-4 rounded-lg border border-border bg-surface-2 p-3 text-sm">
          <div className="font-medium">How to get safe</div>
          <ul className="mt-1 space-y-1 text-ink-2">
            {sub.fixes.map((f) => (
              <li key={f.symbol}>
                Deposit <span className="text-ink num">{usd(f.depositUsd, { cents: true })}</span> USDC to move your{" "}
                {f.symbol} liquidation {f.targetDistancePct}% away from the current price.
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 border-t border-border pt-4">
        <div className="text-sm font-medium">What if prices move?</div>
        <div className="grid gap-3 md:grid-cols-3 mt-2">
          {sub.positions.map((p) => (
            <label key={p.symbol} className="block">
              <div className="flex text-xs">
                <span className="text-ink-2">{p.symbol}</span>
                <span className="ml-auto num">
                  {pct(shocks[p.symbol] ?? 0, 0, true)} →{" "}
                  {price(p.markPriceUsd * (1 + (shocks[p.symbol] ?? 0) / 100))}
                </span>
              </div>
              <input
                type="range"
                min={-50}
                max={50}
                value={shocks[p.symbol] ?? 0}
                onChange={(e) => setShocks((s) => ({ ...s, [p.symbol]: Number(e.target.value) }))}
                className="w-full"
                aria-label={`${p.symbol} price move`}
              />
            </label>
          ))}
        </div>
        {active && (
          <button onClick={() => setShocks({})} className="mt-2 text-xs text-ink-2 hover:text-ink underline">
            Reset to live prices
          </button>
        )}
      </div>
    </Card>
  );
}
