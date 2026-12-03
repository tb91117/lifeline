# Lifeline

**See liquidations before they happen.** Lifeline is a liquidation radar for
[Phoenix](https://phoenix.trade) perpetual futures on Solana.

- **Radar:** every open Phoenix position read straight from chain, with a
  liquidation price computed for each one. A per-market *liquidation ladder*
  shows where longs and shorts get force-closed relative to the current mark.
- **Exchange stress test:** move crypto and stock prices and re-run Phoenix's
  margin engine on every account, cross-margin included. See how many accounts
  liquidate and how much notional gets force-closed.
- **My positions:** paste or connect a wallet to see risk tier, risk score,
  buffer before liquidation, each position's liquidation price and distance,
  **funding drift** (where your liquidation price will be in 7 days if prices
  stay flat and funding keeps accruing), the exact USDC deposit that moves a
  position 20% away from liquidation, and a what-if slider per position.
- **Alerts:** desktop notifications when a position gets within your
  threshold of liquidation.

Read-only. Lifeline never asks for a signature and never touches funds.

## Why

Phoenix is a fully on-chain order book, so every position is public, yet
traders still find out how close they were to liquidation after the fact.
Liquidation prices on a cross-margin account move with every other position,
with funding, and with resting orders. Lifeline makes that visible for one
wallet and for the whole exchange, live.

## How it works

1. **Two account reads cover the whole exchange.** Phoenix keeps every active
   trader in two multi-arena accounts: the *Global Trader Index* (collateral per
   trader) and the *Active Trader Buffer* (positions, resting-order totals, spot
   collateral). Lifeline fetches both over Solana RPC and decodes them with
   Phoenix's Rise SDK (`src/lib/phoenix/traders.ts`).
2. **Phoenix's own margin math.** Raw positions are converted into Rise SDK
   margin inputs (`src/lib/risk/inputs.ts`): entry price and unsettled funding
   are derived from on-chain fields and the market's cumulative funding rate.
   Risk tiers, maintenance margin and liquidation prices then come from
   `createMarginCalculator` with live market parameters (`src/lib/risk/evaluate.ts`).
3. **Stress tests** rebuild the calculator with shocked mark and index prices
   and re-evaluate every account (`src/lib/risk/market.ts`).

### Validation

`scripts/validate-raw.ts` and `scripts/validate-margin.ts` compare Lifeline's
raw-chain numbers with Phoenix's trader-state API for live accounts:

- Positions, collateral, entry prices and unsettled funding match exactly.
- Effective collateral and maintenance margin match to within <1%. The
  remaining difference is price movement between the two calls.

```bash
npx tsx scripts/validate-margin.ts
```

## Run locally

```bash
npm install
cp .env.example .env.local   # optional: set SOLANA_RPC_URL (e.g. Helius)
npm run dev
```

## Stack

Next.js 16, React 19, Tailwind 4, `@ellipsis-labs/rise` (Phoenix SDK), Solana JSON-RPC.

## Built during the Solana Perps & Prediction Markets hackathon

All code in this repo was written during the hackathon (Dec 2026). It was
built with AI coding assistance (Claude Code), with every change reviewed by
the author.

## Limits

- Liquidation prices are estimates from current state; Phoenix's on-chain
  Hawkeye simulation is the authority.
- Overflow arenas of the trader index are not read yet (Phoenix currently uses one).
- Browser alerts only fire while the tab is open.
