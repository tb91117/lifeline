import type { MarketMarginInputs, SubaccountMarginInputs } from "@ellipsis-labs/rise";
import type { MarketsSnapshot } from "../phoenix/markets";
import type { RawTrader } from "../phoenix/traders";

/**
 * Convert an on-chain trader account into margin-engine inputs.
 * Field mapping was checked against Phoenix's trader-state API
 * (scripts/validate-raw.ts): entry ticks are floor(-vq / base / tickSize) and
 * unsettled funding is (snapshot - marketCumulativeRate) * base.
 */
export function marginInputsFromRaw(
  t: RawTrader,
  snap: MarketsSnapshot,
): SubaccountMarginInputs | null {
  const markets: MarketMarginInputs[] = [];
  for (const p of t.positions) {
    const m = snap.byAssetId.get(p.assetId);
    if (!m) continue;
    const base = p.position.baseLotPosition as bigint;
    const vq = p.position.virtualQuoteLotPosition as bigint;
    const hasOrders =
      p.totalNonReduceOnlyAskBaseLots +
        p.totalReduceOnlyAskBaseLots +
        p.totalNonReduceOnlyBidBaseLots +
        p.totalReduceOnlyBidBaseLots >
      0;
    if (base === 0n && !hasOrders) continue;

    const input: MarketMarginInputs = { symbol: m.symbol };
    if (base !== 0n) {
      const tick = BigInt(m.tickSize);
      const absBase = base < 0n ? -base : base;
      const absVq = vq < 0n ? -vq : vq;
      const entryTicks = absBase === 0n ? 0n : absVq / absBase / tick;
      const unsettled = (p.position.cumulativeFundingSnapshot - m.cumulativeFundingRate) * base;
      input.position = {
        basePositionLots: base.toString(),
        virtualQuotePositionLots: vq.toString(),
        entryPriceTicks: entryTicks.toString(),
        unsettledFundingQuoteLots: unsettled.toString(),
        accumulatedFundingQuoteLots: p.position.accumulatedFundingForActivePosition.toString(),
      };
    }
    if (hasOrders) {
      input.limitOrderMargin = {
        numAskOrders: p.hasAsks ? 1 : 0,
        numBidOrders: p.hasBids ? 1 : 0,
        lowestAsk: String(p.lowestAsk),
        highestBid: String(p.highestBid),
        totalNonReduceOnlyAskBaseLots: String(p.totalNonReduceOnlyAskBaseLots),
        totalReduceOnlyAskBaseLots: String(p.totalReduceOnlyAskBaseLots),
        totalNonReduceOnlyBidBaseLots: String(p.totalNonReduceOnlyBidBaseLots),
        totalReduceOnlyBidBaseLots: String(p.totalReduceOnlyBidBaseLots),
      };
    }
    markets.push(input);
  }
  if (!markets.some((x) => x.position)) return null;

  const spot = t.spotCollaterals
    .filter((s) => s.balance !== 0n)
    .map((s) => {
      const params = snap.spotCollaterals.find((p) => p.assetIndex === s.assetIndex);
      if (!params) return null;
      return {
        assetIndex: s.assetIndex,
        symbol: params.symbol,
        balance: s.balance.toString(),
        decimals: params.decimals,
        pricingMarketSymbol: params.perpSymbol,
        oraclePrice: params.oraclePrice
          ? {
              ticks: params.oraclePrice.ticks.toString(),
              tickSize: params.oraclePrice.tickSize.toString(),
              baseLotDecimals: params.oraclePrice.baseLotDecimals,
            }
          : undefined,
        maxGlobalBalance: params.maxGlobalBalance.toString(),
        minMarginDiscountBps: params.minMarginDiscountBps,
        maxMarginDiscountBps: params.maxMarginDiscountBps,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return {
    subaccountIndex: t.subaccountIndex ?? 0,
    collateralBalanceQuoteLots: t.collateralQuoteLots.toString(),
    lockedDeposit: t.lockedDeposit
      ? {
          lockedQuoteLots: t.lockedDeposit.lockedQuoteLots.toString(),
          consumedQuoteLots: t.lockedDeposit.consumedQuoteLots.toString(),
        }
      : undefined,
    markets,
    spotCollaterals: spot.length ? spot : undefined,
  };
}
