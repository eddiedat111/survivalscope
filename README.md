# SurvivalScope — Solana token survival study

**What share of Solana long-tail tokens are still alive after 7, 30 and 60
days — by DEX and launchpad?**

SurvivalScope samples the CoinGecko-indexed Solana pool population,
buckets pools by age, and measures how many still hold real liquidity
with active trading. Every rate is shown with its sample size, and the
methodology — including its limits — is printed on the page next to the
numbers.

Built for the **CoinGecko Long Tail hackathon** (Analytics, Data & Media
track). Data by Coingecko API.

## Headline findings (live run, 2026-12-05, n = 2,658 pools)

- **The first week is the cliff:** only **20.9%** of pools aged 1–7 days
  are still alive (≥$1,000 liquidity + trading in 24h; n=785).
- **41% of 1–7-day-old pools are zombies** — they still hold ≥$1,000 of
  liquidity but had zero trades in 24h (319 pools).
- Survival then **plateaus around 61%** for cohorts aged 14 days and
  older — largely a frame effect: CoinGecko de-indexes fully dead
  pools, so older-cohort rates are upper bounds (see Methodology).
- **Meteora launchpad pools die fastest at every age** (13.5% alive at
  0–1 days, 6.3% at 1–7 days) vs the Pump.fun ecosystem (59.3% → 20.9%).
- Raise the bar to ≥$10,000 liquidity and 1–7-day survival collapses
  to **0.8%**.

## Quick start

```bash
cp .env.example .env   # set COINGECKO_API_KEY (Analyst plan recommended)
npm install
npm run dev            # http://localhost:3000
```

Without a key the app runs in clearly-labeled **SAMPLE mode** (seeded
fixtures) so the UI and math can be explored offline.

Other commands:

```bash
npm test          # unit tests (cohort math, survival rules, half-life fit)
npm run build     # production build
npm run typecheck # tsc --noEmit
```

## How it works

### Sampling (the hard part)

CoinGecko's `new_pools` endpoint is creation-ordered, but Solana
creates ~36k indexed pools/day — paging back 7 days would take ~13,000
requests. Instead SurvivalScope draws a **stratified sample**:

1. **Volume-ranked pools list, constant stride** — pages 1, 51, 101, …
   of `/onchain/networks/solana/pools?sort=h24_volume_usd_desc` until
   the list ends (~130 pages). A constant stride over a ranked list
   gives every indexed pool a roughly equal inclusion probability —
   unlike taking only the first pages, which would be all high-volume
   survivors. The tail of this list contains zero-volume pools, so dead
   pools are in frame.
2. **Newest-pools head** — `new_pools` pages 1–3, guaranteeing the
   0–1 day cohort is populated.

Pools are deduped by address (~2,660 per run). Raw API responses are
disk-cached for 1 hour (`.cache/`, gitignored); a cold load takes
~35 s, repeat loads are instant.

### Survival definition

```
alive  ⟺  reserve_in_usd ≥ threshold (default $1,000) AND 24h volume > 0
```

Data-quality adjustment: CoinGecko does not report reserves for some
DEXes — PumpSwap reports `reserve_in_usd = 0` even for pools with $30M+
daily volume. Pools with reserve exactly 0 but ≥ $1,000 of 24h volume
count as **alive-by-activity** and are counted separately in the UI
(102 reserve-unreported pools in the reference run, 17 alive by this
rule). The threshold is adjustable in the UI ($100 / $1K / $10K /
custom) and every stat recomputes.

**Zombie** = reserve ≥ threshold but zero 24h volume (stranded
liquidity).

### Cohorts & statistics

- Age buckets: 0–1d, 1–7d, 7–14d, 14–30d, 30–60d, 60–90d, 90d+
  (from `pool_created_at`). Pools whose creation timestamp is exactly
  midnight UTC are flagged as index-backfilled (age = lower bound).
- Per bucket × DEX family (Raydium, Orca, Meteora, Pump.fun ecosystem,
  Other): n, alive, survival rate, zombies, median reported liquidity.
