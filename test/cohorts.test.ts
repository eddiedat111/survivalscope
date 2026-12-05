import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  bucketForAge,
  buildReport,
  classifySurvival,
  dexFamily,
  fitHalfLife,
  isApproximateDate,
  median,
  poolAgeDays,
  reportToCsv,
} from "../lib/cohorts";
import type { BucketStats, Pool } from "../lib/types";

const NOW = Date.parse("2026-12-05T12:00:00Z");
const DAY = 86_400_000;

function mkPool(over: Partial<Pool> = {}): Pool {
  return {
    address: "Pool1111111111111111111111111111111111111",
    name: "TEST / SOL",
    dexId: "raydium",
    dexName: "Raydium",
    baseToken: {
      address: "Mint1111111111111111111111111111111111111",
      symbol: "TEST",
      name: "Test",
      decimals: 6,
      imageUrl: null,
      coingeckoCoinId: null,
    },
    quoteToken: {
      address: "So11111111111111111111111111111111111111112",
      symbol: "SOL",
      name: "Solana",
      decimals: 9,
      imageUrl: null,
      coingeckoCoinId: "solana",
    },
    basePriceUsd: 1,
    reserveUsd: 5000,
    fdvUsd: 100_000,
    volume24hUsd: 1000,
    priceChange24hPct: 0,
    txns24h: { buys: 10, sells: 9 },
    createdAt: new Date(NOW - 10 * DAY).toISOString(),
    ...over,
  };
}

const closeTo = (actual: number, expected: number, eps = 1e-6) =>
  assert.ok(
    Math.abs(actual - expected) < eps,
    `expected ${actual} ≈ ${expected} (±${eps})`,
  );

describe("age bucketing", () => {
  test("poolAgeDays computes fractional days", () => {
    const p = mkPool({ createdAt: new Date(NOW - 36 * 3600_000).toISOString() });
    closeTo(poolAgeDays(p, NOW)!, 1.5, 1e-9);
  });

  test("undated pool → null age", () => {
    assert.equal(poolAgeDays(mkPool({ createdAt: null }), NOW), null);
    assert.equal(poolAgeDays(mkPool({ createdAt: "garbage" }), NOW), null);
  });

  test("bucket boundaries", () => {
    assert.equal(bucketForAge(0).id, "0-1d");
    assert.equal(bucketForAge(0.99).id, "0-1d");
    assert.equal(bucketForAge(1).id, "1-7d");
    assert.equal(bucketForAge(6.9).id, "1-7d");
    assert.equal(bucketForAge(7).id, "7-14d");
    assert.equal(bucketForAge(14).id, "14-30d");
    assert.equal(bucketForAge(30).id, "30-60d");
    assert.equal(bucketForAge(60).id, "60-90d");
    assert.equal(bucketForAge(90).id, "90d+");
    assert.equal(bucketForAge(5000).id, "90d+");
  });

  test("midnight timestamps flagged approximate, others not", () => {
    assert.equal(isApproximateDate("2026-05-01T00:00:06Z"), true);
    assert.equal(isApproximateDate("2026-05-01T00:00:00Z"), true);
    assert.equal(isApproximateDate("2026-05-01T00:01:00Z"), false);
    assert.equal(isApproximateDate("2026-11-30T16:46:49Z"), false);
    assert.equal(isApproximateDate(null), false);
  });
});

