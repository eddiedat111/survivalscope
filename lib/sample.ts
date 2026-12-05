/**
 * SAMPLE DATA — clearly labeled fixtures used ONLY when no
 * COINGECKO_API_KEY is configured, so the app boots and the cohort
 * math can be explored offline. Every screen that renders this data
 * shows a "SAMPLE DATA" banner. Numbers here are illustrative
 * (generated with a seeded PRNG), not market data.
 *
 * The generator mimics the shape of the live population: most pools
 * are young, Pump.fun-ecosystem pools dominate launches, reserves
 * decay with age, and PumpSwap pools report reserve 0.
 */

import type { Pool, TokenInfo } from "./types";

const SOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEXES: { id: string; name: string; weight: number; halfLife: number }[] = [
  { id: "pump-fun", name: "Pump.fun", weight: 0.42, halfLife: 2 },
  { id: "pumpswap", name: "PumpSwap", weight: 0.18, halfLife: 5 },
  { id: "raydium", name: "Raydium", weight: 0.14, halfLife: 21 },
  { id: "raydium-clmm", name: "Raydium CLMM", weight: 0.08, halfLife: 30 },
  { id: "meteora-dlmm", name: "Meteora DLMM", weight: 0.08, halfLife: 18 },
  { id: "meteora-damm-v2", name: "Meteora DAMM v2", weight: 0.04, halfLife: 12 },
  { id: "orca", name: "Orca", weight: 0.06, halfLife: 45 },
];

const SYMBOLS = [
  "MOON", "CAT", "DOGE2", "PEPE", "WIF2", "BONK2", "FROG", "ROCKET",
  "GEM", "ALPHA", "NOVA", "ORBIT", "PULSE", "ECHO", "FLUX", "ONYX",
  "ZEPH", "KODA", "MIRA", "TALO", "VEX", "JUNO", "RHEA", "SOLX",
];

function token(symbol: string, i: number): TokenInfo {
  return {
    address: `SampleMint${String(i).padStart(4, "0")}1111111111111111111111`,
    symbol,
    name: `${symbol} (sample)`,
    decimals: 6,
    imageUrl: null,
    coingeckoCoinId: null,
  };
}

export function samplePools(count = 640): Pool[] {
  const rand = mulberry32(20261205);
  const now = Date.now();
  const pools: Pool[] = [];
  const totalWeight = DEXES.reduce((s, d) => s + d.weight, 0);

  for (let i = 0; i < count; i++) {
    // Age: exponential-ish spread, most pools young, tail to ~200 days.
    const ageDays = Math.min(200, -Math.log(1 - rand() * 0.999) * 14);
    // DEX by weight.
    let r = rand() * totalWeight;
    let dex = DEXES[0];
    for (const d of DEXES) {
      r -= d.weight;
      if (r <= 0) {
        dex = d;
        break;
      }
    }
    // Survival probability decays with age per DEX half-life.
    const pAlive = Math.pow(0.5, ageDays / dex.halfLife);
    const alive = rand() < pAlive;
    const initialReserve = 2_000 + rand() * 60_000;
    let reserveUsd: number;
    let volume24hUsd: number;
    if (alive) {
      reserveUsd = Math.max(1_200, initialReserve * (0.3 + rand() * 1.6));
      volume24hUsd = reserveUsd * (0.05 + rand() * 2.5);
    } else if (rand() < 0.12) {
      // Zombie: liquidity stranded, no trades.
      reserveUsd = 1_500 + rand() * 20_000;
      volume24hUsd = 0;
    } else {
      reserveUsd = rand() * 900;
      volume24hUsd = rand() < 0.7 ? 0 : rand() * 300;
    }
    // PumpSwap reports no reserve (mirrors the live API quirk).
    if (dex.id === "pumpswap") reserveUsd = 0;

    const symbol = SYMBOLS[i % SYMBOLS.length] + (i >= SYMBOLS.length ? `${Math.floor(i / SYMBOLS.length)}` : "");
    pools.push({
      address: `SamplePoo1${String(i).padStart(4, "0")}11111111111111111111111`,
      name: `${symbol} / SOL`,
      dexId: dex.id,
      dexName: dex.name,
      baseToken: token(symbol, i),
      quoteToken: {
        address: SOL_MINT,
        symbol: "SOL",
        name: "Solana",
        decimals: 9,
        imageUrl: null,
        coingeckoCoinId: "solana",
      },
      basePriceUsd: 0.0001 + rand() * 2,
      reserveUsd: Math.round(reserveUsd),
      fdvUsd: Math.round(10_000 + rand() * 5_000_000),
      volume24hUsd: Math.round(volume24hUsd),
      priceChange24hPct: Math.round((rand() - 0.5) * 1200) / 10,
      txns24h:
        volume24hUsd > 0
          ? { buys: Math.floor(rand() * 400), sells: Math.floor(rand() * 400) }
          : { buys: 0, sells: 0 },
      createdAt: new Date(now - ageDays * 86_400_000).toISOString(),
    });
  }
  return pools;
}

export const SAMPLE_META = {
  frames: ["sample fixtures (seeded PRNG, 640 pools)"],
  pagesFetched: 0,
  poolsBeforeDedupe: 640,
};
