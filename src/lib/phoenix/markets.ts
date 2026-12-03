import {
  createMarginCalculator,
  priceUsdToTicksWithMarketParams,
  spotCollateralParamsFromAssets,
  type MarginCalculator,
  type MarketParams,
  type SpotCollateralParams,
} from "@ellipsis-labs/rise";
import { phoenix } from "./client";
import { PHOENIX_API_URL } from "./config";

/** Subset of GET /v1/view/exchange/markets we rely on. */
interface ApiMarket {
  symbol: string;
  assetId: number;
  marketStatus: string;
  metadata?: { name?: string; assetClass?: string; logoUri?: string };
  tickSize: number;
  baseLotsDecimals: number;
  leverageTiers: {
    maxLeverage: number;
    maxSizeBaseLots: number | string;
    limitOrderRiskFactorBps: number;
  }[];
  riskFactors: {
    maintenanceBps: number;
    backstopBps: number;
    highRiskBps: number;
    upnlBps: number;
    upnlForWithdrawalsBps: number;
    cancelOrderBps: number;
  };
  isolatedOnly: boolean;
  statsSnapshot?: { cumulativeFundingRate?: string };
}

/** Subset of GET /v1/markets/stats/latest rows. */
interface ApiStats {
  symbol: string;
  mark_price: number;
  oracle_price: number;
  prev_day_mark_price?: number;
  open_interest?: number;
  day_volume_usd?: number;
  /** Percent per 8h (0.01 = 0.01%). Positive: longs pay shorts. */
  eight_hour_funding_rate?: number;
}

export interface MarketInfo {
  symbol: string;
  assetId: number;
  name: string;
  assetClass: string;
  logoUri?: string;
  tickSize: number;
  baseLotsDecimals: number;
  markPrice: number;
  indexPrice: number;
  prevDayMarkPrice?: number;
  openInterestBase: number;
  dayVolumeUsd: number;
  /** 8h funding rate as a fraction (0.0001 = 0.01%). Positive: longs pay. */
  fundingRate8h: number;
  maxLeverage: number;
  maintenanceBps: number;
  cumulativeFundingRate: bigint;
  params: MarketParams;
}

export interface MarketsSnapshot {
  fetchedAt: number;
  markets: MarketInfo[];
  bySymbol: Map<string, MarketInfo>;
  byAssetId: Map<number, MarketInfo>;
  spotCollaterals: SpotCollateralParams[];
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(PHOENIX_API_URL + path, { cache: "no-store" });
  if (!res.ok) throw new Error(`Phoenix API ${path} HTTP ${res.status}`);
  return (await res.json()) as T;
}

const toTicks = (m: { tickSize: number; baseLotsDecimals: number }, usd: number) =>
  priceUsdToTicksWithMarketParams(usd, {
    tickSize: m.tickSize,
    baseLotsDecimals: m.baseLotsDecimals,
  }).toString();

const FIAT = new Set(["USD", "EUR", "GBP", "JPY", "CHF", "AUD", "CAD", "NZD", "CNH", "CNY", "HKD", "SGD", "KRW", "MXN"]);

/** Markets without an API asset class: FX pairs by symbol, everything else "other" (never shocked as crypto). */
function inferAssetClass(symbol: string): string {
  const fx = /^([A-Z]{3})([A-Z]{3})$/.exec(symbol);
  return fx && FIAT.has(fx[1]) && FIAT.has(fx[2]) ? "fx" : "other";
}