describe("survival classification", () => {
  test("liquidity + volume → alive", () => {
    const c = classifySurvival(mkPool({ reserveUsd: 5000, volume24hUsd: 10 }), 1000);
    assert.equal(c.alive, true);
    assert.equal(c.byActivityRule, false);
    assert.equal(c.zombie, false);
  });

  test("below threshold → dead", () => {
    const c = classifySurvival(mkPool({ reserveUsd: 999, volume24hUsd: 5000 }), 1000);
    assert.equal(c.alive, false);
  });

  test("liquidity but zero volume → zombie, not alive", () => {
    const c = classifySurvival(mkPool({ reserveUsd: 50_000, volume24hUsd: 0 }), 1000);
    assert.equal(c.alive, false);
    assert.equal(c.zombie, true);
  });

  test("reserve unreported (0) + strong volume → alive by activity", () => {
    const c = classifySurvival(
      mkPool({ dexId: "pumpswap", reserveUsd: 0, volume24hUsd: 30_000_000 }),
      1000,
    );
    assert.equal(c.alive, true);
    assert.equal(c.byActivityRule, true);
    assert.equal(c.reserveUnreported, true);
  });

  test("reserve unreported + weak volume → dead", () => {
    const c = classifySurvival(mkPool({ reserveUsd: 0, volume24hUsd: 500 }), 1000);
    assert.equal(c.alive, false);
    assert.equal(c.reserveUnreported, true);
  });

  test("threshold is respected exactly", () => {
    assert.equal(
      classifySurvival(mkPool({ reserveUsd: 1000, volume24hUsd: 1 }), 1000).alive,
      true,
    );
    assert.equal(
      classifySurvival(mkPool({ reserveUsd: 999.99, volume24hUsd: 1 }), 1000).alive,
      false,
    );
  });
});

describe("median", () => {
  test("odd count", () => assert.equal(median([3, 1, 2]), 2));
  test("even count", () => assert.equal(median([1, 2, 3, 4]), 2.5));
  test("empty → null", () => assert.equal(median([]), null));
  test("does not mutate input", () => {
    const v = [3, 1, 2];
    median(v);
    assert.deepEqual(v, [3, 1, 2]);
  });
});

describe("dex families", () => {
  test("known ids map to families", () => {
    assert.equal(dexFamily("raydium-clmm"), "Raydium");
    assert.equal(dexFamily("orca"), "Orca");
    assert.equal(dexFamily("meteora-damm-v2"), "Meteora");
    assert.equal(dexFamily("pump-fun"), "Pump.fun ecosystem");
    assert.equal(dexFamily("pumpswap"), "Pump.fun ecosystem");
    assert.equal(dexFamily("manifest"), "Other");
  });
});

describe("half-life fit", () => {
  const mkBuckets = (rates: [number, number][]): BucketStats[] =>
    rates.map(([midDays, rate], i) => ({
      bucketId: `b${i}`,
      label: `b${i}`,
      midDays,
      n: 100,
      alive: Math.round(rate * 100),
      survivalRate: rate,
      zombies: 0,
      medianReserveUsd: null,
      reserveUnreported: 0,
    }));

  test("perfect exponential with 10d half-life → ≈10", () => {
    // S(t) = 0.5^(t/10)
    const pts: [number, number][] = [0.5, 4, 10.5, 22, 45, 75].map((t) => [
      t,
      Math.pow(0.5, t / 10),
    ]);
    const hl = fitHalfLife(mkBuckets(pts));
    assert.ok(hl !== null);
    closeTo(hl, 10, 0.05);
  });

  test("flat survival → null (no decay)", () => {
    const hl = fitHalfLife(mkBuckets([[1, 0.5], [10, 0.5], [30, 0.5], [60, 0.5]]));
    assert.equal(hl, null);
  });

  test("rising survival → null", () => {
    const hl = fitHalfLife(mkBuckets([[1, 0.2], [10, 0.4], [30, 0.6], [60, 0.8]]));
    assert.equal(hl, null);
  });

  test("fewer than 3 usable buckets → null", () => {
    const hl = fitHalfLife(mkBuckets([[1, 0.9], [30, 0.3]]));
    assert.equal(hl, null);
  });

  test("small-n buckets are excluded", () => {
    const buckets = mkBuckets([[0.5, 0.97], [10.5, 0.48], [45, 0.04], [75, 0.005]]);
    buckets[3].n = 3; // below minN
    const hl = fitHalfLife(buckets);
    assert.ok(hl !== null && hl > 5 && hl < 20, `hl=${hl}`);
  });
});

