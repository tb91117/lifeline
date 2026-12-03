import {
  decodeActiveTraderBuffer,
  decodeGlobalTraderIndex,
  decodeTrader,
  type TraderPosition,
  type TraderSpotCollateral,
} from "@ellipsis-labs/rise";
import { ACTIVE_TRADER_BUFFER, GLOBAL_TRADER_INDEX } from "./config";
import { getAccountsAtSlot, getMultipleAccountsData } from "./rpc";

export interface RawPosition {
  assetId: number;
  position: TraderPosition;
  lowestAsk: number;
  highestBid: number;
  totalNonReduceOnlyAskBaseLots: number;
  totalReduceOnlyAskBaseLots: number;
  totalNonReduceOnlyBidBaseLots: number;
  totalReduceOnlyBidBaseLots: number;
  hasAsks: boolean;
  hasBids: boolean;
}

/** One trader account (= one Phoenix subaccount) as stored on-chain. */
export interface RawTrader {
  /** Trader account address (subaccount PDA). */
  trader: string;
  /** Wallet that owns the account; filled in by resolveAuthorities. */
  authority?: string;
  traderPdaIndex?: number;
  subaccountIndex?: number;
  collateralQuoteLots: bigint;
  positions: RawPosition[];
  spotCollaterals: TraderSpotCollateral[];
  lockedDeposit?: { lockedQuoteLots: bigint; consumedQuoteLots: bigint };
}

export interface ActiveTradersSnapshot {
  fetchedAt: number;
  slot: bigint;
  traders: RawTrader[];
}

/**
 * Read every active Phoenix trader straight from chain: the Global Trader
 * Index (collateral per trader) and the Active Trader Buffer (positions,
 * resting-order totals, spot collateral). Two account reads cover the whole
 * exchange.
 */
export async function fetchActiveTraders(): Promise<ActiveTradersSnapshot> {
  // One request so both accounts come from the same slot.
  const {
    slot,
    datas: [atbBytes, gtiBytes],
  } = await getAccountsAtSlot([ACTIVE_TRADER_BUFFER, GLOBAL_TRADER_INDEX]);
  const atb = decodeActiveTraderBuffer([atbBytes]);
  const gti = decodeGlobalTraderIndex([gtiBytes]);
  if (atb.header.numArenas > 1 || gti.header.numArenas > 1) {
    // Overflow arenas are not fetched yet; flag rather than silently undercount.
    console.warn("[lifeline] trader index has overflow arenas; data may be partial");
  }

  const byNode = new Map<number, RawTrader>();
  for (const e of gti.entries) {
    byNode.set(e.nodeIndex, {
      trader: e.trader,
      collateralQuoteLots: e.state.quoteLotCollateral as bigint,
      positions: [],
      spotCollaterals: [],
    });
  }
  for (const e of atb.entries) {
    if (e.id.traderId == null) continue;
    const t = byNode.get(e.id.traderId);
    if (!t) continue;
    const v = e.value;
    if (v.kind === "position") {
      const p = v.value;
      t.positions.push({
        assetId: e.id.assetId,
        position: p.position,
        lowestAsk: p.lowestAsk,
        highestBid: p.highestBid,
        totalNonReduceOnlyAskBaseLots: p.totalNonReduceOnlyAskBaseLots,
        totalReduceOnlyAskBaseLots: p.totalReduceOnlyAskBaseLots,
        totalNonReduceOnlyBidBaseLots: p.totalNonReduceOnlyBidBaseLots,
        totalReduceOnlyBidBaseLots: p.totalReduceOnlyBidBaseLots,
        hasAsks: p.askOrdersHead != null,
        hasBids: p.bidOrdersHead != null,
      });
    } else if (v.kind === "spotCollateral") {
      t.spotCollaterals.push(v.value);
    } else if (v.kind === "lockedDeposit") {
      t.lockedDeposit = {
        lockedQuoteLots: v.value.lockedQuoteLots,
        consumedQuoteLots: v.value.consumedQuoteLots,
      };
    }
  }
  return {
    fetchedAt: Date.now(),
    slot: BigInt(slot),
    traders: [...byNode.values()],
  };
}

const authorityCache = new Map<
  string,
  { authority: string; traderPdaIndex: number; subaccountIndex: number }
>();

/** Fill in owner wallet + indexes for each trader account (cached forever). */
export async function resolveAuthorities(traders: RawTrader[]): Promise<void> {
  const missing = traders.filter((t) => !authorityCache.has(t.trader)).map((t) => t.trader);
  if (missing.length) {
    const datas = await getMultipleAccountsData(missing);
    datas.forEach((d, i) => {
      if (!d) return;
      const acc = decodeTrader(d);
      authorityCache.set(missing[i], {
        authority: acc.authority,
        traderPdaIndex: acc.traderPdaIndex,
        subaccountIndex: acc.traderSubaccountIndex,
      });
    });
  }
  for (const t of traders) {
    const a = authorityCache.get(t.trader);
    if (a) {
      t.authority = a.authority;
      t.traderPdaIndex = a.traderPdaIndex;
      t.subaccountIndex = a.subaccountIndex;
    }
  }
}
