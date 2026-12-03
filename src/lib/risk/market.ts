import { calculatorFor, loadMarkets, type MarketsSnapshot } from "../phoenix/markets";
import { fetchActiveTraders, resolveAuthorities, type RawTrader } from "../phoenix/traders";
import { marginInputsFromRaw } from "./inputs";
import { evaluateSubaccount, LIQUIDATABLE_TIERS, type SubaccountRisk } from "./evaluate";
import type { SubaccountMarginInputs } from "@ellipsis-labs/rise";

export interface AccountRisk extends SubaccountRisk {
  trader: string;
  authority?: string;
}

export interface LiquidationLevel {
  symbol: string;
  side: "long" | "short";
  liquidationPriceUsd: number;
  notionalUsd: number;
  distancePct: number;
  authority?: string;
}

export interface MarketRiskSummary {
  symbol: string;
  name: string;
  assetClass: string;
  logoUri?: string;
  markPriceUsd: number;
  change24hPct: number | null;
  fundingRate8h: number;
  openInterestUsd: number;
  longNotionalUsd: number;
  shortNotionalUsd: number;
  /** Notional that liquidates within 5% / 10% of the current mark. */
  atRisk5PctUsd: number;
  atRisk10PctUsd: number;
  levels: LiquidationLevel[];
}

export interface ExchangeRisk {
  generatedAt: number;
  slot: string;
  accounts: AccountRisk[];
  markets: MarketRiskSummary[];
  totals: {
    accountsWithPositions: number;
    openNotionalUsd: number;
    atRisk5PctUsd: number;
    atRisk10PctUsd: number;
    accountsAtRisk: number;
  };
}

interface Evaluated {
  snap: MarketsSnapshot;
  rows: { raw: RawTrader; inputs: SubaccountMarginInputs }[];
  accounts: AccountRisk[];
  slot: bigint;
  /** False if wallet lookups failed this round: per-wallet views would be empty, not "no positions". */
  authoritiesResolved: boolean;
}

let cache: { at: number; value: Promise<Evaluated> } | null = null;
const TTL_MS = 15_000;

export function evaluateAll(): Promise<Evaluated> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const value = (async () => {
    const [snap, active] = await Promise.all([loadMarkets(), fetchActiveTraders()]);
    // Authorities first: they also carry each account's subaccount index.
    let authoritiesResolved = true;
    await resolveAuthorities(active.traders).catch((e) => {
      authoritiesResolved = false;
      console.warn("[lifeline] authority lookup failed", e);
    });
    const rows: Evaluated["rows"] = [];
    for (const raw of active.traders) {
      const inputs = marginInputsFromRaw(raw, snap);
      if (inputs) rows.push({ raw, inputs });
    }
    const calc = calculatorFor(snap);
    const accounts: AccountRisk[] = [];
    for (const r of rows) {
      try {
        accounts.push({
          ...evaluateSubaccount(r.inputs, calc, snap),
          trader: r.raw.trader,
          authority: r.raw.authority,
        });
      } catch (e) {
        console.warn("[lifeline] evaluate failed for", r.raw.trader, e);
      }
    }
    return { snap, rows, accounts, slot: active.slot, authoritiesResolved };
  })();
  cache = { at: Date.now(), value };
  value.then(
    (v) => {
      // Don't keep a result with missing wallet data for the full TTL.
      if (!v.authoritiesResolved && cache?.value === value) cache = null;
    },
    () => {
      if (cache?.value === value) cache = null;
    },
  );
  return value;
}