- **Half-life**: least-squares fit of ln(survival) vs cohort midpoint
  age (buckets with n ≥ 20). Reported only when survival actually
  decays — on live cross-sectional data it usually doesn't (see
  Limits), and the app says so instead of inventing a number.
- Findings sentences are generated deterministically from the stats,
  each quoting its n.

### Exports (shareable outputs)

- **CSV** — full cohort × DEX table with threshold + fetch timestamp.
- **Chart PNG** — the survival-curve chart at 2× resolution.
- **Insight card PNG** (1200×630) — headline finding, key stats,
  methodology footnote, "Data by Coingecko API" — sized for X posts.

## How CoinGecko API is used

CoinGecko Onchain API (Solana network) is the sole market-data source:

- `GET /onchain/networks/solana/pools?sort=h24_volume_usd_desc` —
  stratified sampling frame (paginated, ~130 pages/run).
- `GET /onchain/networks/solana/new_pools` — freshest-pool frame.
- Per pool: `pool_created_at`, `reserve_in_usd`, `volume_usd.h24`,
  `fdv_usd`, `price_change_percentage`, `transactions`, DEX + token
  relationships.

Auth via `COINGECKO_API_KEY` env var only (pro base
`https://pro-api.coingecko.com/api/v3`); the key is never committed.

## How Solana is used

- All studied pools are Solana onchain liquidity pools (Raydium, Orca,
  Meteora, Pump.fun/PumpSwap, …).
- **On-chain verification**: the "Verify" button on any survivor row
  reads the pool account directly from Solana RPC (`@solana/web3.js`,
  read-only) and shows which DEX program owns it, with a Solscan link —
  tying each CoinGecko record back to chain state.

## Methodology & limits (read before quoting numbers)

- **Cross-sectional, not longitudinal.** Each cohort is measured once,
  today. Pools CoinGecko has de-indexed entirely are outside the frame,
  so older-cohort survival rates are **upper bounds**. The ~61%
  plateau for 14d+ cohorts partly reflects this frame effect.
  Relative comparisons across DEXes at the same age are more robust
  than absolute rates.
- **Pool ≠ token.** A token can have several pools; survival is
  measured per pool (the unit CoinGecko indexes and the unit that
  holds liquidity).
- **Reserve reporting gaps** are handled by the activity rule above and
  disclosed with counts.
- **Backfilled creation dates** (exactly-midnight timestamps) make
  those pools' ages lower bounds; they land in the 90d+ cohort.

## Screenshots

Live-mode captures (2026-12-05, n = 2,658 pools):

- `public/screenshots/dashboard.png` — headline stats + findings
- `public/screenshots/survival-curves.png` — survival curves + cohort table
- `public/screenshots/by-dex.png` — per-DEX survival table + oldest survivors
- `public/screenshots/threshold-10k.png` — same study at the $10,000 bar
- `public/screenshots/methodology.png` — methodology & limits panel

## Demo

`demo.mp4` (repo root) — 1:15 walkthrough with narration: the question,
the first-week cliff, survival by launchpad, the $10K bar, and the
methodology honesty notes. Script in `DEMO.md`.

## Project structure

```
app/
  page.tsx              dashboard (cohorts, curves, tables, exports)
  api/cohorts/route.ts  sampling + report endpoint (?threshold=USD)
  api/verify/route.ts   on-chain pool-owner check via Solana RPC
lib/
  coingecko.ts          Onchain API client + stratified sampler
  cohorts.ts            insight engine (pure TS, unit-tested)
  cache.ts              1h disk cache for API responses
  solana.ts             read-only Solana RPC helpers
  sample.ts             labeled fixtures for no-key mode
components/
  charts.tsx            SVG survival curves
  exports.ts            CSV / PNG / insight-card downloads
test/
  cohorts.test.ts       node:test suite (26 tests)
```

## License

MIT. Research tool — not financial advice.
