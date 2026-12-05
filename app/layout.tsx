import type { ReactNode } from "react";
import Link from "next/link";
import { HeartPulse } from "lucide-react";
import "./globals.css";

export const metadata = {
  title: "SurvivalScope — Solana token survival study",
  description:
    "What share of Solana long-tail tokens are still alive after 7, 30 and 60 days — by DEX and launchpad — measured from CoinGecko Onchain data with sample sizes and methodology shown.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className="site-header-inner">
            <Link href="/" className="logo">
              <HeartPulse size={26} color="#f59e0b" />
              <span>
                SurvivalScope
                <span className="tag">Solana token survival study</span>
              </span>
            </Link>
            <nav className="site-nav">
              <Link href="/">Survival dashboard</Link>
              <Link href="#methodology">Methodology</Link>
            </nav>
          </div>
        </header>
        <main className="container">{children}</main>
        <footer className="site-footer">
          <div className="site-footer-inner">
            <span className="attribution">Data by Coingecko API</span>
            <span>Solana account data via public RPC (read-only).</span>
            <span>
              Research tool — every rate shows its sample size and method.
              Not financial advice.
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
