"use client";

import { useEffect, useRef, useState } from "react";
import { useLocalStorage } from "@/lib/useLocalStorage";
import type { WalletRisk } from "@/lib/risk/wallet";
import { pct, price } from "@/lib/format";

interface Settings {
  enabled: boolean;
  thresholdPct: number;
}

const key = (address: string) => `lifeline.alerts.${address}`;

const DEFAULTS: Settings = { enabled: false, thresholdPct: 5 };

function parse(raw: string | null): Settings {
  if (!raw) return DEFAULTS;
  try {
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return DEFAULTS;
  }
}

/**
 * Browser alerts while this tab is open: fires once when a position comes
 * within the threshold of its liquidation price (or the account leaves
 * "safe"), and re-arms after it recovers.
 */
export function AlertSettings({ address, wallet }: { address: string; wallet: WalletRisk }) {
  const [raw, setRaw] = useLocalStorage(key(address));
  const settings = parse(raw);
  // Rendered only client-side (after wallet data loads), so reading Notification here is safe.
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  );
  const fired = useRef(new Set<string>());

  const save = (s: Settings) => setRaw(JSON.stringify(s));

  useEffect(() => {
    if (!settings.enabled || permission !== "granted") return;
    const live = new Set<string>();
    for (const sub of wallet.subaccounts) {
      if (sub.riskTier !== "safe") {
        const id = `tier:${sub.trader}:${sub.riskTier}`;
        live.add(id);
        if (!fired.current.has(id)) {
          fired.current.add(id);
          new Notification(`Lifeline: account is ${sub.riskTier}`, {
            body: `Risk score ${sub.riskScore}/1000. Add collateral or reduce size.`,
            tag: id,
          });
        }
      }
      for (const p of sub.positions) {
        if (p.distancePct == null || p.distancePct > settings.thresholdPct) continue;
        const id = `dist:${sub.trader}:${p.symbol}`;
        live.add(id);
        if (!fired.current.has(id)) {
          fired.current.add(id);
          new Notification(`Lifeline: ${p.symbol} ${p.side} is ${pct(p.distancePct)} from liquidation`, {
            body: `Mark ${price(p.markPriceUsd)}, liquidation ${price(p.liquidationPriceUsd)}.`,
            tag: id,
          });
        }
      }
    }
    // Re-arm alerts whose condition cleared.
    for (const id of [...fired.current]) if (!live.has(id)) fired.current.delete(id);
  }, [wallet, settings.enabled, settings.thresholdPct, permission]);

  const [bot, setBot] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/telegram/info")
      .then((r) => r.json())
      .then((d: { enabled: boolean; username?: string }) => {
        if (alive && d.enabled && d.username) setBot(d.username);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  async function enable() {
    if (permission === "unsupported") return;
    const p = permission === "granted" ? "granted" : await Notification.requestPermission();
    setPermission(p);
    if (p === "granted") save({ ...settings, enabled: true });
  }

  return (
    <div className="rounded-xl border border-border bg-surface-1 p-4 flex flex-wrap items-center gap-4 text-sm">
      <div>
        <div className="font-medium">Liquidation alerts</div>
        <div className="text-xs text-ink-2">
          Desktop notification when a position gets within{" "}
          <select
            value={settings.thresholdPct}
            onChange={(e) => save({ ...settings, thresholdPct: Number(e.target.value) })}
            className="bg-surface-2 border border-border rounded px-1"
            aria-label="Alert threshold"
          >
            {[2, 3, 5, 10, 15].map((v) => (
              <option key={v} value={v}>
                {v}%
              </option>
            ))}
          </select>{" "}
          of liquidation. Desktop alerts work while this tab is open
          {bot ? "; Telegram alerts work 24/7 with the tab closed." : "."}
        </div>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {bot && (
          <a
            href={`https://t.me/${bot}?start=s_${settings.thresholdPct}_${address}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border border-[#229ED9] text-[#7cc8ef] px-3 py-1.5 hover:bg-surface-2"
          >
            Get Telegram alerts
          </a>
        )}
        {permission === "unsupported" ? (
          <span className="text-xs text-ink-3">Notifications not supported in this browser</span>
        ) : permission === "denied" ? (
          <span className="text-xs text-ink-3">Notifications blocked in browser settings</span>
        ) : settings.enabled && permission === "granted" ? (
          <button onClick={() => save({ ...settings, enabled: false })} className="rounded-md border border-border px-3 py-1.5 hover:bg-surface-2">
            ● Alerts on — turn off
          </button>
        ) : (
          <button onClick={enable} className="rounded-md bg-accent text-black font-medium px-3 py-1.5 hover:opacity-90">
            Turn on alerts
          </button>
        )}
      </div>
    </div>
  );
}