describe("buildReport", () => {
  const meta = {
    fetchedAt: "2026-12-05T12:00:00Z",
    frames: ["test"],
    pagesFetched: 1,
    poolsBeforeDedupe: 0,
  };

  function fixture(): Pool[] {
    const pools: Pool[] = [];
    // 40 pools aged 40d (30-60d bucket): 10 alive, 30 dead
    for (let i = 0; i < 40; i++) {
      pools.push(
        mkPool({
          address: `Old${i}`.padEnd(40, "1"),
          createdAt: new Date(NOW - 40 * DAY).toISOString(),
          reserveUsd: i < 10 ? 5000 : 100,
          volume24hUsd: i < 10 ? 500 : 0,
        }),
      );
    }
    // 30 pools aged ~0.4d: 24 alive, 3 zombie, 3 dead
    for (let i = 0; i < 30; i++) {
      pools.push(
        mkPool({
          address: `New${i}`.padEnd(40, "2"),
          createdAt: new Date(NOW - 0.5 * DAY + 3 * 3600_000).toISOString(),
          reserveUsd: i < 27 ? 8000 : 50,
          volume24hUsd: i < 24 ? 900 : 0,
        }),
      );
    }
    // 1 undated pool (dropped), 1 backfilled-date pool (90d+)
    pools.push(mkPool({ address: "NoDate".padEnd(40, "3"), createdAt: null }));
    pools.push(
      mkPool({
        address: "Backfill".padEnd(40, "4"),
        createdAt: "2026-05-01T00:00:03Z",
        reserveUsd: 9000,
        volume24hUsd: 100,
      }),
    );
    return pools;
  }

  test("bucket counts, rates, zombies, drops", () => {
    const r = buildReport(fixture(), meta, 1000, NOW);
    assert.equal(r.sampleSize, 71);
    assert.equal(r.sampling.droppedNoDate, 1);
    assert.equal(r.sampling.backfilledDates, 1);
    const old = r.buckets.find((b) => b.bucketId === "30-60d")!;
    assert.equal(old.n, 40);
    assert.equal(old.alive, 10);
    closeTo(old.survivalRate!, 0.25, 1e-12);
    const fresh = r.buckets.find((b) => b.bucketId === "0-1d")!;
    assert.equal(fresh.n, 30);
    assert.equal(fresh.alive, 24);
    assert.equal(fresh.zombies, 3);
    const oldest = r.buckets.find((b) => b.bucketId === "90d+")!;
    assert.equal(oldest.n, 1);
    assert.equal(oldest.alive, 1);
  });

  test("every bucket carries n (no rate without sample size)", () => {
    const r = buildReport(fixture(), meta, 1000, NOW);
    for (const b of r.buckets) {
      assert.equal(typeof b.n, "number");
      if (b.n === 0) assert.equal(b.survivalRate, null);
    }
  });

  test("median reserve excludes unreported zeros", () => {
    const pools = [
      mkPool({ address: "A".padEnd(40, "5"), reserveUsd: 0, volume24hUsd: 5000 }),
      mkPool({ address: "B".padEnd(40, "6"), reserveUsd: 2000, volume24hUsd: 5 }),
      mkPool({ address: "C".padEnd(40, "7"), reserveUsd: 4000, volume24hUsd: 5 }),
    ];
    const r = buildReport(pools, meta, 1000, NOW);
    const b = r.buckets.find((x) => x.bucketId === "7-14d")!;
    assert.equal(b.medianReserveUsd, 3000);
    assert.equal(b.reserveUnreported, 1);
    assert.equal(r.dataQuality.aliveByActivityRule, 1);
  });

  test("findings quote the 30-60d rate with n", () => {
    const r = buildReport(fixture(), meta, 1000, NOW);
    assert.ok(
      r.findings.some((f) => f.includes("25.0%") && f.includes("n=40")),
      `findings: ${r.findings.join(" | ")}`,
    );
  });

  test("oldest survivors are alive and age-sorted", () => {
    const r = buildReport(fixture(), meta, 1000, NOW);
    assert.ok(r.oldestSurvivors.length > 0);
    assert.equal(r.oldestSurvivors[0].createdAt, "2026-05-01T00:00:03Z");
  });

  test("CSV has header + overall + per-dex rows", () => {
    const r = buildReport(fixture(), meta, 1000, NOW);
    const csv = reportToCsv(r);
    const lines = csv.trim().split("\n");
    assert.ok(lines[0].startsWith("cohort,dex_family,n,alive"));
    // 7 overall + 7 for Raydium family (all fixture pools are raydium)
    assert.equal(lines.length, 1 + 7 + 7);
    assert.ok(csv.includes("30–60 days,ALL,40,10,0.2500"));
  });
});
