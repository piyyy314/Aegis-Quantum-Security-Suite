/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import * as d3 from "d3";
import {
  Activity,
  CheckCircle2,
  RefreshCw,
  Sliders,
  Binary,
  ShieldCheck,
  AlertOctagon,
  Download,
  Copy,
  Check,
  Gauge,
  LineChart,
  Play,
  Pause,
} from "lucide-react";
import { NistTestResult } from "../types";

interface HistorySample {
  tick: number;
  shannon: number;
  minEntropy: number;
  pValue: number;
}

// Abramowitz & Stegun 7.1.26 complementary error function erfc(x)
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * z);
  const poly =
    t *
    (0.254829592 +
      t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const ans = poly * Math.exp(-z * z);
  return x >= 0 ? ans : 2 - ans;
}

// Regularized upper incomplete gamma approximation for chi-square p-values (even df=2k)
function chiSquarePValue(chiSq: number, df: number): number {
  if (chiSq <= 0) return 1;
  if (df <= 0) return 0;
  // Wilson-Hilferty normal approximation to chi-square
  const z =
    (Math.pow(chiSq / df, 1 / 3) - (1 - 2 / (9 * df))) / Math.sqrt(2 / (9 * df));
  return Math.max(0.0001, Math.min(0.9999, 0.5 * erfc(z / Math.SQRT2)));
}

function computeEntropyMetrics(bits: string) {
  const n = bits.length;
  if (n === 0) return { shannon: 0, minEntropy: 0 };
  let ones = 0;
  for (let i = 0; i < n; i++) if (bits[i] === "1") ones++;
  const p1 = ones / n;
  const p0 = 1 - p1;
  const h =
    (p1 > 0 ? -p1 * Math.log2(p1) : 0) + (p0 > 0 ? -p0 * Math.log2(p0) : 0);
  const pMax = Math.max(p1, p0);
  const hInf = pMax > 0 ? -Math.log2(pMax) : 0;
  return {
    shannon: parseFloat(h.toFixed(4)),
    minEntropy: parseFloat(hInf.toFixed(4)),
  };
}

