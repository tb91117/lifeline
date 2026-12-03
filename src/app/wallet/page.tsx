import { WalletLookup } from "@/components/WalletLookup";

export default function WalletIndex() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">How close are you to liquidation?</h1>
      <p className="text-ink-2 mt-2">
        Connect your wallet or paste any Solana address with open Phoenix positions. Lifeline only reads public
        on-chain data, so nothing is signed and nothing leaves your wallet.
      </p>
      <ul className="mt-4 space-y-1.5 text-sm text-ink-2">
        <li>• Liquidation price and distance for every position, cross-margin included</li>
        <li>• The exact USDC deposit that moves a position 20% away from liquidation</li>
        <li>• Where funding alone pushes your liquidation price over the next 7 days</li>
        <li>• What-if sliders, plus Telegram alerts before you get close</li>
      </ul>
      <WalletLookup />
    </div>
  );
}
