/**
 * SurvivalScope insight engine (pure TypeScript, no I/O).
 *
 * Everything here is deterministic given a pool sample, so it can be
 * unit-tested on fixtures. The API route fetches pools; this module
 * turns them into cohort survival statistics.
 *
 * Survival definition (documented in the UI and README):
 *   alive  ⟺  reserveUsd ≥ threshold AND volume24h > 0
 * Data-quality adjustment: CoinGecko does not report reserves for some
 * DEXes (notably PumpSwap — reserve_in_usd is 0 even for pools with
 * tens of millions in daily volume). Pools with reserve exactly 0 but
 * ≥ $1,000 of 24h volume are therefore classified alive-by-activity,
 * and counted separately so the adjustment is auditable.
 *
 * "Zombie" = reserve ≥ threshold but zero 24h volume (stranded
 * liquidity that nobody trades against).
 */

import type {
  AgeBucket,
  BucketStats,
  CohortReport,
  DexFamily,
  DexStats,
  Pool,
} from "./types";

export const AGE_BUCKETS: AgeBucket[] = [
  { id: "0-1d", label: "0–1 days", minDays: 0, maxDays: 1, midDays: 0.5 },
  { id: "1-7d", label: "1–7 days", minDays: 1, maxDays: 7, midDays: 4 },
  { id: "7-14d", label: "7–14 days", minDays: 7, maxDays: 14, midDays: 10.5 },
  { id: "14-30d", label: "14–30 days", minDays: 14, maxDays: 30, midDays: 22 },
  { id: "30-60d", label: "30–60 days", minDays: 30, maxDays: 60, midDays: 45 },
  { id: "60-90d", label: "60–90 days", minDays: 60, maxDays: 90, midDays: 75 },
  {
    id: "90d+",
    label: "90+ days",
    minDays: 90,
    maxDays: Infinity,
    midDays: 120,
  },
];

export const DEFAULT_THRESHOLD_USD = 1000;
/** 24h volume at/above which a reserve-unreported pool counts as active. */
export const ACTIVITY_VOLUME_FLOOR_USD = 1000;
/** Minimum bucket size for a rate to be quoted in findings text. */
export const MIN_N_FOR_FINDING = 20;

const DEX_FAMILIES: Record<string, DexFamily> = {
  raydium: "Raydium",
  "raydium-clmm": "Raydium",
  orca: "Orca",
  meteora: "Meteora",
  "meteora-dlmm": "Meteora",
  "meteora-damm-v2": "Meteora",
  "meteora-dbc": "Meteora",
  "pump-fun": "Pump.fun ecosystem",
  pumpfun: "Pump.fun ecosystem",
  pumpswap: "Pump.fun ecosystem",
};

export function dexFamily(dexId: string): DexFamily {
  return DEX_FAMILIES[dexId] ?? "Other";
}

export const DEX_FAMILY_ORDER: DexFamily[] = [
  "Pump.fun ecosystem",
  "Raydium",
  "Meteora",
  "Orca",
  "Other",
];

/**
 * CoinGecko backfills pool_created_at for some older pools to exactly
 * midnight (observed: clusters at 2026-05-01T00:00:0xZ). A creation
 * timestamp in the first minute of a UTC day is treated as approximate:
 * the pool is at least that old. Such pools still bucket correctly for
 * the 90d+ cohort because the backfill date is itself >90 days old.
 */
export function isApproximateDate(createdAt: string | null): boolean {
  if (!createdAt) return false;
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return false;
  const secs =
    d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
  return secs < 60;
}

/** Pool age in fractional days at `nowMs`, or null if undated. */
export function poolAgeDays(pool: Pool, nowMs: number): number | null {
  if (!pool.createdAt) return null;
  const t = Date.parse(pool.createdAt);
  if (Number.isNaN(t)) return null;
  const days = (nowMs - t) / 86_400_000;
  return days < 0 ? 0 : days;
}

export function bucketForAge(ageDays: number): AgeBucket {
  for (const b of AGE_BUCKETS) {
    if (ageDays >= b.minDays && ageDays < b.maxDays) return b;
  }
  return AGE_BUCKETS[AGE_BUCKETS.length - 1];
}

export interface SurvivalClass {
  alive: boolean;
  /** Alive only via the reserve-unreported activity rule. */
  byActivityRule: boolean;
  /** Has liquidity but no trading in 24h. */
  zombie: boolean;
  /** CoinGecko reported reserve === 0 (not reported for this DEX). */
  reserveUnreported: boolean;
}

