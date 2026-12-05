"use client";

/**
 * Client-side shareable exports (track lens: "would people share it?").
 * - CSV of the full cohort × DEX table
 * - PNG of the survival-curve chart (SVG serialized to canvas)
 * - PNG "insight card" (1200×630, X-friendly) drawn on canvas with the
 *   headline finding, key stats, and a methodology footnote
 */

import { reportToCsv } from "@/lib/cohorts";
import type { CohortReport } from "@/lib/types";

function triggerDownload(href: string, filename: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function downloadCsv(report: CohortReport) {
  const blob = new Blob([reportToCsv(report)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, `survivalscope-cohorts-${report.fetchedAt.slice(0, 10)}.csv`);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadSvgPng(svg: SVGSVGElement, filename: string) {
  const xml = new XMLSerializer().serializeToString(svg);
  const svgBlob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);
  const img = new Image();
  img.onload = () => {
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = img.width * scale || 1280;
    canvas.height = img.height * scale || 520;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#181430";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    triggerDownload(canvas.toDataURL("image/png"), filename);
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): number {
  const words = text.split(" ");
  let line = "";
  let cy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cy);
  return cy + lineHeight;
}

function pct(rate: number | null): string {
  return rate === null ? "—" : `${(rate * 100).toFixed(1)}%`;
}

/** Draw and download a 1200×630 insight card PNG. */
export function downloadInsightCard(report: CohortReport) {
  const W = 1200;
  const H = 630;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Background
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, "#1f1a3d");
  grad.addColorStop(1, "#0c0a14");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#f59e0b";
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, W - 20, H - 20);

  // Brand
  ctx.fillStyle = "#f59e0b";
  ctx.font = "bold 34px system-ui, sans-serif";
  ctx.fillText("SurvivalScope", 56, 76);
  ctx.fillStyle = "#a49cc9";
  ctx.font = "22px system-ui, sans-serif";
  ctx.fillText("Solana long-tail token survival study", 56, 108);

  // Headline finding
  ctx.fillStyle = "#ece9f7";
  ctx.font = "bold 40px system-ui, sans-serif";
  const headline =
    report.findings[0] ??
    "What share of Solana long-tail tokens are still alive after 30 days?";
  wrapText(ctx, headline, 56, 190, W - 112, 52);

  // Stat blocks
  const b3060 = report.buckets.find((b) => b.bucketId === "30-60d");
  const b714 = report.buckets.find((b) => b.bucketId === "7-14d");
  const b17 = report.buckets.find((b) => b.bucketId === "1-7d");
  const stats: [string, string][] = [
    ["Alive at 1–7 days", b17 ? `${pct(b17.survivalRate)} (n=${b17.n})` : "—"],
    ["Alive at 30–60 days", b3060 ? `${pct(b3060.survivalRate)} (n=${b3060.n})` : "—"],
    report.overallHalfLifeDays
      ? [
          "Survival half-life",
          `≈ ${report.overallHalfLifeDays.toFixed(1)} days`,
        ]
      : [
          "Alive at 7–14 days",
          b714 ? `${pct(b714.survivalRate)} (n=${b714.n})` : "—",
        ],
    ["Pools sampled", `${report.sampleSize.toLocaleString()}`],
  ];
  const colW = (W - 112) / stats.length;
  stats.forEach(([label, value], i) => {
    const x = 56 + i * colW;
    ctx.fillStyle = "#a49cc9";
    ctx.font = "20px system-ui, sans-serif";
    ctx.fillText(label.toUpperCase(), x, 400);
    ctx.fillStyle = "#ece9f7";
    ctx.font = "bold 34px system-ui, sans-serif";
    ctx.fillText(value, x, 444);
  });

  // Methodology footnote
  ctx.fillStyle = "#a49cc9";
  ctx.font = "19px system-ui, sans-serif";
  const foot =
    `Alive = ≥$${report.thresholdUsd.toLocaleString()} liquidity + active trading in 24h. ` +
    `Stratified sample of CoinGecko-indexed Solana pools, measured ${report.fetchedAt.slice(0, 10)}. ` +
    `Cross-sectional cohorts; de-indexed pools are outside the frame (older-cohort rates are upper bounds).`;
  wrapText(ctx, foot, 56, 512, W - 112, 26);

  ctx.fillStyle = "#ece9f7";
  ctx.font = "bold 20px system-ui, sans-serif";
  ctx.fillText("Data by Coingecko API", 56, H - 44);

  triggerDownload(canvas.toDataURL("image/png"), "survivalscope-insight-card.png");
}
