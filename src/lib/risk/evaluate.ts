import type { MarginCalculator, SubaccountMarginInputs } from "@ellipsis-labs/rise";
import { QUOTE_LOTS_PER_USD } from "../phoenix/config";
import type { MarketsSnapshot } from "../phoenix/markets";

export type RiskTier =
  | "safe"
  | "atRisk"
  | "cancellable"
  | "liquidatable"
  | "backstopLiquidatable"
  | "highRisk";

export const LIQUIDATABLE_TIERS: ReadonlySet<string> = new Set([
  "liquidatable",
  "backstopLiquidatable",
  "highRisk",
]);

export interface PositionRisk {
  symbol: string;
  side: "long" | "short";
  sizeBase: number;
  notionalUsd: number;
  entryPriceUsd: number;
  markPriceUsd: number;
  liquidationPriceUsd: number | null;
  /** Percent the mark must move against the position to hit liquidation. */
  distancePct: number | null;
  unrealizedPnlUsd: number;
  /** Funding this position pays (negative) or earns (positive) per day at the current rate. */
  fundingPerDayUsd: number;
}

export interface SubaccountRisk {
  subaccountIndex: number;
  riskTier: RiskTier;
  /** ~1000 = at the liquidation boundary (Phoenix convention). */
  riskScore: number;
  collateralUsd: number;
  effectiveCollateralUsd: number;
  maintenanceMarginUsd: number;
  initialMarginUsd: number;
  /** effective collateral minus maintenance margin. */
  bufferUsd: number;
  unrealizedPnlUsd: number;
  unsettledFundingUsd: number;
  fundingPerDayUsd: number;
  /** If prices stay flat, days until funding alone eats the buffer (null if not paying). */
  daysToLiquidationFromFunding: number | null;
  positions: PositionRisk[];
}

const usd = (lots: string | bigint | number) => Number(lots) / QUOTE_LOTS_PER_USD;

export function riskScore(effectiveUsd: number, maintenanceUsd: number): number {
  if (maintenanceUsd <= 0) return 0;
  if (effectiveUsd <= 0) return Math.round(1000 + Math.min(1000, (Math.abs(effectiveUsd) / maintenanceUsd) * 100));
  return Math.round((maintenanceUsd / effectiveUsd) * 1000);
}

export function evaluateSubaccount(
  inputs: SubaccountMarginInputs,
  calc: MarginCalculator,
  snap: MarketsSnapshot,
): SubaccountRisk {
  const margin = calc.computeSubaccountMarginFromInputs(inputs);
  const liq = calc.computeSubaccountLiquidationPricesFromInputs(inputs);
  const liqBySymbol = new Map(liq.positions.map((p) => [p.symbol, p]));
  const t = margin.margin;

  const positions: PositionRisk[] = [];
  for (const mm of margin.marketMargins) {
    const base = BigInt(mm.basePositionLots);
    if (base === 0n) continue;
    const info = snap.bySymbol.get(mm.symbol);
    if (!info) continue;
    const sizeBase = Number(base) / 10 ** info.baseLotsDecimals;
    const side = base > 0n ? "long" : "short";
    const lp = liqBySymbol.get(mm.symbol);
    const liqPrice = lp?.liquidationPriceUsd ?? null;
    const mark = info.markPrice;
    const distancePct =
      liqPrice == null || liqPrice <= 0
        ? null
        : side === "long"
          ? ((mark - liqPrice) / mark) * 100
          : ((liqPrice - mark) / mark) * 100;
    // Hourly payment = size * index * F / 8; longs pay when F > 0.
    const fundingPerDayUsd = -sizeBase * info.indexPrice * info.fundingRate8h * 3;
    positions.push({
      symbol: mm.symbol,
      side,
      sizeBase: Math.abs(sizeBase),
      notionalUsd: Math.abs(sizeBase) * mark,
      entryPriceUsd: lp?.entryPriceUsd ?? 0,
      markPriceUsd: mark,
      liquidationPriceUsd: liqPrice,
      distancePct,
      unrealizedPnlUsd: usd(mm.unrealizedPnlQuoteLots),
      fundingPerDayUsd,
    });
  }

  const effective = usd(t.effectiveCollateralQuoteLots);
  const maintenance = usd(t.maintenanceMarginQuoteLots);
  const buffer = effective - maintenance;
  const fundingPerDay = positions.reduce((s, p) => s + p.fundingPerDayUsd, 0);
  return {
    subaccountIndex: inputs.subaccountIndex,
    riskTier: t.riskTier as RiskTier,
    riskScore: riskScore(effective, maintenance),
    collateralUsd: usd(t.collateralBalanceQuoteLots),
    effectiveCollateralUsd: effective,
    maintenanceMarginUsd: maintenance,
    initialMarginUsd: usd(t.initialMarginQuoteLots),
    bufferUsd: buffer,
    unrealizedPnlUsd: usd(t.unrealizedPnlQuoteLots),
    unsettledFundingUsd: usd(t.unsettledFundingQuoteLots),
    fundingPerDayUsd: fundingPerDay,
    daysToLiquidationFromFunding:
      fundingPerDay < 0 && buffer > 0 ? buffer / -fundingPerDay : null,
    positions: positions.sort((a, b) => b.notionalUsd - a.notionalUsd),
  };
}
