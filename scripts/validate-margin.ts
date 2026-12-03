/**
 * Compare our raw-chain margin numbers with Phoenix's own trader-state API
 * margin block, then print exchange-wide totals and a sample stress test.
 * Run: npx tsx scripts/validate-margin.ts
 */
import { calculatorFor, loadMarkets } from "../src/lib/phoenix/markets";
import { fetchActiveTraders, resolveAuthorities } from "../src/lib/phoenix/traders";
import { phoenix } from "../src/lib/phoenix/client";
import { marginInputsFromRaw } from "../src/lib/risk/inputs";
import { evaluateSubaccount } from "../src/lib/risk/evaluate";
import { getExchangeRisk, stressTest } from "../src/lib/risk/market";

type ApiAmount = { ui: string };
type ApiSub = {
  subaccountIndex: number;
  margin: {
    effectiveCollateral: ApiAmount;
    maintenanceMargin: ApiAmount;
    initialMargin: ApiAmount;
    riskTier: string;
  };
};

async function main() {
  const [snap, active] = await Promise.all([loadMarkets(), fetchActiveTraders()]);
  const calc = calculatorFor(snap);
  const rows = active.traders
    .map((raw) => ({ raw, inputs: marginInputsFromRaw(raw, snap) }))
    .filter((r) => r.inputs);
  const sample = [...rows.filter((r) => r.raw.spotCollaterals.some((s) => s.balance !== 0n)).slice(0, 4), ...rows.slice(0, 4)];
  await resolveAuthorities(sample.map((r) => r.raw));
  let worst = 0;
  for (const { raw, inputs } of sample) {
    const ours = evaluateSubaccount(inputs!, calc, snap);
    const api = await phoenix()
      .api.traders()
      .getTraderStateSnapshot(raw.authority!, { traderPdaIndex: raw.traderPdaIndex! });
    const sub = (api.snapshot.subaccounts as unknown as ApiSub[]).find(
      (s) => s.subaccountIndex === raw.subaccountIndex,
    );
    if (!sub) continue;
    const apiEff = Number(sub.margin.effectiveCollateral.ui);
    const apiMaint = Number(sub.margin.maintenanceMargin.ui);
    const dEff = Math.abs(apiEff - ours.effectiveCollateralUsd) / Math.max(1, Math.abs(apiEff));
    const dMaint = Math.abs(apiMaint - ours.maintenanceMarginUsd) / Math.max(1, apiMaint);
    worst = Math.max(worst, dEff, dMaint);
    console.log(
      `${raw.authority!.slice(0, 6)}… sub${raw.subaccountIndex}: eff ours=${ours.effectiveCollateralUsd.toFixed(2)} api=${apiEff.toFixed(2)} | maint ours=${ours.maintenanceMarginUsd.toFixed(2)} api=${apiMaint.toFixed(2)} | tier ours=${ours.riskTier} api=${sub.margin.riskTier} | liq ${ours.positions
        .map((p) => `${p.symbol}:${p.liquidationPriceUsd?.toFixed(2) ?? "none"}(${p.distancePct?.toFixed(1) ?? "-"}%)`)
        .join(" ")}`,
    );
  }
  console.log(`\nworst relative diff vs API: ${(worst * 100).toFixed(3)}% (prices move between calls, so small diffs are expected)`);

  const ex = await getExchangeRisk();
  console.log("\ntotals", ex.totals);
  console.log(
    "top markets",
    ex.markets.slice(0, 6).map((m) => `${m.symbol} long=${m.longNotionalUsd.toFixed(0)} short=${m.shortNotionalUsd.toFixed(0)} levels=${m.levels.length} <5%=${m.atRisk5PctUsd.toFixed(0)}`),
  );
  const cryptoDown = Object.fromEntries(
    snap.markets.filter((m) => m.assetClass === "crypto").map((m) => [m.symbol, -15]),
  );
  const s = await stressTest(cryptoDown);
  console.log("\nstress: crypto -15%", {
    liquidatedAccounts: s.liquidatedAccounts,
    liquidatedNotionalUsd: Math.round(s.liquidatedNotionalUsd),
    newlyAtRisk: s.newlyAtRisk,
    top: s.bySymbol.slice(0, 5),
  });
  console.log("asset classes", [...new Set(snap.markets.map((m) => m.assetClass))]);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
