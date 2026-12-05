"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Download,
  FileSpreadsheet,
  HeartPulse,
  ImageDown,
  ShieldCheck,
  Skull,
} from "lucide-react";
import type { CohortReport, DataSource, DexFamily } from "@/lib/types";
import { fmtUsd, shortAddr } from "@/lib/format";
import { solscanAccountUrl } from "@/lib/solana";
import {
  Attribution,
  ErrorBanner,
  SampleBanner,
  Stat,
  fetchApi,
} from "@/components/ui";
import { SurvivalCurveChart, type SurvivalSeries } from "@/components/charts";
import {
  downloadCsv,
  downloadInsightCard,
  downloadSvgPng,
} from "@/components/exports";

const DEX_COLORS: Record<DexFamily, string> = {
  "Pump.fun ecosystem": "#f87171",
  Raydium: "#38bdf8",
  Meteora: "#a78bfa",
  Orca: "#34d399",
  Other: "#a49cc9",
};

const THRESHOLD_PRESETS = [100, 1000, 10_000];

function pct(rate: number | null): string {
  return rate === null ? "—" : `${(rate * 100).toFixed(1)}%`;
}

interface VerifyResult {
  exists: boolean;
  owner: string | null;
  ownerName: string | null;
  solscanUrl: string;
}

