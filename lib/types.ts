/**
 * Shared domain types for SurvivalScope.
 *
 * A "pool" is one Solana liquidity pool as reported by the CoinGecko
 * Onchain API. SurvivalScope samples pools across the whole indexed
 * population, buckets them by age (pool_created_at), and measures what
 * share of each age cohort is still "alive" today.
 */

export interface TokenInfo {
  /** Solana mint address (base58). */
  address: string;
  symbol: string;
  name: string;
  decimals: number | null;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
}

export interface Pool {
  /** Pool account address (base58). */
  address: string;
  /** e.g. "SOL / USDC" */
  name: string;
  dexId: string;
  dexName: string;
  baseToken: TokenInfo;
  quoteToken: TokenInfo;
  /** Base token price in USD. */
  basePriceUsd: number;
  /** Total reserves in USD (CoinGecko `reserve_in_usd`). 0 may mean
   *  "not reported" for some DEXes (e.g. PumpSwap) — see cohorts.ts. */
  reserveUsd: number;
  fdvUsd: number | null;
  volume24hUsd: number;
  priceChange24hPct: number | null;
  txns24h: { buys: number; sells: number } | null;
  /** ISO timestamp from CoinGecko `pool_created_at`. */
  createdAt: string | null;
}

/** Where the numbers on screen came from. */
export type DataSource = "live" | "sample";

export interface ApiEnvelope<T> {
  source: DataSource;
  /** True when COINGECKO_API_KEY is configured on the server. */
  hasApiKey: boolean;
  data: T;
  error?: string;
}

// ---------------------------------------------------------------------------
// Cohort / survival types
// ---------------------------------------------------------------------------

/** DEX family grouping used for per-launchpad comparisons. */
export type DexFamily =
  | "Raydium"
  | "Orca"
  | "Meteora"
  | "Pump.fun ecosystem"
  | "Other";

export interface AgeBucket {
  id: string;
  label: string;
  minDays: number;
  maxDays: number; // exclusive; Infinity for the last bucket
  /** Midpoint age in days used for curve fitting (capped for 90d+). */
  midDays: number;
}

export interface BucketStats {
  bucketId: string;
  label: string;
  midDays: number;
  /** Sample size — always shown next to any rate. */
  n: number;
  alive: number;
  /** alive / n, or null when n = 0. */
  survivalRate: number | null;
  /** Pools with liquidity but zero 24h volume ("stranded liquidity"). */
  zombies: number;
  /** Median reserve among pools with a reported (non-zero) reserve. */
  medianReserveUsd: number | null;
  /** Pools whose reserve CoinGecko does not report (reserve === 0). */
  reserveUnreported: number;
}

export interface DexStats {
  family: DexFamily;
  n: number;
  alive: number;
  survivalRate: number | null;
  /** Exponential-decay half-life estimate in days, null if not fittable. */
  halfLifeDays: number | null;
  buckets: BucketStats[];
}

export interface CohortReport {
  /** ISO timestamp of when the underlying data was fetched. */
  fetchedAt: string;
  /** Survival liquidity threshold in USD used for this report. */
  thresholdUsd: number;
  /** Total pools in the sample after dedupe. */
  sampleSize: number;
  /** How the sample was drawn (frames, pages, strides). */
  sampling: {
    frames: string[];
    pagesFetched: number;
    poolsBeforeDedupe: number;
    /** Oldest / newest pool_created_at in the sample (ISO). */
    oldestCreatedAt: string | null;
    newestCreatedAt: string | null;
    /** Pools whose created_at looks index-backfilled (2026-05-01T00:00:0x). */
    backfilledDates: number;
    /** Pools dropped because created_at was missing/unparseable. */
    droppedNoDate: number;
  };
  buckets: BucketStats[];
  byDex: DexStats[];
  /** Overall exponential half-life across all pools (days). */
  overallHalfLifeDays: number | null;
  /** Deterministic findings sentences generated from the stats. */
  findings: string[];
  /** Top surviving pools (oldest alive pools) for the table. */
  oldestSurvivors: Pool[];
  /** Data-quality disclosures (counts + notes). */
  dataQuality: {
    reserveUnreported: number;
    aliveByActivityRule: number;
    notes: string[];
  };
}