export function classifySurvival(
  pool: Pool,
  thresholdUsd: number,
): SurvivalClass {
  const reserveUnreported = pool.reserveUsd === 0;
  const byLiquidity =
    pool.reserveUsd >= thresholdUsd && pool.volume24hUsd > 0;
  const byActivityRule =
    !byLiquidity &&
    reserveUnreported &&
    pool.volume24hUsd >= ACTIVITY_VOLUME_FLOOR_USD;
  const zombie = pool.reserveUsd >= thresholdUsd && pool.volume24hUsd === 0;
  return {
    alive: byLiquidity || byActivityRule,
    byActivityRule,
    zombie,
    reserveUnreported,
  };
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function statsFor(
  pools: Pool[],
  thresholdUsd: number,
  nowMs: number,
): BucketStats[] {
  const byBucket = new Map<string, Pool[]>();
  for (const b of AGE_BUCKETS) byBucket.set(b.id, []);
  for (const p of pools) {
    const age = poolAgeDays(p, nowMs);
    if (age === null) continue;
    byBucket.get(bucketForAge(age).id)!.push(p);
  }
  return AGE_BUCKETS.map((b) => {
    const list = byBucket.get(b.id)!;
    let alive = 0;
    let zombies = 0;
    let reserveUnreported = 0;
    const reportedReserves: number[] = [];
    for (const p of list) {
      const c = classifySurvival(p, thresholdUsd);
      if (c.alive) alive++;
      if (c.zombie) zombies++;
      if (c.reserveUnreported) reserveUnreported++;
      else reportedReserves.push(p.reserveUsd);
    }
    return {
      bucketId: b.id,
      label: b.label,
      midDays: b.midDays,
      n: list.length,
      alive,
      survivalRate: list.length ? alive / list.length : null,
      zombies,
      medianReserveUsd: median(reportedReserves),
      reserveUnreported,
    };
  });
}

/**
 * Exponential-decay half-life from bucket survival rates:
 * fit ln(S) = a − λ·t by least squares over buckets with n ≥ minN and
 * S > 0; half-life = ln 2 / λ. Returns null when the fit is degenerate
 * (fewer than 3 points, or survival does not decay).
 */
export function fitHalfLife(
  buckets: BucketStats[],
  minN = MIN_N_FOR_FINDING,
): number | null {
  const pts = buckets
    .filter(
      (b) =>
        b.n >= minN && b.survivalRate !== null && b.survivalRate > 0,
    )
    .map((b) => ({ t: b.midDays, y: Math.log(b.survivalRate!) }));
  if (pts.length < 3) return null;
  const n = pts.length;
  const meanT = pts.reduce((s, p) => s + p.t, 0) / n;
  const meanY = pts.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of pts) {
    num += (p.t - meanT) * (p.y - meanY);
    den += (p.t - meanT) ** 2;
  }
  if (den === 0) return null;
  const slope = num / den; // = −λ
  if (slope >= 0) return null;
  return Math.LN2 / -slope;
}

function pct(rate: number | null): string {
  return rate === null ? "—" : `${(rate * 100).toFixed(1)}%`;
}

function usd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

/**
 * Deterministic findings sentences. Every sentence is derived from the
 * computed stats and only emitted when the underlying sample is large
 * enough (n ≥ MIN_N_FOR_FINDING) to support the claim.
 */
export function findingsText(report: CohortReport): string[] {
  const out: string[] = [];
  const T = report.thresholdUsd;
  const byId = new Map(report.buckets.map((b) => [b.bucketId, b]));

  const b17 = byId.get("1-7d");
  if (b17 && b17.n >= MIN_N_FOR_FINDING && b17.survivalRate !== null) {
    out.push(
      `The first week is the cliff: only ${pct(b17.survivalRate)} of pools aged 1–7 days are still alive (n=${b17.n}).`,
    );
  }
  const b3060 = byId.get("30-60d");
  if (b3060 && b3060.n >= MIN_N_FOR_FINDING && b3060.survivalRate !== null) {
    out.push(
      `${pct(b3060.survivalRate)} of indexed pools created 30–60 days ago still meet the alive bar (≥${usd(T)} liquidity + trading, n=${b3060.n}) — an upper bound, since fully de-indexed pools leave the frame.`,
    );
  }
  const b714 = byId.get("7-14d");
  if (b714 && b714.n >= MIN_N_FOR_FINDING && b714.survivalRate !== null) {
    out.push(
      `Two weeks in, ${pct(b714.survivalRate)} of pools are still alive (7–14 day cohort, n=${b714.n}).`,
    );
  }
  const b01 = byId.get("0-1d");
  if (
    b01 &&
    b3060 &&
    b01.medianReserveUsd !== null &&
    b3060.medianReserveUsd !== null &&
    b01.n >= MIN_N_FOR_FINDING &&
    b3060.n >= MIN_N_FOR_FINDING
  ) {
    out.push(
      `Median reported liquidity is ${usd(b01.medianReserveUsd)} for pools under a day old and ${usd(b3060.medianReserveUsd)} at 30–60 days.`,
    );
  }

  const fitted = report.byDex.filter(
    (d) => d.halfLifeDays !== null && d.n >= 100,
  );
  if (fitted.length >= 2) {
    const sorted = [...fitted].sort(
      (a, b) => a.halfLifeDays! - b.halfLifeDays!,
    );
    const fastest = sorted[0];
    const slowest = sorted[sorted.length - 1];
    if (fastest.family !== slowest.family) {
      out.push(
        `${fastest.family} pools die fastest (liquidity half-life ≈ ${fastest.halfLifeDays!.toFixed(1)} days) while ${slowest.family} pools last longest (≈ ${slowest.halfLifeDays!.toFixed(1)} days).`,
      );
    }
  }

  const totalZombies = report.buckets.reduce((s, b) => s + b.zombies, 0);
  if (report.sampleSize > 0 && totalZombies > 0) {
    out.push(
      `${pct(totalZombies / report.sampleSize)} of sampled pools are zombies: ≥${usd(T)} liquidity but zero trades in 24h (${totalZombies} pools).`,
    );
  }

  if (report.overallHalfLifeDays !== null) {
    out.push(
      `Across all DEXes, pool survival decays with a half-life of ≈ ${report.overallHalfLifeDays.toFixed(1)} days.`,
    );
  }

  return out;
}

