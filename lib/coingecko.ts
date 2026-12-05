/**
 * CoinGecko Onchain API client (server-side only).
 *
 * Auth: the API key comes ONLY from the COINGECKO_API_KEY environment
 * variable. Base URL from COINGECKO_API_BASE (default: public/demo API).
 * The auth header is auto-selected from the base URL
 * (x-cg-pro-api-key for pro-api.coingecko.com, x-cg-demo-api-key
 * otherwise) and can be overridden with COINGECKO_API_HEADER.
 *
 * Responses are cached on disk for 1 hour (see lib/cache.ts) because
 * the cohort sampler pages through ~90 requests per cold load.
 *
 * When no key is configured, callers fall back to labeled sample data
 * (see lib/sample.ts) so the app still boots for judges.
 */

import { cacheGet, cacheSet } from "./cache";
import type { Pool, TokenInfo } from "./types";

const NETWORK = "solana";
const INCLUDE = "base_token,quote_token,dex";

export function hasApiKey(): boolean {
  return Boolean(process.env.COINGECKO_API_KEY);
}

function apiBase(): string {
  return (
    process.env.COINGECKO_API_BASE ?? "https://api.coingecko.com/api/v3"
  ).replace(/\/$/, "");
}

function authHeaderName(): string {
  if (process.env.COINGECKO_API_HEADER) return process.env.COINGECKO_API_HEADER;
  return apiBase().includes("pro-api")
    ? "x-cg-pro-api-key"
    : "x-cg-demo-api-key";
}

