"use client";

/** Lightweight inline-SVG charts (no chart library). */

const W = 640;
const H = 220;
const PAD = { top: 14, right: 14, bottom: 26, left: 56 };

function scale(values: number[], min: number, max: number) {
  const span = max - min || 1;
  return (v: number) => min + ((v - min) / span) * (max - min);
}

export function LineChart({
  points,
  formatY,
  formatX,
  color = "#38bdf8",
  height = H,
}: {
  points: { x: number; y: number }[];
  formatY: (v: number) => string;
  formatX: (v: number) => string;
  color?: string;
  height?: number;
}) {
  if (points.length < 2) return <p className="muted small">Not enough data.</p>;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const yPad = (yMax - yMin) * 0.08 || yMax * 0.05 || 1;
  const sx = (x: number) =>
    PAD.left + ((x - xMin) / (xMax - xMin || 1)) * (W - PAD.left - PAD.right);
  const sy = (y: number) =>
    height -
    PAD.bottom -
    ((y - (yMin - yPad)) / (yMax - yMin + 2 * yPad || 1)) *
      (height - PAD.top - PAD.bottom);
  const path = points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(" ");
  const ticks = [yMin, (yMin + yMax) / 2, yMax];
  return (
    <div className="chart-box">
      <svg viewBox={`0 0 ${W} ${height}`} role="img">
        {ticks.map((t, i) => (
          <g key={i}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={sy(t)}
              y2={sy(t)}
              stroke="#2c2652"
              strokeDasharray="3 4"
            />
            <text x={PAD.left - 6} y={sy(t) + 4} fill="#a49cc9" fontSize="11" textAnchor="end">
              {formatY(t)}
            </text>
          </g>
        ))}
        <polyline points={path} fill="none" stroke={color} strokeWidth="2" />
        <text x={PAD.left} y={height - 6} fill="#a49cc9" fontSize="11">
          {formatX(xMin)}
        </text>
        <text x={W - PAD.right} y={height - 6} fill="#a49cc9" fontSize="11" textAnchor="end">
          {formatX(xMax)}
        </text>
      </svg>
    </div>
  );
}

export function BarChart({
  bars,
  formatY,
  formatX,
  color = "#f59e0b",
  dimmed,
  height = H,
}: {
  bars: { x: number; y: number }[];
  formatY: (v: number) => string;
  formatX: (v: number) => string;
  color?: string;
  /** indexes rendered dimmed (e.g. out-of-range days) */
  dimmed?: Set<number>;
  height?: number;
}) {
  if (bars.length === 0) return <p className="muted small">No data.</p>;
  const yMax = Math.max(...bars.map((b) => b.y), 0) || 1;
  const innerW = W - PAD.left - PAD.right;
  const bw = innerW / bars.length;
  const sy = (y: number) =>
    height - PAD.bottom - (y / yMax) * (height - PAD.top - PAD.bottom);
  const ticks = [0, yMax / 2, yMax];
  return (
    <div className="chart-box">
      <svg viewBox={`0 0 ${W} ${height}`} role="img">
        {ticks.map((t, i) => (
          <g key={i}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={sy(t)}
              y2={sy(t)}
              stroke="#2c2652"
              strokeDasharray="3 4"
            />
            <text x={PAD.left - 6} y={sy(t) + 4} fill="#a49cc9" fontSize="11" textAnchor="end">
              {formatY(t)}
            </text>
          </g>
        ))}
        {bars.map((b, i) => (
          <rect
            key={i}
            x={PAD.left + i * bw + 0.5}
            y={sy(b.y)}
            width={Math.max(1, bw - 1)}
            height={height - PAD.bottom - sy(b.y)}
            fill={color}
            opacity={dimmed?.has(i) ? 0.25 : 0.9}
          />
        ))}
        <text x={PAD.left} y={height - 6} fill="#a49cc9" fontSize="11">
          {formatX(bars[0].x)}
        </text>
        <text x={W - PAD.right} y={height - 6} fill="#a49cc9" fontSize="11" textAnchor="end">
          {formatX(bars[bars.length - 1].x)}
        </text>
      </svg>
    </div>
  );
}

/**
 * Net-vs-HODL curve across price ratios. X axis is log-spaced by ratio so
 * -50% and +100% sit symmetric around 0%.
 */
