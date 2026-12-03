"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLocalStorage } from "@/lib/useLocalStorage";

/** Minimal injected-wallet connect (Solflare, Phantom). Only reads the public key. */
type InjectedWallet = {
  publicKey?: { toString(): string } | null;
  connect: () => Promise<unknown>;
};

function findWallet(): { name: string; wallet: InjectedWallet } | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    solflare?: InjectedWallet & { isSolflare?: boolean };
    phantom?: { solana?: InjectedWallet };
    solana?: InjectedWallet;
  };
  if (w.solflare?.isSolflare) return { name: "Solflare", wallet: w.solflare };
  if (w.phantom?.solana) return { name: "Phantom", wallet: w.phantom.solana };
  if (w.solana) return { name: "Wallet", wallet: w.solana };
  return null;
}

export const STORED_WALLET_KEY = "lifeline.wallet";

export function WalletButton() {
  const router = useRouter();
  const [address, setAddress] = useLocalStorage(STORED_WALLET_KEY);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    setError(null);
    const found = findWallet();
    if (!found) {
      setError("No Solana wallet found");
      return;
    }
    try {
      const res = (await found.wallet.connect()) as { publicKey?: { toString(): string } } | undefined;
      const pk = res?.publicKey?.toString() ?? found.wallet.publicKey?.toString();
      if (!pk) throw new Error("no public key");
      setAddress(pk);
      router.push(`/wallet/${pk}`);
    } catch {
      setError("Connection cancelled");
    }
  }

  if (address) {
    return (
      <button
        onClick={() => router.push(`/wallet/${address}`)}
        className="text-sm rounded-md border border-border px-3 py-1.5 hover:bg-surface-2 font-mono"
        title={address}
      >
        {address.slice(0, 4)}…{address.slice(-4)}
      </button>
    );
  }
  return (
    <div className="flex items-center gap-2">
      {error && <span className="hidden sm:inline text-xs text-ink-3">{error}</span>}
      <button
        onClick={connect}
        className="text-sm rounded-md bg-accent text-black font-medium px-3 py-1.5 hover:opacity-90 whitespace-nowrap"
      >
        Connect<span className="hidden sm:inline"> wallet</span>
      </button>
    </div>
  );
}