export class CoinGeckoError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function cgFetch(path: string, useCache = true): Promise<unknown> {
  if (useCache) {
    const hit = await cacheGet(path);
    if (hit !== null) return hit;
  }
  const key = process.env.COINGECKO_API_KEY;
  const headers: Record<string, string> = { accept: "application/json" };
  if (key) headers[authHeaderName()] = key;

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${apiBase()}${path}`, {
        headers,
        cache: "no-store",
      });
      if (res.status === 429) {
        // Rate limited: back off and retry.
        await sleep(1500 * (attempt + 1));
        continue;
      }
      if (!res.ok) {
        let detail = res.statusText;
        try {
          const body = (await res.json()) as {
            status?: { error_message?: string };
          };
          if (body?.status?.error_message) detail = body.status.error_message;
        } catch {
          /* keep statusText */
        }
        throw new CoinGeckoError(
          res.status,
          `CoinGecko API ${res.status}: ${detail}`,
        );
      }
      const json = await res.json();
      if (useCache) await cacheSet(path, json);
      return json;
    } catch (err) {
      lastError = err;
      if (err instanceof CoinGeckoError) throw err;
      await sleep(800 * (attempt + 1));
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new CoinGeckoError(0, "CoinGecko request failed after retries");
}

// ---------------------------------------------------------------------------
// Response parsing (JSON:API style)
// ---------------------------------------------------------------------------

interface RawToken {
  id: string;
  type: string;
  attributes: {
    address?: string;
    name?: string;
    symbol?: string;
    decimals?: number;
    image_url?: string;
    coingecko_coin_id?: string;
  };
}

interface RawPool {
  id: string;
  type: string;
  attributes: Record<string, unknown>;
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

function num(v: unknown): number {
  const n = typeof v === "string" ? Number(v) : (v as number);
  return Number.isFinite(n) ? n : 0;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === "string" ? Number(v) : (v as number);
  return Number.isFinite(n) ? n : null;
}

/** "solana_<mint>" → "<mint>" */
function mintFromId(id: string | undefined): string {
  if (!id) return "";
  return id.startsWith(`${NETWORK}_`) ? id.slice(NETWORK.length + 1) : id;
}

function parseToken(
  relId: string | undefined,
  byId: Map<string, RawToken>,
): TokenInfo {
  const raw = relId ? byId.get(relId) : undefined;
  const address = raw?.attributes.address ?? mintFromId(relId);
  return {
    address,
    symbol: raw?.attributes.symbol ?? "?",
    name: raw?.attributes.name ?? "Unknown token",
    decimals: raw?.attributes.decimals ?? null,
    imageUrl: raw?.attributes.image_url ?? null,
    coingeckoCoinId: raw?.attributes.coingecko_coin_id ?? null,
  };
}

function parsePool(raw: RawPool, byId: Map<string, RawToken>): Pool {
  const a = raw.attributes;
  const volume = (a.volume_usd ?? {}) as Record<string, unknown>;
  const change = (a.price_change_percentage ?? {}) as Record<string, unknown>;
  const txns = (a.transactions ?? {}) as Record<
    string,
    { buys?: number; sells?: number }
  >;
  const dexId = raw.relationships?.dex?.data?.id ?? "unknown";
  const poolName = String(a.name ?? "Unknown pool");
  const baseToken = parseToken(raw.relationships?.base_token?.data?.id, byId);
  const quoteToken = parseToken(raw.relationships?.quote_token?.data?.id, byId);
  const nameParts = poolName.split("/").map((s) => s.trim());
  if (baseToken.symbol === "?" && nameParts[0]) baseToken.symbol = nameParts[0];
  if (quoteToken.symbol === "?" && nameParts[1]) quoteToken.symbol = nameParts[1];
  return {
    address: String(a.address ?? ""),
    name: poolName,
    dexId,
    dexName: dexDisplayName(dexId),
    baseToken,
    quoteToken,
    basePriceUsd: num(a.base_token_price_usd),
    reserveUsd: num(a.reserve_in_usd),
    fdvUsd: numOrNull(a.fdv_usd),
    volume24hUsd: num(volume.h24),
    priceChange24hPct: numOrNull(change.h24),
    txns24h: txns.h24
      ? { buys: txns.h24.buys ?? 0, sells: txns.h24.sells ?? 0 }
      : null,
    createdAt: typeof a.pool_created_at === "string" ? a.pool_created_at : null,
  };
}

function parsePoolList(json: unknown): Pool[] {
  const root = json as { data?: RawPool[]; included?: RawToken[] };
  const byId = new Map<string, RawToken>();
  for (const inc of root.included ?? []) byId.set(inc.id, inc);
  return (root.data ?? []).map((p) => parsePool(p, byId));
}

/** Human-friendly DEX names for known Solana DEX ids. */
export function dexDisplayName(dexId: string): string {
  const known: Record<string, string> = {
    raydium: "Raydium",
    "raydium-clmm": "Raydium CLMM",
    orca: "Orca",
    meteora: "Meteora",
    "meteora-dlmm": "Meteora DLMM",
    "meteora-damm-v2": "Meteora DAMM v2",
    "meteora-dbc": "Meteora DBC",
    "pump-fun": "Pump.fun",
    pumpfun: "Pump.fun",
    pumpswap: "PumpSwap",
    lifinity: "Lifinity",
    fluxbeam: "FluxBeam",
    manifest: "Manifest",
    byreal: "Byreal",
  };
  return known[dexId] ?? dexId;
}

// ---------------------------------------------------------------------------
// Endpoints used by the cohort sampler
// ---------------------------------------------------------------------------

/**
 * One page of ALL indexed Solana pools, sorted by 24h volume desc.
 * The list runs to thousands of pages (100k+ pools); the tail contains
 * zero-volume pools, which is what makes a stratified sample across
 * volume ranks possible.
 */
export async function getPoolsPage(page: number): Promise<Pool[]> {
  const json = await cgFetch(
    `/onchain/networks/${NETWORK}/pools?page=${page}&sort=h24_volume_usd_desc&include=${INCLUDE}`,
  );
  return parsePoolList(json);
}

/** One page of the newest pools (creation-time desc). */
export async function getNewPoolsPage(page: number): Promise<Pool[]> {
  const json = await cgFetch(
    `/onchain/networks/${NETWORK}/new_pools?page=${page}&include=${INCLUDE}`,
  );
  return parsePoolList(json);
}

export interface SampleResult {
  pools: Pool[];
  pagesFetched: number;
  poolsBeforeDedupe: number;
  frames: string[];
}

/**
 * Draw a stratified sample of the indexed Solana pool population.
 *
 * Frame 1 — volume-ranked pools list, constant stride: pages
 * 1, 1+S, 1+2S, … until two consecutive empty pages or the page cap.
 * A constant stride over a ranked list gives every indexed pool an
 * approximately equal inclusion probability (uniform sample), unlike
 * taking only the first pages (which would be all high-volume
 * survivors).
 *
 * Frame 2 — newest pools head (pages 1..3): guarantees the 0–1 day
 * cohort is populated even for pools too new to rank by volume.
 *
 * Pools are deduped by address across frames.
 */
export async function samplePools(
  opts: { stride?: number; maxPages?: number; newPages?: number } = {},
): Promise<SampleResult> {
  const stride = opts.stride ?? 50;
  const maxPages = opts.maxPages ?? 130;
  const newPages = opts.newPages ?? 3;

  const byAddress = new Map<string, Pool>();
  let pagesFetched = 0;
  let poolsBeforeDedupe = 0;
  const frames: string[] = [];

  const add = (pools: Pool[]) => {
    poolsBeforeDedupe += pools.length;
    for (const p of pools) {
      if (p.address && !byAddress.has(p.address)) byAddress.set(p.address, p);
    }
  };

  // Frame 2 first (small): newest pools.
  const newResults = await Promise.all(
    Array.from({ length: newPages }, (_, i) => getNewPoolsPage(i + 1)),
  );
  pagesFetched += newPages;
  for (const r of newResults) add(r);
  frames.push(`new_pools pages 1–${newPages} (freshest pools)`);

  // Frame 1: strided pages over the volume-ranked list, in batches.
  const pageNumbers: number[] = [];
  for (let p = 1; pageNumbers.length < maxPages; p += stride) {
    pageNumbers.push(p);
    if (p > 20_000) break; // safety bound; empty-page streak stops earlier
  }
  frames.push(
    `pools (h24 volume desc) every ${stride}th page from page 1 (uniform stratified sample)`,
  );

  const BATCH = 6;
  let emptyStreak = 0;
  for (let i = 0; i < pageNumbers.length; i += BATCH) {
    const batch = pageNumbers.slice(i, i + BATCH);
    const results = await Promise.all(
      batch.map(async (p) => {
        try {
          return await getPoolsPage(p);
        } catch {
          return [] as Pool[];
        }
      }),
    );
    pagesFetched += batch.length;
    for (const r of results) {
      if (r.length === 0) emptyStreak++;
      else {
        emptyStreak = 0;
        add(r);
      }
    }
    if (emptyStreak >= 2) break;
    await sleep(120);
  }

  return {
    pools: [...byAddress.values()],
    pagesFetched,
    poolsBeforeDedupe,
    frames,
  };
}
