export function usd(n: number, opts: { compact?: boolean; cents?: boolean } = {}): string {
  if (!Number.isFinite(n)) return "—";
  if (opts.compact && Math.abs(n) >= 1000) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(n);
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: opts.cents ? 2 : 0,
    maximumFractionDigits: opts.cents ? 2 : 0,
  }).format(n);
}

/** Price with sensible precision for anything from BONK to BTC. */
export function price(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const digits = abs >= 1000 ? 0 : abs >= 100 ? 2 : abs >= 1 ? 3 : abs >= 0.01 ? 4 : 6;
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function pct(n: number | null | undefined, digits = 1, signed = false): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const s = n.toFixed(digits) + "%";
  return signed && n > 0 ? "+" + s : s;
}

export function shortAddr(a?: string): string {
  return a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "—";
}

export const TIER_LABEL: Record<string, { label: string; color: string; icon: string }> = {
  safe: { label: "Safe", color: "var(--status-good)", icon: "●" },
  atRisk: { label: "At risk", color: "var(--status-warning)", icon: "▲" },
  cancellable: { label: "Orders cancellable", color: "var(--status-serious)", icon: "▲" },
  liquidatable: { label: "Liquidatable", color: "var(--status-critical)", icon: "✖" },
  backstopLiquidatable: { label: "Backstop", color: "var(--status-critical)", icon: "✖" },
  highRisk: { label: "High risk (ADL)", color: "var(--status-critical)", icon: "✖" },
};

/** Distance to liquidation -> status, so color always comes with a word. */
export function distanceStatus(d: number | null): { label: string; color: string } {
  if (d == null) return { label: "No liq. price", color: "var(--text-muted)" };
  if (d <= 3) return { label: "Critical", color: "var(--status-critical)" };
  if (d <= 7) return { label: "Close", color: "var(--status-serious)" };
  if (d <= 15) return { label: "Watch", color: "var(--status-warning)" };
  return { label: "Healthy", color: "var(--status-good)" };
}
