import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { WalletButton } from "@/components/WalletButton";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const siteUrl = process.env.APP_URL
  ? process.env.APP_URL
  : process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3100";

const description =
  "See your liquidation coming. Live liquidation prices, funding drift, stress tests and Telegram alerts for Phoenix perpetuals on Solana.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Lifeline — liquidation radar for Phoenix perps",
  description,
  openGraph: {
    title: "Lifeline — see your liquidation coming",
    description,
    siteName: "Lifeline",
    type: "website",
  },
  twitter: { card: "summary_large_image", title: "Lifeline — see your liquidation coming", description },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col overflow-x-clip">
        <header className="border-b border-border bg-bg/90 backdrop-blur sticky top-0 z-20">
          <div className="mx-auto max-w-6xl px-4 h-14 flex items-center gap-3 sm:gap-6">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <LogoMark />
              <span className="hidden min-[400px]:inline">Lifeline</span>
            </Link>
            <nav className="flex gap-3 sm:gap-4 text-sm text-ink-2 whitespace-nowrap">
              <Link href="/" className="hover:text-ink">Radar</Link>
              <Link href="/wallet" className="hover:text-ink">
                <span className="hidden sm:inline">My positions</span>
                <span className="sm:hidden">Positions</span>
              </Link>
            </nav>
            <div className="ml-auto">
              <WalletButton />
            </div>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-border text-xs text-ink-3">
          <div className="mx-auto max-w-6xl px-4 py-6 flex flex-wrap gap-x-6 gap-y-2">
            <span>Read-only. Lifeline never holds funds or asks you to sign anything.</span>
            <span>Data: Phoenix on-chain accounts + Phoenix public API. Liquidation prices are estimates.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}

function LogoMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="6" fill="var(--surface-2)" />
      <path
        d="M3 13h4l2-5 3 9 2.5-6 1.5 2H21"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
