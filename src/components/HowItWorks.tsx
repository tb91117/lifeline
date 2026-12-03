const STEPS = [
  {
    title: "Every position, straight from Solana",
    body:
      "Phoenix keeps every trader's collateral and positions in public on-chain accounts. Lifeline reads the whole " +
      "exchange in one RPC call per refresh: no indexer, no API key, no private data.",
  },
  {
    title: "Phoenix's own margin math",
    body:
      "Positions run through Phoenix's Rise SDK margin engine: cross-margin, funding, resting orders and spot " +
      "collateral. Checked against Phoenix's trader API: positions and funding match exactly, margin within 1%.",
  },
  {
    title: "A message before it happens",
    body:
      "Pick a wallet and a threshold (2–15% from liquidation). The Telegram bot messages you when a position gets " +
      "close or the account leaves Safe, tells you the deposit that fixes it, and lets you know when it recovers.",
  },
];

/** Static explainer under the radar: how Lifeline works and why it needs Solana. */
export function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-6xl px-4 pb-12 scroll-mt-20">
      <h2 className="text-lg font-semibold tracking-tight">How it works</h2>
      <div className="grid gap-3 md:grid-cols-3 mt-3">
        {STEPS.map((s, i) => (
          <div key={s.title} className="min-w-0 rounded-xl border border-border bg-surface-1 p-4">
            <div className="text-xs text-ink-3 num">0{i + 1}</div>
            <h3 className="font-medium mt-1">{s.title}</h3>
            <p className="text-sm text-ink-2 mt-1.5">{s.body}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 rounded-xl border border-border bg-surface-1 p-4">
        <h3 className="font-medium">Why this only works on Solana</h3>
        <p className="text-sm text-ink-2 mt-1.5 max-w-3xl">
          On a centralized exchange, nobody outside can see where accounts get liquidated. Phoenix runs a fully
          on-chain order book on Solana, so every account&apos;s margin is public and updates every few hundred
          milliseconds. That is what lets Lifeline show a live liquidation map of a whole exchange, and check any
          wallet without asking for a login, a key or a signature.
        </p>
      </div>
    </section>
  );
}