function runNistSuite(bits: string): NistTestResult[] {
  const n = bits.length;
  if (n < 32) return [];

  let onesCount = 0;
  for (let i = 0; i < n; i++) if (bits[i] === "1") onesCount++;
  const zerosCount = n - onesCount;

  // 1. Frequency (Monobit) Test (SP 800-22 §2.1)
  const sObs = Math.abs(onesCount - zerosCount) / Math.sqrt(n);
  const pMonobit = parseFloat(Math.max(0.0001, erfc(sObs / Math.SQRT2)).toFixed(4));

  // 2. Block Frequency Test (M = 32 bits, SP 800-22 §2.2)
  const blockSize = 32;
  const numBlocks = Math.floor(n / blockSize);
  let blockChiSq = 0;
  for (let b = 0; b < numBlocks; b++) {
    let blockOnes = 0;
    const offset = b * blockSize;
    for (let j = 0; j < blockSize; j++) {
      if (bits[offset + j] === "1") blockOnes++;
    }
    const piBlock = blockOnes / blockSize;
    blockChiSq += Math.pow(piBlock - 0.5, 2);
  }
  blockChiSq *= 4 * blockSize;
  const pBlock = parseFloat(chiSquarePValue(blockChiSq, numBlocks).toFixed(4));

  // 3. Runs Test (SP 800-22 §2.3)
  const pi = onesCount / n;
  let vObs = 1;
  for (let i = 0; i < n - 1; i++) {
    if (bits[i] !== bits[i + 1]) vObs++;
  }
  const tau = 2 / Math.sqrt(n);
  let pRuns = 0.0001;
  if (Math.abs(pi - 0.5) < tau) {
    const denom = 2 * Math.sqrt(2 * n) * pi * (1 - pi);
    const num = Math.abs(vObs - 2 * n * pi * (1 - pi));
    pRuns = parseFloat(Math.max(0.0001, erfc(num / Math.max(1e-9, denom))).toFixed(4));
  }

  // 4. Longest Run of Ones in 8-bit Subblocks (SP 800-22 §2.4)
  const subLen = 8;
  const subBlocks = Math.floor(n / subLen);
  const vCounts = [0, 0, 0, 0]; // <=1, 2, 3, >=4
  const expectedProbs = [0.2148, 0.3672, 0.2305, 0.1875];
  for (let b = 0; b < subBlocks; b++) {
    let maxRun = 0;
    let curRun = 0;
    for (let j = 0; j < subLen; j++) {
      if (bits[b * subLen + j] === "1") {
        curRun++;
        if (curRun > maxRun) maxRun = curRun;
      } else {
        curRun = 0;
      }
    }
    if (maxRun <= 1) vCounts[0]++;
    else if (maxRun === 2) vCounts[1]++;
    else if (maxRun === 3) vCounts[2]++;
    else vCounts[3]++;
  }
  let longestChi = 0;
  for (let k = 0; k < 4; k++) {
    const exp = subBlocks * expectedProbs[k];
    longestChi += Math.pow(vCounts[k] - exp, 2) / exp;
  }
  const pLongest = parseFloat(chiSquarePValue(longestChi, 3).toFixed(4));

  // 5. Spectral DFT Test (SP 800-22 §2.6) - real DFT over first 256 bits
  const dftLen = Math.min(256, n);
  const T = Math.sqrt(Math.log(1 / 0.05) * dftLen);
  const N0 = (0.95 * dftLen) / 2;
  let N1 = 0;
  for (let k = 1; k < dftLen / 2; k++) {
    let re = 0;
    let im = 0;
    for (let t = 0; t < dftLen; t++) {
      const x = bits[t] === "1" ? 1 : -1;
      const angle = (2 * Math.PI * k * t) / dftLen;
      re += x * Math.cos(angle);
      im -= x * Math.sin(angle);
    }
    const mag = Math.sqrt(re * re + im * im);
    if (mag < T) N1++;
  }
  const dSpec = (N1 - N0) / Math.sqrt((dftLen * 0.95 * 0.05) / 4);
  const pDft = parseFloat(Math.max(0.0001, erfc(Math.abs(dSpec) / Math.SQRT2)).toFixed(4));

  // 6. Approximate Entropy Test (m=2, SP 800-22 §2.12)
  const phi = (m: number) => {
    const counts = new Map<string, number>();
    const circular = bits + bits.slice(0, m - 1);
    for (let i = 0; i < n; i++) {
      const pat = circular.slice(i, i + m);
      counts.set(pat, (counts.get(pat) || 0) + 1);
    }
    let sum = 0;
    for (const c of counts.values()) {
      const p = c / n;
      sum += p * Math.log(p);
    }
    return sum;
  };
  const apEn = phi(2) - phi(3);
  const apChi = 2 * n * (Math.LN2 - apEn);
  const pApEn = parseFloat(chiSquarePValue(Math.max(0, apChi), 4).toFixed(4));

  // 7. Cumulative Sums (Cusum Forward) Test (SP 800-22 §2.13)
  let walk = 0;
  let maxExcursion = 0;
  for (let i = 0; i < n; i++) {
    walk += bits[i] === "1" ? 1 : -1;
    if (Math.abs(walk) > maxExcursion) maxExcursion = Math.abs(walk);
  }
  const zCusum = maxExcursion / Math.sqrt(n);
  const pCusum = parseFloat(Math.max(0.0001, Math.min(0.9999, erfc(zCusum / 1.5))).toFixed(4));

  return [
    {
      id: "nist-1",
      name: "Frequency (Monobit) Test",
      description: "Proportion of ones vs zeros across entire bitstream.",
      statistic: parseFloat(sObs.toFixed(3)),
      pValue: pMonobit,
      passed: pMonobit >= 0.01,
      referenceStandard: "NIST SP 800-22 §2.1",
    },
    {
      id: "nist-2",
      name: "Block Frequency (M=32)",
      description: "Proportion uniformity across fixed 32-bit blocks.",
      statistic: parseFloat(blockChiSq.toFixed(3)),
      pValue: pBlock,
      passed: pBlock >= 0.01,
      referenceStandard: "NIST SP 800-22 §2.2",
    },
    {
      id: "nist-3",
      name: "Runs Oscillation Test",
      description: "Checks bit-transition run counts against expected oscillation.",
      statistic: vObs,
      pValue: pRuns,
      passed: pRuns >= 0.01,
      referenceStandard: "NIST SP 800-22 §2.3",
    },
    {
      id: "nist-4",
      name: "Longest Run of Ones",
      description: "Chi-square fit of max consecutive ones per 8-bit subblock.",
      statistic: parseFloat(longestChi.toFixed(3)),
      pValue: pLongest,
      passed: pLongest >= 0.01,
      referenceStandard: "NIST SP 800-22 §2.4",
    },
    {
      id: "nist-5",
      name: "Spectral (DFT) Test",
      description: "Detects periodic frequency spikes in the first 256 bits.",
      statistic: parseFloat(dSpec.toFixed(3)),
      pValue: pDft,
      passed: pDft >= 0.01,
      referenceStandard: "NIST SP 800-22 §2.6",
    },
    {
      id: "nist-6",
      name: "Approximate Entropy (m=2)",
      description: "Compares overlapping 2-bit and 3-bit pattern regularity.",
      statistic: parseFloat(apChi.toFixed(3)),
      pValue: pApEn,
      passed: pApEn >= 0.01,
      referenceStandard: "NIST SP 800-22 §2.12",
    },
    {
      id: "nist-7",
      name: "Cumulative Sums (Forward)",
      description: "Max random-walk excursion from zero across stream.",
      statistic: maxExcursion,
      pValue: pCusum,
      passed: pCusum >= 0.01,
      referenceStandard: "NIST SP 800-22 §2.13",
    },
  ];
}

