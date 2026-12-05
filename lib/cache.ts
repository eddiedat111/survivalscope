/**
 * Tiny server-side disk cache for CoinGecko API responses.
 *
 * SurvivalScope's cohort sampler needs ~90 paginated requests per cold
 * load. Caching raw JSON responses on disk (gitignored `.cache/`) keeps
 * repeat loads fast and respects API rate limits. Cache entries are
 * keyed by request path and expire after TTL_MS.
 *
 * The cache never stores the API key — only response bodies.
 */

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const CACHE_DIR = join(process.cwd(), ".cache");
const TTL_MS = 60 * 60 * 1000; // 1 hour

interface CacheEntry {
  storedAt: number;
  body: unknown;
}

function cacheFile(key: string): string {
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 32);
  return join(CACHE_DIR, `${hash}.json`);
}

export async function cacheGet(key: string): Promise<unknown | null> {
  try {
    const raw = await readFile(cacheFile(key), "utf8");
    const entry = JSON.parse(raw) as CacheEntry;
    if (Date.now() - entry.storedAt > TTL_MS) return null;
    return entry.body;
  } catch {
    return null;
  }
}

export async function cacheSet(key: string, body: unknown): Promise<void> {
  try {
    await mkdir(CACHE_DIR, { recursive: true });
    const entry: CacheEntry = { storedAt: Date.now(), body };
    await writeFile(cacheFile(key), JSON.stringify(entry), "utf8");
  } catch {
    /* cache is best-effort; ignore write failures */
  }
}
