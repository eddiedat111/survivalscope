# SurvivalScope — build report (2026-12-05)

CoinGecko Long Tail entry #3, Analytics/Data/Media track.
Deadline: 15/12/2026 23:59 UTC on Superteam Earn.

## What was built

A Solana long-tail token survival study: stratified sample of the
CoinGecko-indexed pool population → age cohorts (0–1d … 90d+) → survival
rates (≥$1,000 liquidity + 24h trading, adjustable) overall and per DEX
family, zombie share, median-liquidity decay, exponential half-life
(when fittable), deterministic findings, CSV/PNG/insight-card exports,
and on-chain pool-owner verification via Solana RPC.

## Key design decisions (from live API probing)

1. **`new_pools` can't reach old cohorts.** Page 100 reaches only ~1.3h
   back (~36k pools/day indexed); 7 days would need ~13k requests.
   The `pools` endpoint (h24-volume sorted) runs 6,600+ pages deep and
   its tail contains zero-volume pools → **constant-stride stratified
   sample** (every 50th page, ~130 pages) + `new_pools` head (3 pages).
   Megafilter returns 404 on the CoinGecko API.
2. **PumpSwap reserves are unreported** (`reserve_in_usd = 0` at $30M+
   volume) → activity rule (reserve 0 + ≥$1K 24h volume = alive),
   counted and disclosed separately.
3. **Backfilled creation dates** cluster at exactly-midnight timestamps
   (e.g. 2026-05-01T00:00:0x) → flagged; age treated as lower bound.
4. **Cross-sectional frame bias is disclosed, not hidden**: survival
   plateaus ~61% for 14d+ cohorts because de-indexed pools leave the
   frame. The half-life fit correctly returns "not fittable" on live
   data instead of inventing a decay constant.

## Verification

- Unit tests: **26/26 pass** (`npm test`) — bucketing, survival rules
  (incl. activity rule + zombies), median, half-life fit on known
  exponentials, report assembly, CSV shape.
- Typecheck clean; `next build` passes (routes: `/`, `/api/cohorts`,
  `/api/verify`).
- **Live run** (Analyst key via inline env var only): 2,658 pools,
  133 pages, ~34 s cold / instant cached. Span 2022-04-28 →
  2026-12-05. Headline: 1–7d survival **20.9%** (n=785), 41% of that
  cohort zombies; 30–60d **61.4%** (n=88, upper bound); Meteora lowest
  at every age (6.3% at 1–7d); $10K threshold → 1–7d survival 0.8%.
- On-chain verify: oldest survivor pool `GRM4jGMt…` → owner
  Raydium AMM v4 program (live RPC read).
- Sample mode (no key): boots, 640 labeled fixtures, half-life fit
  12.7d, findings generate.

## Not done yet (submission steps)

- Screenshots (2–4) in `public/screenshots/` + README section.
- Demo video ≤3 min per DEMO.md (YouTube/Loom/X).
- Push to GitHub public (needs Giang's approval) + Superteam Earn
  submission to the Analytics/Data/Media listing before 15/12 23:59 UTC.

## Blockers

None. Note: cold-load sampling takes ~35 s (133 requests); responses
are disk-cached 1h and memoized 30 min, so judge re-runs are fast.
