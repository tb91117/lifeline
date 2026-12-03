"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ExchangeRisk } from "@/lib/risk/market";
import { usePolling } from "@/lib/usePolling";
import { shortAddr } from "@/lib/format";
import { TierBadge } from "./ui";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function WalletLookup() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const { data } = usePolling<ExchangeRisk>("/api/exchange", 60_000);

  return (
    <div className="mt-6 space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const v = value.trim();
          if (!BASE58.test(v)) {
            setErr("That doesn't look like a Solana address.");
            return;
          }
          router.push(`/wallet/${v}`);
        }}
        className="flex gap-2"
      >
        <input
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setErr(null);
          }}
          placeholder="Wallet address"
          className="flex-1 bg-surface-1 border border-border rounded-md px-3 py-2 font-mono text-sm"
          aria-label="Wallet address"
        />
        <button className="rounded-md bg-accent text-black font-medium px-4 py-2 text-sm">Check</button>
      </form>
      {err && <p className="text-sm" style={{ color: "var(--status-serious)" }}>{err}</p>}

      {data && data.accounts.length > 0 && (
        <div>
          <div className="text-xs text-ink-2 mb-2">No position yourself? Try a live account from the radar:</div>
          <div className="flex flex-wrap gap-2">
            {data.accounts
              .filter((a) => a.authority)
              .slice(0, 4)
              .map((a) => (
                <button
                  key={a.trader}
                  onClick={() => router.push(`/wallet/${a.authority}`)}
                  className="rounded-lg border border-border bg-surface-1 px-3 py-2 text-left hover:bg-surface-2"
                >
                  <div className="font-mono text-sm">{shortAddr(a.authority)}</div>
                  <TierBadge tier={a.riskTier} />
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