export function NetCurveChart({
  points,
  formatY,
  height = H,
}: {
  points: { ratio: number; net: number }[];
  formatY: (v: number) => string;
  height?: number;
}) {
  if (points.length < 2) return <p className="muted small">Not enough data.</p>;
  const logMin = Math.log(Math.min(...points.map((p) => p.ratio)));
  const logMax = Math.log(Math.max(...points.map((p) => p.ratio)));
  const nets = points.map((p) => p.net);
  const yMin = Math.min(...nets, 0);
  const yMax = Math.max(...nets, 0);
  const yPad = (yMax - yMin) * 0.1 || 1;
  const sx = (r: number) =>
    PAD.left + ((Math.log(r) - logMin) / (logMax - logMin || 1)) * (W - PAD.left - PAD.right);
  const sy = (y: number) =>
    height -
    PAD.bottom -
    ((y - (yMin - yPad)) / (yMax - yMin + 2 * yPad || 1)) *
      (height - PAD.top - PAD.bottom);
  const path = points.map((p) => `${sx(p.ratio)},${sy(p.net)}`).join(" ");
  const xTicks = [0.5, 0.75, 1, 1.5, 2].filter(
    (r) => r >= Math.exp(logMin) && r <= Math.exp(logMax),
  );
  return (
    <div className="chart-box">
      <svg viewBox={`0 0 ${W} ${height}`} role="img">
        <line
          x1={PAD.left}
          x2={W - PAD.right}
          y1={sy(0)}
          y2={sy(0)}
          stroke="#a49cc9"
          strokeWidth="1"
        />
        <text x={PAD.left - 6} y={sy(0) + 4} fill="#a49cc9" fontSize="11" textAnchor="end">
          {formatY(0)}
        </text>
        <text x={PAD.left - 6} y={sy(yMax) + 4} fill="#a49cc9" fontSize="11" textAnchor="end">
          {formatY(yMax)}
        </text>
        <text x={PAD.left - 6} y={sy(yMin) + 4} fill="#a49cc9" fontSize="11" textAnchor="end">
          {formatY(yMin)}
        </text>
        <polyline points={path} fill="none" stroke="#f59e0b" strokeWidth="2" />
        <line
          x1={sx(1)}
          x2={sx(1)}
          y1={PAD.top}
          y2={height - PAD.bottom}
          stroke="#2c2652"
          strokeDasharray="3 4"
        />
        {xTicks.map((r) => (
          <text
            key={r}
            x={sx(r)}
            y={height - 6}
            fill="#a49cc9"
            fontSize="11"
            textAnchor="middle"
          >
            {r === 1 ? "0%" : `${r > 1 ? "+" : ""}${Math.round((r - 1) * 100)}%`}
          </text>
        ))}
      </svg>
    </div>
  );
}

export interface SurvivalSeries {
  label: string;
  color: string;
  /** points: age in days → survival rate 0..1 (nulls already removed) */
  points: { days: number; rate: number }[];
  /** overall series drawn thicker */
  emphasis?: boolean;
}

/**
 * Survival curves: % of each age cohort still alive, vs cohort age.
 * X axis is log-scaled in days so the 0–1d and 90d+ cohorts both fit.
 */
export function SurvivalCurveChart({
  series,
  height = 260,
}: {
  series: SurvivalSeries[];
  height?: number;
}) {
  const drawable = series.filter((s) => s.points.length >= 2);
  if (drawable.length === 0)
    return <p className="muted small">Not enough cohorts to draw a curve.</p>;
  const W2 = 640;
  const PAD2 = { top: 16, right: 16, bottom: 30, left: 48 };
  const xMin = Math.log(0.4);
  const xMax = Math.log(140);
  const sx = (days: number) =>
    PAD2.left +
    ((Math.log(Math.max(days, 0.4)) - xMin) / (xMax - xMin)) *
      (W2 - PAD2.left - PAD2.right);
  const sy = (rate: number) =>
    height -
    PAD2.bottom -
    rate * (height - PAD2.top - PAD2.bottom);
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const xTicks = [0.5, 1, 3, 7, 14, 30, 60, 90, 120];
  return (
    <div className="chart-box">
      <svg viewBox={`0 0 ${W2} ${height}`} role="img">
        {yTicks.map((t) => (
          <g key={t}>
            <line
              x1={PAD2.left}
              x2={W2 - PAD2.right}
              y1={sy(t)}
              y2={sy(t)}
              stroke="#2c2652"
              strokeDasharray="3 4"
            />
            <text
              x={PAD2.left - 6}
              y={sy(t) + 4}
              fill="#a49cc9"
              fontSize="11"
              textAnchor="end"
            >
              {Math.round(t * 100)}%
            </text>
          </g>
        ))}
        {drawable.map((s) => (
          <g key={s.label}>
            <polyline
              points={s.points.map((p) => `${sx(p.days)},${sy(p.rate)}`).join(" ")}
              fill="none"
              stroke={s.color}
              strokeWidth={s.emphasis ? 3 : 1.8}
              opacity={s.emphasis ? 1 : 0.85}
            />
            {s.points.map((p, i) => (
              <circle
                key={i}
                cx={sx(p.days)}
                cy={sy(p.rate)}
                r={s.emphasis ? 3.5 : 2.5}
                fill={s.color}
              />
            ))}
          </g>
        ))}
        {xTicks.map((d) => (
          <text
            key={d}
            x={sx(d)}
            y={height - 8}
            fill="#a49cc9"
            fontSize="11"
            textAnchor="middle"
          >
            {d}d
          </text>
        ))}
      </svg>
    </div>
  );
}