export interface ReportMeta {
  fetchedAt: string;
  frames: string[];
  pagesFetched: number;
  poolsBeforeDedupe: number;
}

export function buildReport(
  pools: Pool[],
  meta: ReportMeta,
  thresholdUsd: number,
  nowMs: number,
): CohortReport {
  const dated = pools.filter((p) => poolAgeDays(p, nowMs) !== null);
  const droppedNoDate = pools.length - dated.length;
  const backfilledDates = dated.filter((p) =>
    isApproximateDate(p.createdAt),
  ).length;

  const buckets = statsFor(dated, thresholdUsd, nowMs);

  const byDex: DexStats[] = DEX_FAMILY_ORDER.map((family) => {
    const famPools = dated.filter((p) => dexFamily(p.dexId) === family);
    const famBuckets = statsFor(famPools, thresholdUsd, nowMs);
    const alive = famPools.filter(
      (p) => classifySurvival(p, thresholdUsd).alive,
    ).length;
    return {
      family,
      n: famPools.length,
      alive,
      survivalRate: famPools.length ? alive / famPools.length : null,
      halfLifeDays: fitHalfLife(famBuckets),
      buckets: famBuckets,
    };
  }).filter((d) => d.n > 0);

  let reserveUnreported = 0;
  let aliveByActivityRule = 0;
  for (const p of dated) {
    const c = classifySurvival(p, thresholdUsd);
    if (c.reserveUnreported) reserveUnreported++;
    if (c.byActivityRule) aliveByActivityRule++;
  }

  const created = dated
    .map((p) => p.createdAt!)
    .filter(Boolean)
    .sort();
  const oldestSurvivors = dated
    .filter((p) => classifySurvival(p, thresholdUsd).alive)
    .sort(
      (a, b) =>
        (poolAgeDays(b, nowMs) ?? 0) - (poolAgeDays(a, nowMs) ?? 0),
    )
    .slice(0, 15);

  const report: CohortReport = {
    fetchedAt: meta.fetchedAt,
    thresholdUsd,
    sampleSize: dated.length,
    sampling: {
      frames: meta.frames,
      pagesFetched: meta.pagesFetched,
      poolsBeforeDedupe: meta.poolsBeforeDedupe,
      oldestCreatedAt: created[0] ?? null,
      newestCreatedAt: created[created.length - 1] ?? null,
      backfilledDates,
      droppedNoDate,
    },
    buckets,
    byDex,
    overallHalfLifeDays: fitHalfLife(buckets),
    findings: [],
    oldestSurvivors,
    dataQuality: {
      reserveUnreported,
      aliveByActivityRule,
      notes: [
        `CoinGecko does not report reserves for ${reserveUnreported} sampled pools (reserve_in_usd = 0, mostly PumpSwap); ${aliveByActivityRule} of them count as alive via the ≥$1,000 24h-volume activity rule.`,
        `${backfilledDates} pools carry an index-backfilled creation date (exactly midnight UTC); their age is a lower bound and they fall in the 90+ day cohort.`,
        "Survival rates are cross-sectional: each cohort is measured once, today. Pools CoinGecko has de-indexed entirely are not in the frame, so older-cohort survival is an upper bound.",
      ],
    },
  };
  report.findings = findingsText(report);
  return report;
}

/** CSV export: one row per bucket × (overall + DEX family). */
export function reportToCsv(report: CohortReport): string {
  const header =
    "cohort,dex_family,n,alive,survival_rate,zombies,median_reserve_usd,reserve_unreported,threshold_usd,fetched_at";
  const rows: string[] = [header];
  const push = (label: string, fam: string, b: BucketStats) => {
    rows.push(
      [
        label,
        fam,
        b.n,
        b.alive,
        b.survivalRate === null ? "" : b.survivalRate.toFixed(4),
        b.zombies,
        b.medianReserveUsd === null ? "" : Math.round(b.medianReserveUsd),
        b.reserveUnreported,
        report.thresholdUsd,
        report.fetchedAt,
      ].join(","),
    );
  };
  for (const b of report.buckets) push(b.label, "ALL", b);
  for (const d of report.byDex) {
    for (const b of d.buckets) push(b.label, d.family, b);
  }
  return rows.join("\n") + "\n";
}
