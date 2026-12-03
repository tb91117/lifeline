import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Lifeline — 2-minute demo",
  robots: { index: false },
};

export default function DemoPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Lifeline in 2 minutes</h1>
      <p className="text-ink-2 mt-2">
        A captioned walkthrough of the live app: the exchange-wide liquidation radar, the stress test, a wallet&apos;s
        liquidation view with the deposit that fixes it, and the Telegram alerts.
      </p>
      <video
        className="mt-5 w-full rounded-xl border border-border bg-black"
        src="/demo.mp4"
        poster="/demo-poster.jpg"
        controls
        playsInline
        preload="metadata"
      />
      <div className="mt-5 flex flex-wrap gap-2 text-sm">
        <Link href="/" className="rounded-md bg-accent text-black font-medium px-4 py-2 hover:opacity-90">
          Open the live app →
        </Link>
        <Link href="/wallet" className="rounded-md border border-border px-4 py-2 hover:bg-surface-2">
          Check a wallet
        </Link>
      </div>
    </div>
  );
}
