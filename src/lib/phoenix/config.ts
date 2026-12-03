export const PHOENIX_API_URL = "https://perp-api.phoenix.trade";

/**
 * Solana RPC endpoint. Set SOLANA_RPC_URL (e.g. a Helius URL) for production;
 * the public endpoint works for light use but is rate limited.
 */
export const SOLANA_RPC_URL =
  process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

/** On-chain multi-arena accounts holding every active Phoenix trader. */
export const ACTIVE_TRADER_BUFFER = "2U32rSzzrQS3eVmGHsnbw5kcqKF3wQXpHGd3hMq5YJok";
export const GLOBAL_TRADER_INDEX = "HCrPXLByGqRh2szQi3gj7oRdRVBNi1gccAyn4CQCT3HK";

/** USDC quote lots per dollar (quote asset has 6 decimals). */
export const QUOTE_LOTS_PER_USD = 1_000_000;
