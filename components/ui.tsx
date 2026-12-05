"use client";

import type { ReactNode } from "react";
import { AlertTriangle, Info } from "lucide-react";
import type { DataSource } from "@/lib/types";

/** Shown whenever the numbers on screen are sample fixtures, not live data. */
export function SampleBanner({ source }: { source: DataSource }) {
  if (source !== "sample") return null;
  return (
    <div className="banner banner-sample">
      <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
      <div>
        <strong>SAMPLE DATA.</strong> No <code>COINGECKO_API_KEY</code> is
        configured, so you are seeing clearly-labeled sample fixtures — not
        live market data. Copy <code>.env.example</code> to <code>.env</code>,
        set your key, and restart for live CoinGecko data.
      </div>
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="banner banner-error">
      <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
      <div>
        <strong>Data error:</strong> {message}
      </div>
    </div>
  );
}

export function Stat({
  label,
  value,
  assumes,
  tone,
}: {
  label: string;
  value: ReactNode;
  /** The assumptions behind this number — always shown (judging lens). */
  assumes?: string;
  tone?: "pos" | "neg" | "warn";
}) {
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className={`value ${tone ?? ""}`}>{value}</div>
      {assumes && <div className="assumes">{assumes}</div>}
    </div>
  );
}

export function Attribution() {
  return (
    <p className="small muted" style={{ display: "flex", gap: 6, alignItems: "center" }}>
      <Info size={14} /> Data by Coingecko API
    </p>
  );
}

/** Fetch JSON from our own API routes (envelope shape). */
export async function fetchApi<T>(url: string): Promise<{
  source: DataSource;
  hasApiKey: boolean;
  data: T;
  error?: string;
}> {
  const res = await fetch(url);
  const body = await res.json();
  return body;
}