export function buildMarketParams(
  m: ApiMarket,
  markPriceUsd: number,
  indexPriceUsd: number,
): MarketParams {
  return {
    symbol: m.symbol,
    assetId: m.assetId,
    markPriceTicks: toTicks(m, markPriceUsd),
    indexPriceTicks: toTicks(m, indexPriceUsd),
    tickSize: String(m.tickSize),
    baseLotDecimals: m.baseLotsDecimals,
    leverageTiers: m.leverageTiers.map((t) => ({
      upperBoundSize: String(t.maxSizeBaseLots),
      maxLeverage: String(t.maxLeverage),
      limitOrderRiskFactorBps: String(t.limitOrderRiskFactorBps),
    })),
    riskFactors: {
      maintenanceMarginFactorBps: String(m.riskFactors.maintenanceBps),
      backstopMarginFactorBps: String(m.riskFactors.backstopBps),
      highRiskMarginFactorBps: String(m.riskFactors.highRiskBps),
    },
    cancelOrderRiskFactorBps: String(m.riskFactors.cancelOrderBps),
    upnlRiskFactor: String(m.riskFactors.upnlBps),
    upnlRiskFactorForWithdrawals: String(m.riskFactors.upnlForWithdrawalsBps),
    isolatedOnly: m.isolatedOnly,
  };
}

let cache: { at: number; value: Promise<MarketsSnapshot> } | null = null;
const MARKETS_TTL_MS = 10_000;

/** Market configs joined with the latest mark/index prices. Cached for 10s. */
export function loadMarkets(): Promise<MarketsSnapshot> {
  if (cache && Date.now() - cache.at < MARKETS_TTL_MS) return cache.value;
  const value = (async (): Promise<MarketsSnapshot> => {
    const [markets, stats, assets] = await Promise.all([
      getJson<ApiMarket[]>("/v1/view/exchange/markets"),
      getJson<ApiStats[] | { markets: ApiStats[] }>("/v1/markets/stats/latest"),
      phoenix().api.collateral().getAssets(),
    ]);
    const statsRows = Array.isArray(stats) ? stats : stats.markets;
    const statsBySymbol = new Map(statsRows.map((s) => [s.symbol, s]));
    const infos: MarketInfo[] = [];
    for (const m of markets) {
      const s = statsBySymbol.get(m.symbol);
      if (!s || !(s.mark_price > 0)) continue; // no price yet: skip
      const index = s.oracle_price > 0 ? s.oracle_price : s.mark_price;
      infos.push({
        symbol: m.symbol,
        assetId: m.assetId,
        name: m.metadata?.name ?? m.symbol,
        assetClass: m.metadata?.assetClass ?? inferAssetClass(m.symbol),
        logoUri: m.metadata?.logoUri,
        tickSize: m.tickSize,
        baseLotsDecimals: m.baseLotsDecimals,
        markPrice: s.mark_price,
        indexPrice: index,
        prevDayMarkPrice: s.prev_day_mark_price,
        openInterestBase: s.open_interest ?? 0,
        dayVolumeUsd: s.day_volume_usd ?? 0,
        fundingRate8h: (s.eight_hour_funding_rate ?? 0) / 100,
        maxLeverage: Math.max(...m.leverageTiers.map((t) => t.maxLeverage)),
        maintenanceBps: m.riskFactors.maintenanceBps,
        cumulativeFundingRate: BigInt(m.statsSnapshot?.cumulativeFundingRate ?? "0"),
        params: buildMarketParams(m, s.mark_price, index),
      });
    }
    const symbolsByAssetId = new Map(infos.map((i) => [i.assetId, i.symbol]));
    return {
      fetchedAt: Date.now(),
      markets: infos,
      bySymbol: new Map(infos.map((i) => [i.symbol, i])),
      byAssetId: new Map(infos.map((i) => [i.assetId, i])),
      spotCollaterals: spotCollateralParamsFromAssets(assets, symbolsByAssetId),
    };
  })();
  cache = { at: Date.now(), value };
  value.catch(() => {
    if (cache?.value === value) cache = null;
  });
  return value;
}

/**
 * Margin calculator over the snapshot, optionally with mark (and index)
 * prices replaced, in USD. Used for live risk and for stress scenarios.
 */
export function calculatorFor(
  snap: MarketsSnapshot,
  priceOverridesUsd?: Record<string, number>,
): MarginCalculator {
  const params = snap.markets.map((m) => {
    const o = priceOverridesUsd?.[m.symbol];
    if (o == null) return m.params;
    const ticks = toTicks(m, o);
    return { ...m.params, markPriceTicks: ticks, indexPriceTicks: ticks };
  });
  return createMarginCalculator(params, snap.spotCollaterals);
}