export default function HomePage() {
  const [report, setReport] = useState<CohortReport | null>(null);
  const [source, setSource] = useState<DataSource>("live");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [threshold, setThreshold] = useState(1000);
  const [customThreshold, setCustomThreshold] = useState("");
  const [verifyState, setVerifyState] = useState<
    Record<string, VerifyResult | "loading" | "error">
  >({});
  const chartRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async (t: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchApi<CohortReport | null>(
        `/api/cohorts?threshold=${t}`,
      );
      setReport(res.data);
      setSource(res.source);
      if (res.error) setError(res.error);
    } catch {
      setError("Failed to load cohort data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(threshold);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyThreshold = (t: number) => {
    setThreshold(t);
    void load(t);
  };

  const onCustomThreshold = (e: React.FormEvent) => {
    e.preventDefault();
    const v = Number(customThreshold);
    if (Number.isFinite(v) && v > 0) applyThreshold(v);
  };

  const onVerify = async (address: string) => {
    setVerifyState((s) => ({ ...s, [address]: "loading" }));
    try {
      const res = await fetchApi<VerifyResult>(
        `/api/verify?address=${address}`,
      );
      setVerifyState((s) => ({
        ...s,
        [address]: res.data ?? "error",
      }));
    } catch {
      setVerifyState((s) => ({ ...s, [address]: "error" }));
    }
  };

  const onChartPng = () => {
    const svg = chartRef.current?.querySelector("svg");
    if (svg) downloadSvgPng(svg as SVGSVGElement, "survivalscope-curve.png");
  };

  const series: SurvivalSeries[] = report
    ? [
        {
          label: "All pools",
          color: "#f59e0b",
          emphasis: true,
          points: report.buckets
            .filter((b) => b.survivalRate !== null)
            .map((b) => ({ days: b.midDays, rate: b.survivalRate! })),
        },
        ...report.byDex.map((d) => ({
          label: d.family,
          color: DEX_COLORS[d.family],
          points: d.buckets
            .filter((b) => b.survivalRate !== null && b.n >= 5)
            .map((b) => ({ days: b.midDays, rate: b.survivalRate! })),
        })),
      ]
    : [];

  const b3060 = report?.buckets.find((b) => b.bucketId === "30-60d");
  const b714 = report?.buckets.find((b) => b.bucketId === "7-14d");
  const totalZombies = report?.buckets.reduce((s, b) => s + b.zombies, 0) ?? 0;

  return (
    <div>
      <h1>What share of Solana long-tail tokens are still alive?</h1>
      <p className="subtitle">
        SurvivalScope samples the CoinGecko-indexed Solana pool population,
        buckets pools by age, and measures how many still hold real
        liquidity with active trading — by DEX and launchpad. Every rate
        shows its sample size; the method and its limits are on the page.
      </p>

      <SampleBanner source={source} />
      {error && <ErrorBanner message={error} />}

      <div className="toolbar">
        <div className="field">
          <label>“Alive” liquidity threshold</label>
          <div className="seg" role="group" aria-label="Liquidity threshold">
            {THRESHOLD_PRESETS.map((t) => (
              <button
                key={t}
                className={threshold === t ? "active" : ""}
                onClick={() => applyThreshold(t)}
              >
                ${t.toLocaleString()}
              </button>
            ))}
          </div>
        </div>
        <form className="field" onSubmit={onCustomThreshold}>
          <label>Custom threshold (USD)</label>
          <input
            value={customThreshold}
            onChange={(e) => setCustomThreshold(e.target.value)}
            placeholder="e.g. 5000"
            inputMode="numeric"
            style={{ width: 140 }}
          />
        </form>
        <div className="spacer" />
        <button
          className="btn btn-ghost"
          disabled={!report}
          onClick={() => report && downloadCsv(report)}
        >
          <FileSpreadsheet size={15} style={{ verticalAlign: -2 }} /> CSV
        </button>
        <button className="btn btn-ghost" disabled={!report} onClick={onChartPng}>
          <ImageDown size={15} style={{ verticalAlign: -2 }} /> Chart PNG
        </button>
        <button
          className="btn"
          disabled={!report}
          onClick={() => report && downloadInsightCard(report)}
        >
          <Download size={15} style={{ verticalAlign: -2 }} /> Insight card
        </button>
      </div>

      {loading ? (
        <p className="muted">
          Sampling pools from CoinGecko (cold load walks ~130 paginated
          requests, then caches for an hour)…
        </p>
      ) : !report ? (
        <p className="muted">No data available.</p>
      ) : (
        <>
          <div className="grid grid-3" style={{ marginBottom: 16 }}>
            <Stat
              label="Alive at 30–60 days"
              value={pct(b3060?.survivalRate ?? null)}
              assumes={
                b3060
                  ? `n=${b3060.n} pools · ≥$${threshold.toLocaleString()} liquidity + 24h trading`
                  : undefined
              }
              tone="warn"
            />
            <Stat
              label="Alive at 7–14 days"
              value={pct(b714?.survivalRate ?? null)}
              assumes={b714 ? `n=${b714.n} pools` : undefined}
            />
            <Stat
              label="Survival half-life"
              value={
                report.overallHalfLifeDays
                  ? `≈ ${report.overallHalfLifeDays.toFixed(1)} days`
                  : "—"
              }
              assumes="exponential fit over cohort survival rates"
            />
            <Stat
              label="Pools sampled"
              value={report.sampleSize.toLocaleString()}
              assumes={`${report.sampling.pagesFetched} API pages · fetched ${report.fetchedAt.slice(0, 16).replace("T", " ")} UTC`}
            />
            <Stat
              label="Zombie pools"
              value={`${totalZombies} (${pct(report.sampleSize ? totalZombies / report.sampleSize : null)})`}
              assumes={`≥$${threshold.toLocaleString()} liquidity, zero trades in 24h`}
              tone="neg"
            />
            <Stat
              label="Reserve unreported"
              value={report.dataQuality.reserveUnreported.toLocaleString()}
              assumes={`${report.dataQuality.aliveByActivityRule} counted alive via ≥$1K 24h volume`}
            />
          </div>

          {report.findings.length > 0 && (
            <>
              <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Activity size={20} /> Headline findings
              </h2>
              <ul className="findings">
                {report.findings.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </>
          )}

          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <HeartPulse size={20} /> Survival curves by DEX / launchpad
          </h2>
          <div className="card" ref={chartRef}>
            <SurvivalCurveChart series={series} />
            <div className="legend">
              {series.map((s) => (
                <span key={s.label}>
                  <span
                    className="swatch"
                    style={{ background: s.color }}
                  />
                  {s.label}
                </span>
              ))}
            </div>
            <p className="small muted" style={{ marginTop: 8 }}>
              Each point is one age cohort measured today: the share of
              pools created that long ago that are still alive. X axis is
              log-scaled. Points with n &lt; 5 are hidden per DEX.
            </p>
          </div>

          <h2>Cohort table (all DEXes)</h2>
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Cohort (pool age)</th>
                    <th>n</th>
                    <th>Alive</th>
                    <th>Survival</th>
                    <th>Zombies</th>
                    <th>Median liquidity*</th>
                    <th>Reserve n/a</th>
                  </tr>
                </thead>
                <tbody>
                  {report.buckets.map((b) => (
                    <tr key={b.bucketId}>
                      <td>{b.label}</td>
                      <td>{b.n}</td>
                      <td>{b.alive}</td>
                      <td>
                        <strong>{pct(b.survivalRate)}</strong>
                      </td>
                      <td>{b.zombies}</td>
                      <td>
                        {b.medianReserveUsd !== null
                          ? fmtUsd(b.medianReserveUsd)
                          : "—"}
                      </td>
                      <td>{b.reserveUnreported}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="small muted">
            *Median among pools with a reported (non-zero) reserve.
          </p>

          <h2>By DEX / launchpad family</h2>
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>DEX family</th>
                    <th>n</th>
                    <th>Alive</th>
                    <th>Survival (all ages)</th>
                    <th>Half-life</th>
                    {report.buckets.map((b) => (
                      <th key={b.bucketId}>{b.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.byDex.map((d) => (
                    <tr key={d.family}>
                      <td>
                        <span
                          className="swatch"
                          style={{
                            background: DEX_COLORS[d.family],
                            display: "inline-block",
                            width: 14,
                            height: 3,
                            borderRadius: 2,
                            marginRight: 6,
                            verticalAlign: "middle",
                          }}
                        />
                        {d.family}
                      </td>
                      <td>{d.n}</td>
                      <td>{d.alive}</td>
                      <td>{pct(d.survivalRate)}</td>
                      <td>
                        {d.halfLifeDays
                          ? `≈ ${d.halfLifeDays.toFixed(1)}d`
                          : "—"}
                      </td>
                      {d.buckets.map((b) => (
                        <td key={b.bucketId} title={`n=${b.n}`}>
                          {b.n >= 5 ? pct(b.survivalRate) : "·"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="small muted">
            Per-cohort cells show “·” when n &lt; 5. Hover a cell for its n.
          </p>

          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Skull size={20} /> Oldest survivors
          </h2>
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Pool</th>
                    <th>DEX</th>
                    <th>Created</th>
                    <th>Liquidity</th>
                    <th>Volume 24h</th>
                    <th>On-chain owner</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {report.oldestSurvivors.map((p) => {
                    const v = verifyState[p.address];
                    return (
                      <tr key={p.address}>
                        <td>
                          <strong>{p.name}</strong>
                          <div className="small muted mono">
                            {shortAddr(p.address, 6)}
                          </div>
                        </td>
                        <td>{p.dexName}</td>
                        <td>{p.createdAt?.slice(0, 10) ?? "—"}</td>
                        <td>{fmtUsd(p.reserveUsd)}</td>
                        <td>{fmtUsd(p.volume24hUsd)}</td>
                        <td>
                          {v === "loading"
                            ? "checking…"
                            : v === "error"
                              ? "RPC error"
                              : v
                                ? (v.ownerName ?? shortAddr(v.owner ?? "", 6))
                                : "—"}
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <button
                            className="btn btn-ghost"
                            style={{ padding: "5px 10px", fontSize: 12 }}
                            onClick={() => onVerify(p.address)}
                          >
                            <ShieldCheck size={13} style={{ verticalAlign: -2 }} />{" "}
                            Verify
                          </button>{" "}
                          <a
                            href={solscanAccountUrl(p.address)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Solscan
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <p className="small muted">
            “Verify” reads the pool account directly from Solana RPC and
            shows which DEX program owns it — tying the CoinGecko record
            back to chain state.
          </p>

          <h2 id="methodology">Methodology &amp; limits</h2>
          <div className="card">
            <ul className="assumptions">
              <li>
                <strong>Alive</strong> = reserve ≥ $
                {threshold.toLocaleString()} AND 24h volume &gt; 0.
                CoinGecko does not report reserves for some DEXes
                (PumpSwap reports 0 even at $30M+ daily volume), so pools
                with reserve exactly 0 but ≥ $1,000 of 24h volume count
                as alive-by-activity ({report.dataQuality.aliveByActivityRule}{" "}
                pools in this sample).
              </li>
              <li>
                <strong>Sample:</strong> {report.sampleSize.toLocaleString()}{" "}
                pools after dedupe ({report.sampling.poolsBeforeDedupe.toLocaleString()}{" "}
                before), drawn {report.fetchedAt.slice(0, 16).replace("T", " ")}{" "}
                UTC via: {report.sampling.frames.join("; ")}. A constant
                stride over the volume-ranked list gives every indexed
                pool a roughly equal chance of inclusion.
              </li>
              <li>
                <strong>Cross-sectional, not longitudinal:</strong> each
                cohort is measured once, today. Pools CoinGecko has
                de-indexed entirely are outside the frame, so
                older-cohort survival rates are <em>upper bounds</em>.
                Relative comparisons across DEXes are more robust than
                absolute rates.
              </li>
              <li>
                <strong>Creation dates:</strong>{" "}
                {report.sampling.backfilledDates} pools carry an
                index-backfilled date (exactly midnight UTC); their age
                is a lower bound. {report.sampling.droppedNoDate} pools
                were dropped for missing dates. Sample spans{" "}
                {report.sampling.oldestCreatedAt?.slice(0, 10)} →{" "}
                {report.sampling.newestCreatedAt?.slice(0, 10)}.
              </li>
              <li>
                <strong>Half-life</strong> = ln 2 / λ from a least-squares
                fit of ln(survival) vs cohort midpoint age (cohorts with
                n ≥ 20 only). The 90+ day cohort uses a 120-day midpoint.
              </li>
              {report.dataQuality.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          </div>

          <Attribution />
        </>
      )}
    </div>
  );
}