export async function getExchangeRisk(): Promise<ExchangeRisk> {
  const { snap, accounts, slot } = await evaluateAll();
  const bySymbol = new Map<string, MarketRiskSummary>();
  for (const m of snap.markets) {
    bySymbol.set(m.symbol, {
      symbol: m.symbol,
      name: m.name,
      assetClass: m.assetClass,
      logoUri: m.logoUri,
      markPriceUsd: m.markPrice,
      change24hPct: m.prevDayMarkPrice
        ? ((m.markPrice - m.prevDayMarkPrice) / m.prevDayMarkPrice) * 100
        : null,
      fundingRate8h: m.fundingRate8h,
      openInterestUsd: m.openInterestBase * m.markPrice,
      longNotionalUsd: 0,
      shortNotionalUsd: 0,
      atRisk5PctUsd: 0,
      atRisk10PctUsd: 0,
      levels: [],
    });
  }
  let atRisk5 = 0;
  let atRisk10 = 0;
  let open = 0;
  for (const a of accounts) {
    for (const p of a.positions) {
      const s = bySymbol.get(p.symbol);
      if (!s) continue;
      open += p.notionalUsd;
      if (p.side === "long") s.longNotionalUsd += p.notionalUsd;
      else s.shortNotionalUsd += p.notionalUsd;
      if (p.liquidationPriceUsd != null && p.distancePct != null) {
        s.levels.push({
          symbol: p.symbol,
          side: p.side,
          liquidationPriceUsd: p.liquidationPriceUsd,
          notionalUsd: p.notionalUsd,
          distancePct: p.distancePct,
          authority: a.authority,
        });
        if (p.distancePct <= 5) {
          s.atRisk5PctUsd += p.notionalUsd;
          atRisk5 += p.notionalUsd;
        }
        if (p.distancePct <= 10) {
          s.atRisk10PctUsd += p.notionalUsd;
          atRisk10 += p.notionalUsd;
        }
      }
    }
  }
  const markets = [...bySymbol.values()]
    .filter((m) => m.longNotionalUsd + m.shortNotionalUsd > 0)
    .map((m) => ({ ...m, levels: m.levels.sort((x, y) => x.liquidationPriceUsd - y.liquidationPriceUsd) }))
    .sort((a, b) => b.longNotionalUsd + b.shortNotionalUsd - (a.longNotionalUsd + a.shortNotionalUsd));
  return {
    generatedAt: Date.now(),
    slot: slot.toString(),
    accounts,
    markets,
    totals: {
      accountsWithPositions: accounts.length,
      openNotionalUsd: open,
      atRisk5PctUsd: atRisk5,
      atRisk10PctUsd: atRisk10,
      accountsAtRisk: accounts.filter((a) => a.riskTier !== "safe").length,
    },
  };
}

export interface StressResult {
  shocks: Record<string, number>;
  liquidatedAccounts: number;
  liquidatedNotionalUsd: number;
  bySymbol: { symbol: string; side: "long" | "short"; notionalUsd: number; accounts: number }[];
  newlyAtRisk: number;
}

/**
 * Re-price the whole exchange: each symbol's mark moves by shocks[symbol]
 * (percent, e.g. -10). Cross-margin effects are included because every
 * account is re-evaluated with all of its positions.
 */
export async function stressTest(shocksPct: Record<string, number>): Promise<StressResult> {
  const { snap, rows } = await evaluateAll();
  const overrides: Record<string, number> = {};
  for (const [sym, pct] of Object.entries(shocksPct)) {
    const m = snap.bySymbol.get(sym);
    if (m && Number.isFinite(pct)) overrides[sym] = m.markPrice * (1 + pct / 100);
  }
  const base = calculatorFor(snap);
  const shocked = calculatorFor(snap, overrides);
  const agg = new Map<string, { notionalUsd: number; accounts: number }>();
  let liquidatedAccounts = 0;
  let liquidatedNotional = 0;
  let newlyAtRisk = 0;
  for (const r of rows) {
    let before: string;
    let after: string;
    try {
      before = base.computeSubaccountMarginFromInputs(r.inputs).margin.riskTier;
      after = shocked.computeSubaccountMarginFromInputs(r.inputs).margin.riskTier;
    } catch {
      continue;
    }
    if (before === "safe" && after !== "safe") newlyAtRisk++;
    if (!LIQUIDATABLE_TIERS.has(after) || LIQUIDATABLE_TIERS.has(before)) continue;
    liquidatedAccounts++;
    for (const mi of r.inputs.markets) {
      if (!mi.position) continue;
      const m = snap.bySymbol.get(mi.symbol);
      if (!m) continue;
      const lots = BigInt(mi.position.basePositionLots);
      const side = lots > 0n ? "long" : "short";
      const notional =
        (Math.abs(Number(lots)) / 10 ** m.baseLotsDecimals) * (overrides[mi.symbol] ?? m.markPrice);
      liquidatedNotional += notional;
      const key = `${mi.symbol}|${side}`;
      const cur = agg.get(key) ?? { notionalUsd: 0, accounts: 0 };
      cur.notionalUsd += notional;
      cur.accounts += 1;
      agg.set(key, cur);
    }
  }
  return {
    shocks: shocksPct,
    liquidatedAccounts,
    liquidatedNotionalUsd: liquidatedNotional,
    newlyAtRisk,
    bySymbol: [...agg.entries()]
      .map(([k, v]) => {
        const [symbol, side] = k.split("|");
        return { symbol, side: side as "long" | "short", ...v };
      })
      .sort((a, b) => b.notionalUsd - a.notionalUsd),
  };
}
