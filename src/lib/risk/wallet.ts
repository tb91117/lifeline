import type { MarginCalculator, SubaccountMarginInputs } from "@ellipsis-labs/rise";
import { QUOTE_LOTS_PER_USD } from "../phoenix/config";
import { calculatorFor, type MarketsSnapshot } from "../phoenix/markets";
import { evaluateSubaccount, type SubaccountRisk } from "./evaluate";
import { evaluateAll } from "./market";

export interface FundingDrift {
  symbol: string;
  /** Liquidation price if prices stay flat and funding keeps accruing. */
  in1d: number | null;
  in7d: number | null;
  in30d: number | null;
}

export interface CollateralFix {
  symbol: string;
  targetDistancePct: number;
  /** USDC to deposit so this position's liquidation is targetDistancePct away. */
  depositUsd: number;
}

export interface SubaccountView extends SubaccountRisk {
  trader: string;
  fundingDrift: FundingDrift[];
  fixes: CollateralFix[];
}

export interface WalletRisk {
  authority: string;
  generatedAt: number;
  subaccounts: SubaccountView[];
}

const withCollateralDelta = (inputs: SubaccountMarginInputs, deltaUsd: number) => ({
  ...inputs,
  collateralBalanceQuoteLots: (
    BigInt(inputs.collateralBalanceQuoteLots) + BigInt(Math.round(deltaUsd * QUOTE_LOTS_PER_USD))
  ).toString(),
});

function liqPriceAfter(
  inputs: SubaccountMarginInputs,
  deltaUsd: number,
  symbol: string,
  calc: MarginCalculator,
): number | null {
  const r = calc.computeSubaccountLiquidationPricesFromInputs(withCollateralDelta(inputs, deltaUsd));
  return r.positions.find((p) => p.symbol === symbol)?.liquidationPriceUsd ?? null;
}

/** Smallest deposit (USD, to the cent) that pushes liquidation to target distance. */
function depositForDistance(
  inputs: SubaccountMarginInputs,
  risk: SubaccountRisk,
  symbol: string,
  targetPct: number,
  calc: MarginCalculator,
): number | null {
  const pos = risk.positions.find((p) => p.symbol === symbol);
  if (!pos) return null;
  const mark = pos.markPriceUsd;
  const targetPrice = pos.side === "long" ? mark * (1 - targetPct / 100) : mark * (1 + targetPct / 100);
  const ok = (dep: number) => {
    const lp = liqPriceAfter(inputs, dep, symbol, calc);
    if (lp == null) return true;
    return pos.side === "long" ? lp <= targetPrice : lp >= targetPrice;
  };
  if (ok(0)) return 0;
  let hi = Math.max(10, pos.notionalUsd);
  for (let i = 0; i < 20 && !ok(hi); i++) hi *= 2;
  if (!ok(hi)) return null;
  let lo = 0;
  for (let i = 0; i < 40 && hi - lo > 0.01; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi * 100) / 100;
}

const walletCache = new Map<string, { at: number; value: Promise<WalletRisk> }>();
const WALLET_TTL_MS = 10_000;

/** Wallet risk view, cached per wallet for 10s (the fix search is CPU-heavy). */
export function getWalletRisk(authority: string): Promise<WalletRisk> {
  const hit = walletCache.get(authority);
  if (hit && Date.now() - hit.at < WALLET_TTL_MS) return hit.value;
  const value = computeWalletRisk(authority);
  walletCache.set(authority, { at: Date.now(), value });
  value.catch(() => walletCache.delete(authority));
  if (walletCache.size > 500) {
    for (const [k, v] of walletCache) if (Date.now() - v.at >= WALLET_TTL_MS) walletCache.delete(k);
  }
  return value;
}

async function computeWalletRisk(authority: string): Promise<WalletRisk> {
  const { snap, rows, authoritiesResolved } = await evaluateAll();
  if (!authoritiesResolved) throw new Error("wallet lookup temporarily unavailable (RPC); try again");
  const calc = calculatorFor(snap);
  const mine = rows.filter((r) => r.raw.authority === authority);
  const subaccounts: SubaccountView[] = mine.map(({ raw, inputs }) => {
    const risk = evaluateSubaccount(inputs, calc, snap);
    const perDay = risk.fundingPerDayUsd;
    const fundingDrift: FundingDrift[] =
      perDay < 0
        ? risk.positions.map((p) => ({
            symbol: p.symbol,
            in1d: liqPriceAfter(inputs, perDay * 1, p.symbol, calc),
            in7d: liqPriceAfter(inputs, perDay * 7, p.symbol, calc),
            in30d: liqPriceAfter(inputs, perDay * 30, p.symbol, calc),
          }))
        : [];
    const fixes: CollateralFix[] = [];
    for (const p of risk.positions) {
      if (p.distancePct == null || p.distancePct >= 20) continue;
      const dep = depositForDistance(inputs, risk, p.symbol, 20, calc);
      if (dep != null) fixes.push({ symbol: p.symbol, targetDistancePct: 20, depositUsd: dep });
    }
    return { ...risk, trader: raw.trader, fundingDrift, fixes };
  });
  return { authority, generatedAt: Date.now(), subaccounts };
}

/** Re-evaluate one wallet under hypothetical prices (percent moves per symbol). */
export async function stressWallet(
  authority: string,
  shocksPct: Record<string, number>,
): Promise<(SubaccountRisk & { trader: string })[]> {
  const { snap, rows, authoritiesResolved } = await evaluateAll();
  if (!authoritiesResolved) throw new Error("wallet lookup temporarily unavailable (RPC); try again");
  const overrides: Record<string, number> = {};
  for (const [sym, pct] of Object.entries(shocksPct)) {
    const m = snap.bySymbol.get(sym);
    if (m && Number.isFinite(pct)) overrides[sym] = m.markPrice * (1 + pct / 100);
  }
  const calc = calculatorFor(snap, overrides);
  const shockedSnap: MarketsSnapshot = {
    ...snap,
    bySymbol: new Map(
      [...snap.bySymbol].map(([k, v]) => [k, overrides[k] ? { ...v, markPrice: overrides[k] } : v]),
    ),
  };
  return rows
    .filter((r) => r.raw.authority === authority)
    .map((r) => ({ ...evaluateSubaccount(r.inputs, calc, shockedSnap), trader: r.raw.trader }));
}
