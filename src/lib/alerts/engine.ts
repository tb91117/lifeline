import { pct, price, shortAddr, TIER_LABEL, usd } from "../format";
import type { WalletRisk } from "../risk/wallet";
import { getWalletRisk } from "../risk/wallet";
import { listSubscriptions, putSubscription, type Subscription } from "./store";
import { escapeHtml, sendMessage } from "./telegram";

interface Condition {
  key: string;
  /** Message when it starts firing. */
  alert: string;
}

const walletLink = (appUrl: string, wallet: string) =>
  `<a href="${appUrl}/wallet/${wallet}">Open in Lifeline</a>`;

const fixLine = (fix?: { symbol: string; depositUsd: number; targetDistancePct: number }) =>
  fix
    ? `Fix: deposit ${usd(fix.depositUsd, { cents: true })} USDC to move ${escapeHtml(fix.symbol)} liquidation ${fix.targetDistancePct}% away.\n`
    : "";

/** Conditions currently true for a wallet at a given distance threshold. */
export function conditionsFor(risk: WalletRisk, thresholdPct: number, appUrl: string): Map<string, Condition> {
  const out = new Map<string, Condition>();
  const who = escapeHtml(shortAddr(risk.authority));
  for (const sub of risk.subaccounts) {
    if (sub.riskTier !== "safe") {
      const tier = TIER_LABEL[sub.riskTier]?.label ?? sub.riskTier;
      out.set(`tier:${sub.trader}:${sub.riskTier}`, {
        key: `tier:${sub.trader}:${sub.riskTier}`,
        alert:
          `🔶 <b>${who}: account is ${escapeHtml(tier)}</b>\n` +
          `Risk score ${sub.riskScore}/1000 · buffer ${usd(sub.bufferUsd, { cents: true })} before liquidation.\n` +
          fixLine(sub.fixes[0]) +
          walletLink(appUrl, risk.authority),
      });
    }
    for (const p of sub.positions) {
      if (p.distancePct == null || p.distancePct > thresholdPct) continue;
      const key = `dist:${sub.trader}:${p.symbol}`;
      out.set(key, {
        key,
        alert:
          `🚨 <b>${escapeHtml(p.symbol)} ${p.side} is ${pct(p.distancePct)} from liquidation</b> (${who})\n` +
          `Mark ${price(p.markPriceUsd)} → liquidation ${price(p.liquidationPriceUsd)}\n` +
          `Size ${usd(p.notionalUsd)} · buffer ${usd(sub.bufferUsd, { cents: true })}\n` +
          fixLine(sub.fixes.find((f) => f.symbol === p.symbol)) +
          walletLink(appUrl, risk.authority),
      });
    }
  }
  return out;
}

export function summaryFor(risk: WalletRisk, appUrl: string): string {
  const who = escapeHtml(shortAddr(risk.authority));
  if (risk.subaccounts.length === 0) return `${who}: no open Phoenix positions right now.`;
  const lines = [`<b>${who}</b>`];
  for (const sub of risk.subaccounts) {
    lines.push(
      `${escapeHtml(TIER_LABEL[sub.riskTier]?.label ?? sub.riskTier)} · score ${sub.riskScore}/1000 · buffer ${usd(sub.bufferUsd, { cents: true })}`,
    );
    for (const p of sub.positions.slice(0, 6)) {
      lines.push(
        `• ${escapeHtml(p.symbol)} ${p.side} ${usd(p.notionalUsd)}: liq ${price(p.liquidationPriceUsd)} (${pct(p.distancePct)} away)`,
      );
    }
  }
  lines.push(walletLink(appUrl, risk.authority));
  return lines.join("\n");
}

export interface RunStats {
  subscriptions: number;
  wallets: number;
  sent: number;
  errors: number;
}

/** Evaluate every subscription and send new alerts / recoveries. */
export async function runAlerts(appUrl: string): Promise<RunStats> {
  const subs = await listSubscriptions();
  const byWallet = new Map<string, Subscription[]>();
  for (const s of subs) byWallet.set(s.wallet, [...(byWallet.get(s.wallet) ?? []), s]);
  const stats: RunStats = { subscriptions: subs.length, wallets: byWallet.size, sent: 0, errors: 0 };

  for (const [wallet, list] of byWallet) {
    let risk: WalletRisk;
    try {
      risk = await getWalletRisk(wallet);
    } catch (e) {
      console.error("[lifeline] alert eval failed", wallet, e);
      stats.errors++;
      continue;
    }
    for (const s of list) {
      const now = conditionsFor(risk, s.thresholdPct, appUrl);
      const before = new Set(s.firing);
      const messages: string[] = [];
      for (const [key, c] of now) if (!before.has(key)) messages.push(c.alert);
      for (const key of before) {
        if (now.has(key)) continue;
        // Only distance alerts send a follow-up; tier changes are covered by new alerts.
        if (!key.startsWith("dist:")) continue;
        const [, trader, symbol] = key.split(":");
        const pos = risk.subaccounts
          .find((x) => x.trader === trader)
          ?.positions.find((p) => p.symbol === symbol);
        const who = escapeHtml(shortAddr(wallet));
        messages.push(
          pos
            ? `✅ ${escapeHtml(symbol)} ${pos.side} (${who}) is back above ${s.thresholdPct}% from liquidation` +
                (pos.distancePct != null ? ` (now ${pct(pos.distancePct)} away).` : ".")
            : `ℹ️ ${escapeHtml(symbol)} position (${who}) is no longer open: closed or liquidated.`,
        );
      }
      const firing = [...now.keys()].sort();
      const changed = firing.join("|") !== [...before].sort().join("|");
      try {
        for (const m of messages) {
          await sendMessage(s.chatId, m);
          stats.sent++;
        }
        if (changed) await putSubscription({ ...s, firing });
      } catch (e) {
        console.error("[lifeline] alert send failed", s.chatId, e);
        stats.errors++;
      }
    }
  }
  return stats;
}
