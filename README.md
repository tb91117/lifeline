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
- **Alerts:** a Telegram bot messages you 24/7 when a position gets within
  your threshold of liquidation (2–15%) or the account leaves "Safe", and
  again when it recovers. Desktop notifications work while the tab is open.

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

## Local service (Windows, no hosting)

Runs the web app on http://localhost:3100 and the Telegram bot on your own
machine. The bot long-polls Telegram, so no public URL, webhook or database
is needed; subscriptions live in `.local/subscriptions.json`.

```powershell
npm install
# put TELEGRAM_BOT_TOKEN (and optionally SOLANA_RPC_URL) in .env.local
npm run service:install   # build + register a logon task that runs hidden and auto-restarts
npm run service:status    # task state, web check, recent log
npm run service:restart   # after editing .env.local
npm run service:update    # after pulling new code (rebuilds)
npm run service:stop      # stays stopped until service:start
npm run service:uninstall
```

The task starts when you log in and checks wallets every 60 s. Alerts only
go out while the PC is on and awake. Use a separate bot from the hosted
deployment: a bot with a webhook can't also be polled. Run in the foreground
with `npm run local`.

## Telegram alerts (hosted)

1. Create a bot with [@BotFather](https://t.me/BotFather) and set
   `TELEGRAM_BOT_TOKEN`, plus random strings for `TELEGRAM_WEBHOOK_SECRET`
   and `CRON_SECRET`.
2. Add Upstash Redis (Vercel Marketplace) so `KV_REST_API_URL` and
   `KV_REST_API_TOKEN` are set. Without it, subscriptions live in memory.
3. After deploying, register the webhook once:
   `curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://<app>/api/telegram/setup`
4. Add repository secrets `LIFELINE_URL` and `CRON_SECRET`.
   `.github/workflows/alerts.yml` then calls `/api/alerts/run` every 30 minutes
   (kept inside GitHub's free Actions minutes for private repos).

Without a bot token, messages are logged to the console instead
(`npx tsx scripts/test-alerts.ts <wallet>` exercises the engine).

## Stack

Next.js 16, React 19, Tailwind 4, `@ellipsis-labs/rise` (Phoenix SDK), Solana JSON-RPC.

## Built during the Solana Perps & Prediction Markets hackathon

All code in this repo was written during the hackathon (Dec 2026). Most of the
code was written by an AI coding agent (Claude Code) directed by the author.
The risk math was checked against Phoenix's API and by a separate review pass.

## Limits

- Liquidation prices are estimates from current state; Phoenix's on-chain
  Hawkeye simulation is the authority.
- Overflow arenas of the trader index are not read yet (Phoenix currently uses one).
- Desktop alerts only fire while the tab is open. Hosted Telegram alerts run on a
  30-minute schedule (the local service checks every 60 s) (GitHub Actions can delay runs), so they are an early
  warning, not a guarantee against fast moves.
