import { NextRequest } from "next/server";
import { fail, ok } from "@/lib/api-helpers";
import { buildReport, DEFAULT_THRESHOLD_USD } from "@/lib/cohorts";
import { hasApiKey, samplePools } from "@/lib/coingecko";
import { SAMPLE_META, samplePools as sampleFixtures } from "@/lib/sample";
import type { CohortReport, Pool } from "@/lib/types";

export const dynamic = "force-dynamic";
// Cold sampling walks ~90 paginated API requests; allow time for it.
export const maxDuration = 300;

interface CachedSample {
  pools: Pool[];
  fetchedAt: string;
  frames: string[];
  pagesFetched: number;
  poolsBeforeDedupe: number;
  at: number;
}

// In-memory memo so threshold changes don't re-walk the sampler.
// (Raw API responses are additionally disk-cached for 1h.)
let memo: CachedSample | null = null;
const MEMO_TTL_MS = 30 * 60 * 1000;

async function getSample(): Promise<CachedSample> {
  if (memo && Date.now() - memo.at < MEMO_TTL_MS) return memo;
  const result = await samplePools();
  memo = {
    pools: result.pools,
    fetchedAt: new Date().toISOString(),
    frames: result.frames,
    pagesFetched: result.pagesFetched,
    poolsBeforeDedupe: result.poolsBeforeDedupe,
    at: Date.now(),
  };
  return memo;
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("threshold");
  const parsed = raw ? Number(raw) : NaN;
  const thresholdUsd =
    Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_THRESHOLD_USD;

  try {
    if (!hasApiKey()) {
      const report = buildReport(
        sampleFixtures(),
        { fetchedAt: new Date().toISOString(), ...SAMPLE_META },
        thresholdUsd,
        Date.now(),
      );
      return ok<CohortReport>(report, "sample");
    }
    const sample = await getSample();
    const report = buildReport(
      sample.pools,
      {
        fetchedAt: sample.fetchedAt,
        frames: sample.frames,
        pagesFetched: sample.pagesFetched,
        poolsBeforeDedupe: sample.poolsBeforeDedupe,
      },
      thresholdUsd,
      Date.now(),
    );
    return ok<CohortReport>(report, "live");
  } catch (err) {
    return fail<CohortReport | null>(err, null);
  }
}