export type EntropySource = "WEB_CRYPTO" | "SERVER_CSPRNG" | "BIASED_OPTICAL";
export type EntropyExtractor = "RAW_UNCONDITIONED" | "VON_NEUMANN" | "SHA256_CONDITIONER";
export interface EntropySample {
  bits: string;
  sourceUsed: EntropySource | "FAULT_INJECTION";
  warning?: string;
}

/**
 * Samples software CSPRNG bits or an explicitly synthetic biased source.
 * This helper never claims to read a physical quantum entropy source.
 */
export async function sampleEntropyBitstream(
  source: EntropySource,
  extractor: EntropyExtractor,
  tampered: boolean,
  fetchImpl: typeof fetch = fetch,
  cryptoImpl: Crypto = crypto
 ): Promise<EntropySample> {
  if (tampered) {
    return {
      bits: Array.from({ length: 512 }, (_, i) => (i % 8 < 7 ? "1" : "0")).join(""),
      sourceUsed: "FAULT_INJECTION",
      warning: "Synthetic stuck-bit fault pattern injected; no entropy source was sampled.",
    };
  }

  let bits: string | null = null;
  let sourceUsed: EntropySource = source;
  let warning: string | undefined;
  if (source === "SERVER_CSPRNG") {
    try {
      const response = await fetchImpl("/api/qrng/entropy?bytes=64");
      if (response.ok) {
        const data = (await response.json()) as { bits?: unknown };
        if (typeof data.bits === "string" && /^[01]+$/.test(data.bits) && data.bits.length >= 512) {
          bits = data.bits.slice(0, 512);
        } else {
          warning = "Server returned malformed entropy bits; browser Web Crypto fallback was used."; 
        }
      } else {
        warning = `Server CSPRNG endpoint returned HTTP ${response.status}; browser Web Crypto fallback was used.`;
      }
    } catch {
      warning = "Server CSPRNG endpoint was unavailable; browser Web Crypto fallback was used.";
    }
  }

  if (bits === null) {
    sourceUsed = "WEB_CRYPTO";
    const rawBytes = new Uint8Array(64);
    cryptoImpl.getRandomValues(rawBytes);
    bits = Array.from(rawBytes).map((byte) => byte.toString(2).padStart(8, "0")).join("");
  }

  if (source === "BIASED_OPTICAL") {
    // This label identifies the synthetic mode, not a physical optical source.
    sourceUsed = "BIASED_OPTICAL";
    warning = "Synthetic biased optical-source simulation applied to CSPRNG bytes; this is not physical optical entropy.";
    const rawBytes = new Uint8Array(64);
    for (let i = 0; i < rawBytes.length; i += 1) {
      rawBytes[i] = Number.parseInt(bits.slice(i * 8, (i + 1) * 8), 2);
    }
    bits = Array.from(rawBytes)
      .flatMap((byte) =>
        Array.from({ length: 8 }, (_, bitIdx) => {
          const bit = (byte >> bitIdx) & 1;
          return bit === 1 || byte % 5 === 0 ? "1" : "0";
        })
      )
      .join("");
  }

  if (extractor === "RAW_UNCONDITIONED") return { bits, sourceUsed, warning };

  if (extractor === "VON_NEUMANN") {
    let debiased = "";
    for (let i = 0; i + 1 < bits.length; i += 2) {
      const pair = bits.slice(i, i + 2);
      if (pair === "01") debiased += "0";
      else if (pair === "10") debiased += "1";
    }
    return { bits: debiased.length >= 64 ? debiased : bits, sourceUsed, warning };
  }

  const half = Math.floor(bits.length / 2);
  const first = new Uint8Array(
    await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(bits.slice(0, half)))
  );
  const second = new Uint8Array(
    await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(bits.slice(half)))
  );
  return { bits: [...first, ...second].map((byte) => byte.toString(2).padStart(8, "0")).join(""), sourceUsed, warning };
}

