/**
 * Cross-check on-chain raw trader data against Phoenix's own trader-state API,
 * to make sure we read positions, entry prices and funding the same way.
 * Run: npx tsx scripts/validate-raw.ts
 */
import { loadMarkets } from "../src/lib/phoenix/markets";
import { fetchActiveTraders, resolveAuthorities } from "../src/lib/phoenix/traders";
import { phoenix } from "../src/lib/phoenix/client";

async function main() {
  const [snap, active] = await Promise.all([loadMarkets(), fetchActiveTraders()]);
  const withPos = active.traders.filter((t) =>
    t.positions.some((p) => p.position.baseLotPosition !== 0n),
  );
  console.log(`traders=${active.traders.length} withOpenPositions=${withPos.length}`);
  const sample = withPos.slice(0, 8);
  await resolveAuthorities(sample);

  for (const t of sample) {
    const api = await phoenix()
      .api.traders()
      .getTraderStateSnapshot(t.authority!, { traderPdaIndex: t.traderPdaIndex! });
    const sub = (api.snapshot.subaccounts ?? []).find(
      (s: { subaccountIndex: number }) => s.subaccountIndex === t.subaccountIndex,
    ) as unknown as {
      collateral: string;
      positions: {
        symbol: string;
        basePositionLots: string;
        virtualQuotePositionLots: string;
        entryPriceTicks: string;
        unsettledFundingQuoteLots: string;
        accumulatedFundingQuoteLots: string;
      }[];
    };
    console.log(
      `\n${t.authority} pda=${t.traderPdaIndex} sub=${t.subaccountIndex} collateral raw=${t.collateralQuoteLots} api=${sub?.collateral}`,
    );
    for (const p of t.positions) {
      if (p.position.baseLotPosition === 0n) continue;
      const m = snap.byAssetId.get(p.assetId);
      if (!m) {
        console.log(`  asset ${p.assetId}: no market`);
        continue;
      }
      const ap = sub?.positions.find((x) => x.symbol === m.symbol);
      const base = p.position.baseLotPosition as bigint;
      const vq = p.position.virtualQuoteLotPosition as bigint;
      const entryTicks = Number(-vq) / Number(base) / m.tickSize;
      const dFund = m.cumulativeFundingRate - p.position.cumulativeFundingSnapshot;
      console.log(
        `  ${m.symbol} base raw=${base} api=${ap?.basePositionLots} | vq raw=${vq} api=${ap?.virtualQuotePositionLots}` +
          ` | entryTicks calc=${entryTicks.toFixed(2)} api=${ap?.entryPriceTicks}` +
          ` | unsettled api=${ap?.unsettledFundingQuoteLots} dRate*base=${dFund * base} dRate=${dFund}` +
          ` | accFunding raw=${p.position.accumulatedFundingForActivePosition} api=${ap?.accumulatedFundingQuoteLots}`,
      );
    }
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
