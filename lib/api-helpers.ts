import { NextResponse } from "next/server";
import { CoinGeckoError, hasApiKey } from "./coingecko";
import type { ApiEnvelope } from "./types";

/** Wrap data in the standard envelope the UI expects. */
export function ok<T>(data: T, source: "live" | "sample"): NextResponse {
  const body: ApiEnvelope<T> = { source, hasApiKey: hasApiKey(), data };
  return NextResponse.json(body);
}

/** Map an unknown error to a JSON error response. */
export function fail<T>(err: unknown, fallback: T): NextResponse {
  const status = err instanceof CoinGeckoError ? err.status : 500;
  const message = err instanceof Error ? err.message : "Unknown error";
  const body: ApiEnvelope<T> = {
    source: "live",
    hasApiKey: hasApiKey(),
    data: fallback,
    error: message,
  };
  return NextResponse.json(body, { status });
}

/** Validate a Solana base58 address (32–44 chars, base58 alphabet). */
export function isSolanaAddress(addr: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
}