export default function QrngEntropyLab() {
  const [sourceType, setSourceType] = useState<EntropySource>("WEB_CRYPTO");
  const [extractor, setExtractor] = useState<EntropyExtractor>("SHA256_CONDITIONER");
  const [hardwareTampered, setHardwareTampered] = useState<boolean>(false);
  const [isSampling, setIsSampling] = useState<boolean>(false);
  const [sampleSource, setSampleSource] = useState<EntropySource | "FAULT_INJECTION">("WEB_CRYPTO");
  const [sampleWarning, setSampleWarning] = useState<string | null>(null);
  const [autoStream, setAutoStream] = useState<boolean>(false);
  const [copiedHex, setCopiedHex] = useState<boolean>(false);

  const chartSvgRef = useRef<SVGSVGElement | null>(null);

  const sampleBitstream = useCallback(
    (source: EntropySource, ext: EntropyExtractor, tampered: boolean) =>
      sampleEntropyBitstream(source, ext, tampered),
    []
  );

  const [bitStream, setBitStream] = useState<string>(() => {
    const arr = new Uint8Array(64);
    crypto.getRandomValues(arr);
    return Array.from(arr)
      .map((b) => b.toString(2).padStart(8, "0"))
      .join("");
  });

  const [history, setHistory] = useState<HistorySample[]>(() => {
    const arr = new Uint8Array(64);
    crypto.getRandomValues(arr);
    const initialBits = Array.from(arr)
      .map((b) => b.toString(2).padStart(8, "0"))
      .join("");
    const m = computeEntropyMetrics(initialBits);
    const suite = runNistSuite(initialBits);
    return [
      {
        tick: 1,
        shannon: m.shannon,
        minEntropy: m.minEntropy,
        pValue: suite[0]?.pValue ?? 0.5,
      },
    ];
  });

  const entropyMetrics = useMemo(() => computeEntropyMetrics(bitStream), [bitStream]);
  const testResults = useMemo(() => runNistSuite(bitStream), [bitStream]);

  const triggerSample = useCallback(
    async (src = sourceType, ext = extractor, tamp = hardwareTampered) => {
      setIsSampling(true);
      const sample = await sampleBitstream(src, ext, tamp);
      const nextBits = sample.bits;
      setBitStream(nextBits);
      setSampleSource(sample.sourceUsed);
      setSampleWarning(sample.warning ?? null);
      const metrics = computeEntropyMetrics(nextBits);
      const suite = runNistSuite(nextBits);

      setHistory((prev) => {
        const nextTick = prev.length > 0 ? prev[prev.length - 1].tick + 1 : 1;
        return [
          ...prev,
          {
            tick: nextTick,
            shannon: metrics.shannon,
            minEntropy: metrics.minEntropy,
            pValue: suite[0]?.pValue ?? 0,
          },
        ].slice(-20);
      });
      setIsSampling(false);
    },
    [sampleBitstream, sourceType, extractor, hardwareTampered]
  );

  useEffect(() => {
    if (!autoStream) return;
    const timer = setInterval(() => {
      triggerSample();
    }, 2000);
    return () => clearInterval(timer);
  }, [autoStream, triggerSample]);

  const hexOutput = useMemo(() => {
    let hex = "";
    for (let i = 0; i + 4 <= bitStream.length; i += 4) {
      hex += parseInt(bitStream.substring(i, i + 4), 2).toString(16).toUpperCase();
    }
    return hex;
  }, [bitStream]);

  const allPassed = testResults.length > 0 && testResults.every((t) => t.passed);

  // D3 Real-Time Multi-Line Chart
  useEffect(() => {
    if (!chartSvgRef.current || history.length === 0) return;

    const svg = d3.select(chartSvgRef.current);
    svg.selectAll("*").remove();

    const width = 720;
    const height = 220;
    const margin = { top: 22, right: 30, bottom: 30, left: 45 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const g = svg
      .attr("viewBox", `0 0 ${width} ${height}`)
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const minTick = history[0].tick;
    const maxTick = Math.max(minTick + 1, history[history.length - 1].tick);

    const xScale = d3.scaleLinear().domain([minTick, maxTick]).range([0, innerWidth]);
    const yScale = d3.scaleLinear().domain([0, 1.05]).range([innerHeight, 0]);

    g.append("g")
      .call(d3.axisLeft(yScale).ticks(5).tickSize(-innerWidth).tickFormat(() => ""))
      .selectAll("line")
      .attr("stroke", "#1e293b")
      .attr("stroke-dasharray", "3,3");

    g.append("line")
      .attr("x1", 0)
      .attr("x2", innerWidth)
      .attr("y1", yScale(0.01))
      .attr("y2", yScale(0.01))
      .attr("stroke", "#ef4444")
      .attr("stroke-width", 1.5)
      .attr("stroke-dasharray", "4,4");

    g.append("text")
      .attr("x", innerWidth - 4)
      .attr("y", yScale(0.01) - 5)
      .attr("text-anchor", "end")
      .attr("fill", "#ef4444")
      .style("font-size", "9px")
      .style("font-family", "JetBrains Mono, monospace")
      .text("NIST Cutoff (α = 0.01)");

    const shannonLine = d3
      .line<HistorySample>()
      .x((d) => xScale(d.tick))
      .y((d) => yScale(d.shannon))
      .curve(d3.curveMonotoneX);

    const minEntropyLine = d3
      .line<HistorySample>()
      .x((d) => xScale(d.tick))
      .y((d) => yScale(d.minEntropy))
      .curve(d3.curveMonotoneX);

    const pValueLine = d3
      .line<HistorySample>()
      .x((d) => xScale(d.tick))
      .y((d) => yScale(d.pValue))
      .curve(d3.curveMonotoneX);

    g.append("path").datum(history).attr("fill", "none").attr("stroke", "#10b981").attr("stroke-width", 2.2).attr("d", shannonLine);
    g.append("path").datum(history).attr("fill", "none").attr("stroke", "#06b6d4").attr("stroke-width", 1.8).attr("stroke-dasharray", "4,2").attr("d", minEntropyLine);
    g.append("path").datum(history).attr("fill", "none").attr("stroke", "#f59e0b").attr("stroke-width", 1.6).attr("d", pValueLine);

    g.selectAll<SVGCircleElement, HistorySample>(".dot-shannon")
      .data<HistorySample>(history)
      .enter()
      .append("circle")
      .attr("cx", (d) => xScale(d.tick))
      .attr("cy", (d) => yScale(d.shannon))
      .attr("r", 3)
      .attr("fill", "#10b981");

    g.selectAll<SVGCircleElement, HistorySample>(".dot-pvalue")
      .data<HistorySample>(history)
      .enter()
      .append("circle")
      .attr("cx", (d) => xScale(d.tick))
      .attr("cy", (d) => yScale(d.pValue))
      .attr("r", 2.5)
      .attr("fill", "#f59e0b");

    g.append("g")
      .attr("transform", `translate(0,${innerHeight})`)
      .call(d3.axisBottom(xScale).ticks(Math.min(history.length, 8)).tickFormat((d) => `#${d}`))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "9px")
      .style("font-family", "JetBrains Mono, monospace");

    g.append("g")
      .call(d3.axisLeft(yScale).ticks(5))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "9px")
      .style("font-family", "JetBrains Mono, monospace");

    g.selectAll(".domain").attr("stroke", "#334155");
    g.selectAll(".tick line").attr("stroke", "#334155");
  }, [history]);

  return (
    <div className="space-y-6" id="qrng-entropy-module">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-xl bg-slate-900/50 border border-slate-800">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-emerald-950/70 border border-emerald-500/30 text-emerald-400 shrink-0">
            <Gauge className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white tracking-tight font-display">
              CSPRNG Entropy Lab & 7 Selected NIST SP 800-22 Tests
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 max-w-2xl">
              Pulls live cryptographic bytes from Web Crypto or Node.js CSPRNG, computes real Shannon & Min-Entropy, and runs 7 selected NIST SP 800-22 statistical hypothesis tests; it is not the complete SP 800-22 battery or a SP 800-90B validation.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setAutoStream((s) => !s)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-mono border cursor-pointer whitespace-nowrap ${
              autoStream
                ? "bg-amber-950/50 border-amber-500/40 text-amber-300"
                : "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
            }`}
          >
            {autoStream ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 text-emerald-400" />}
            <span>{autoStream ? "Pause Stream" : "Auto Stream"}</span>
          </button>

          <button
            onClick={() => triggerSample()}
            disabled={isSampling}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-semibold text-xs font-mono whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSampling ? "animate-spin" : ""}`} />
            <span>Sample Entropy</span>
          </button>
        </div>
      </div>

      {/* Live D3 Chart */}
      <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <LineChart className="h-4 w-4 text-emerald-400" />
            <h3 className="text-xs font-semibold text-white font-mono">
              Live Entropy & Monobit p-Value Time Series
            </h3>
          </div>

          <div className="flex items-center gap-4 text-[11px] font-mono">
            <span className="flex items-center gap-1.5 text-emerald-400">
              <span className="w-3 h-0.5 bg-emerald-400" /> Shannon H
            </span>
            <span className="flex items-center gap-1.5 text-cyan-400">
              <span className="w-3 h-0.5 bg-cyan-400" /> Min-Entropy H∞
            </span>
            <span className="flex items-center gap-1.5 text-amber-400">
              <span className="w-3 h-0.5 bg-amber-400" /> Monobit p-value
            </span>
          </div>
        </div>

        <div className="w-full bg-slate-950 p-3 rounded-lg border border-slate-800 flex justify-center items-center overflow-x-auto">
          <svg ref={chartSvgRef} className="w-full h-auto max-w-[720px] select-none" />
        </div>
      </div>

      {/* Controls, Live Telemetry & Hex Output */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono">
              <Sliders className="h-4 w-4 text-emerald-400" />
              <span>Entropy Source & Conditioning</span>
            </div>
          </div>

          <div className="space-y-3 text-xs font-mono">
            <div>
              <label className="text-slate-400 block mb-1">Randomness Source</label>
              <select
                value={sourceType}
                onChange={(e) => {
                  const v = e.target.value as typeof sourceType;
                  setSourceType(v);
                  triggerSample(v, extractor, hardwareTampered);
                }}
                className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-2 text-emerald-300 font-semibold outline-none"
              >
                <option value="WEB_CRYPTO">Browser Web Crypto CSPRNG</option>
                <option value="SERVER_CSPRNG">Node.js Server CSPRNG (/api/qrng/entropy)</option>
                <option value="BIASED_OPTICAL">Simulated Biased Optical Diode (68% Asymmetry)</option>
              </select>
            </div>

            <div className="rounded border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px] text-slate-400">
              <div>Requested source: <span className="text-slate-200">{sourceType}</span></div>
              <div>Actual sample source: <span className={sampleSource === sourceType ? "text-emerald-300" : "text-amber-300"}>{sampleSource}</span></div>
              {sampleWarning && <p role="status" className="mt-1 text-amber-300">{sampleWarning}</p>}
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Post-Processing Extractor</label>
              <select
                value={extractor}
                onChange={(e) => {
                  const v = e.target.value as typeof extractor;
                  setExtractor(v);
                  triggerSample(sourceType, v, hardwareTampered);
                }}
                className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-2 text-white outline-none"
              >
                <option value="SHA256_CONDITIONER">SHA-256 Conditioner (not SP 800-90B validated)</option>
                <option value="VON_NEUMANN">Von Neumann Pairwise De-biasing</option>
                <option value="RAW_UNCONDITIONED">Raw Unconditioned CSPRNG Bits</option>
              </select>
            </div>

            <div
              className={`p-3 rounded-lg border transition-colors ${
                hardwareTampered ? "bg-rose-950/30 border-rose-500/50" : "bg-slate-950/70 border-slate-800"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-200">Inject Stuck-Bit Fault</div>
                  <div className="text-[11px] text-slate-400">Simulates cavity/diode saturation</div>
                </div>
                <button
                  onClick={() => {
                    const next = !hardwareTampered;
                    setHardwareTampered(next);
                    triggerSample(sourceType, extractor, next);
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    hardwareTampered ? "bg-rose-600 text-white" : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {hardwareTampered ? "Fault Active" : "Nominal"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Live Calculated Entropy Metrics */}
        <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono">
              <Activity className="h-4 w-4 text-emerald-400" />
              <span>Measured Entropy Telemetry</span>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">{bitStream.length} bits</span>
          </div>

          <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
            <div className="p-3 rounded bg-slate-950 border border-slate-800">
              <span className="text-[11px] text-slate-400 block">Shannon H</span>
              <span className={`text-lg font-bold ${entropyMetrics.shannon < 0.95 ? "text-rose-400" : "text-emerald-400"}`}>
                {entropyMetrics.shannon.toFixed(4)}
              </span>
              <span className="text-[10px] text-slate-500 block">bits/bit (ideal 1.0)</span>
            </div>
            <div className="p-3 rounded bg-slate-950 border border-slate-800">
              <span className="text-[11px] text-slate-400 block">Min-Entropy H∞</span>
              <span className={`text-lg font-bold ${entropyMetrics.minEntropy < 0.85 ? "text-rose-400" : "text-cyan-400"}`}>
                {entropyMetrics.minEntropy.toFixed(4)}
              </span>
              <span className="text-[10px] text-slate-500 block">worst-case predictability</span>
            </div>
          </div>

          <div
            className={`p-3 rounded-lg border text-xs ${
              allPassed
                ? "bg-emerald-950/20 border-emerald-500/30 text-emerald-200"
                : "bg-rose-950/30 border-rose-500/40 text-rose-200"
            }`}
          >
            <div className="flex items-start gap-2">
              {allPassed ? (
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertOctagon className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold font-mono">
                  {allPassed ? "ALL 7 NIST TESTS PASSED" : "BIAS / NON-RANDOMNESS DETECTED"}
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  {allPassed
                    ? "All SP 800-22 hypothesis tests exceed α = 0.01 significance threshold."
                    : "One or more statistical tests failed (p < 0.01). Enable SHA-256 or Von Neumann extractor."}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Extracted Hex */}
        <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono">
              <Binary className="h-4 w-4 text-emerald-400" />
              <span>Extracted Byte Buffer</span>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">{hexOutput.length / 2} Bytes</span>
          </div>

          <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 font-mono text-xs text-emerald-300 break-all select-all max-h-[160px] overflow-y-auto tabular-nums">
            0x{hexOutput}
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => {
                navigator.clipboard.writeText(`0x${hexOutput}`);
                setCopiedHex(true);
                setTimeout(() => setCopiedHex(false), 2000);
              }}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono border border-slate-700 cursor-pointer"
            >
              {copiedHex ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-cyan-400" />}
              <span>{copiedHex ? "Copied" : "Copy Hex"}</span>
            </button>
            <button
              onClick={() => {
                const blob = new Blob([bitStream], { type: "text/plain" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `aegis-qrng-${Date.now()}.txt`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-semibold text-xs font-mono cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Bits</span>
            </button>
          </div>
        </div>
      </div>

      {/* NIST SP 800-22 Test Suite Table */}
      <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <h3 className="text-xs font-semibold text-white font-mono">
              7 Selected NIST SP 800-22 Tests (Computed on {bitStream.length}-bit Sample)
            </h3>
          </div>
          <span className="text-xs font-mono text-slate-400">Pass threshold: p ≥ 0.0100</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                <th className="py-2.5 px-3">Test Name</th>
                <th className="py-2.5 px-3">Description</th>
                <th className="py-2.5 px-3 text-right">Statistic</th>
                <th className="py-2.5 px-3 text-right">p-value</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {testResults.map((test) => (
                <tr key={test.id} className="hover:bg-slate-900/50 transition-colors">
                  <td className="py-2.5 px-3 font-semibold text-slate-100 font-sans">{test.name}</td>
                  <td className="py-2.5 px-3 text-slate-400 font-sans max-w-xs">{test.description}</td>
                  <td className="py-2.5 px-3 text-right text-slate-300">{test.statistic}</td>
                  <td className="py-2.5 px-3 text-right font-bold">
                    <span className={test.passed ? "text-emerald-400" : "text-rose-400"}>
                      {test.pValue.toFixed(4)}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${
                        test.passed
                          ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                          : "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                      }`}
                    >
                      {test.passed ? "PASS" : "FAIL"}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-500 text-[11px]">{test.referenceStandard}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
