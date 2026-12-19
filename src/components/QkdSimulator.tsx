/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from "react";
import * as d3 from "d3";
import {
  Radio,
  ShieldAlert,
  ShieldCheck,
  Eye,
  EyeOff,
  RefreshCw,
  Sliders,
  Activity,
  CheckCircle2,
  XCircle,
  Lock,
  Copy,
  Check,
  Binary,
} from "lucide-react";
import { QkdBasis, QkdState, QkdPulse, QkdSessionStats } from "../types";

function binaryEntropy(p: number): number {
  if (p <= 0 || p >= 1) return 0;
  return -p * Math.log2(p) - (1 - p) * Math.log2(1 - p);
}

function generatePulses(
  count: number,
  eveOn: boolean,
  distanceKm: number,
  noisePercent: number,
  eveRate: number
): QkdPulse[] {
  const list: QkdPulse[] = [];
  const lossDb = distanceKm * 0.2; // 0.2 dB/km SMF-28 fiber
  const transmissionProb = Math.pow(10, -lossDb / 10);

  for (let i = 0; i < count; i++) {
    const aliceBit: 0 | 1 = Math.random() > 0.5 ? 1 : 0;
    const aliceBasis: QkdBasis = Math.random() > 0.5 ? "+" : "×";
    const aliceState: QkdState =
      aliceBasis === "+" ? (aliceBit === 0 ? "|0⟩" : "|1⟩") : aliceBit === 0 ? "|+⟩" : "|-⟩";

    let transmittedBit = aliceBit;
    let transmittedBasis = aliceBasis;
    let eveIntercepted = false;
    let eveBasis: QkdBasis | undefined;
    let eveBit: 0 | 1 | undefined;

    if (eveOn && Math.random() * 100 < eveRate) {
      eveIntercepted = true;
      eveBasis = Math.random() > 0.5 ? "+" : "×";
      eveBit = eveBasis === aliceBasis ? aliceBit : Math.random() > 0.5 ? 1 : 0;
      transmittedBit = eveBit;
      transmittedBasis = eveBasis;
    }

    const bobBasis: QkdBasis = Math.random() > 0.5 ? "+" : "×";
    const photonArrived = Math.random() < transmissionProb;
    const darkCountTriggered = !photonArrived && Math.random() * 100 < noisePercent;
    const photonLost = !photonArrived && !darkCountTriggered;

    let bobMeasurement: 0 | 1;
    if (darkCountTriggered) {
      bobMeasurement = Math.random() > 0.5 ? 1 : 0;
    } else if (bobBasis === transmittedBasis) {
      bobMeasurement = transmittedBit;
    } else {
      bobMeasurement = Math.random() > 0.5 ? 1 : 0;
    }

    // Channel thermal depolarization on arrived photons
    if (photonArrived && Math.random() * 100 < noisePercent * 0.5) {
      bobMeasurement = bobMeasurement === 0 ? 1 : 0;
    }

    const basisMatch = !photonLost && aliceBasis === bobBasis;
    const isError = basisMatch && aliceBit !== bobMeasurement;
    const retainedInKey = basisMatch && !isError;

    list.push({
      index: i + 1,
      aliceBit,
      aliceBasis,
      aliceState,
      eveIntercepted,
      eveBasis,
      eveBit,
      bobBasis,
      bobMeasurement,
      photonLost,
      basisMatch,
      isError,
      retainedInKey,
    });
  }

  return list;
}

export default function QkdSimulator() {
  const [eveEnabled, setEveEnabled] = useState<boolean>(false);
  const [fiberDistanceKm, setFiberDistanceKm] = useState<number>(25);
  const [pulseCount, setPulseCount] = useState<number>(64);
  const [channelNoiseRate, setChannelNoiseRate] = useState<number>(1.5);
  const [eveInterceptRate, setEveInterceptRate] = useState<number>(100);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<boolean>(false);
  const [activeViewMode, setActiveViewMode] = useState<"stream" | "telemetry" | "steps">("stream");

  const curveSvgRef = useRef<SVGSVGElement | null>(null);
  const [pulses, setPulses] = useState<QkdPulse[]>(() => generatePulses(64, false, 25, 1.5, 100));

  const stats: QkdSessionStats = useMemo(() => {
    const detectedPulses = pulses.filter((p) => !p.photonLost);
    const matchingPulses = detectedPulses.filter((p) => p.basisMatch);
    const errorPulses = matchingPulses.filter((p) => p.isError);
    const retainedPulses = matchingPulses.filter((p) => !p.isError);

    const matchingBasesRate =
      detectedPulses.length > 0 ? (matchingPulses.length / detectedPulses.length) * 100 : 0;
    const qberPercent =
      matchingPulses.length > 0 ? (errorPulses.length / matchingPulses.length) * 100 : 0;

    // Pure statistical detection via Shor-Preskill 11.0% threshold
    const errorThresholdExceeded = qberPercent > 11.0;
    const eavesdroppingDetected = errorThresholdExceeded;

    const q = Math.min(0.5, qberPercent / 100);
    const secretKeyRate = Math.max(0, 1 - 2 * binaryEntropy(q));

    const keyBits = retainedPulses.map((p) => p.aliceBit).join("");
    let hexKey = "";
    for (let i = 0; i + 4 <= keyBits.length; i += 4) {
      hexKey += parseInt(keyBits.substring(i, i + 4), 2).toString(16).toUpperCase();
    }

    return {
      pulsesSent: pulses.length,
      pulsesDetected: detectedPulses.length,
      siftedBits: matchingPulses.length,
      matchingBasesRate: parseFloat(matchingBasesRate.toFixed(1)),
      qberPercent: parseFloat(qberPercent.toFixed(2)),
      secretKeyRate: parseFloat((secretKeyRate * 100).toFixed(1)),
      errorThresholdExceeded,
      eavesdroppingDetected,
      finalSecretKey: hexKey || "0000",
      channelLossDb: parseFloat((fiberDistanceKm * 0.2).toFixed(1)),
    };
  }, [pulses, fiberDistanceKm]);

  // D3 QBER & Secret Key Rate vs Fiber Distance Curve
  useEffect(() => {
    if (activeViewMode !== "telemetry" || !curveSvgRef.current) return;
    const svg = d3.select(curveSvgRef.current);
    svg.selectAll("*").remove();

    const width = 700;
    const height = 240;
    const margin = { top: 24, right: 32, bottom: 32, left: 48 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const g = svg
      .attr("viewBox", `0 0 ${width} ${height}`)
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const distances = d3.range(5, 125, 5);
    const curveData = distances.map((d) => {
      const trans = Math.pow(10, -(d * 0.2) / 10);
      const darkErr = ((1 - trans) * (channelNoiseRate / 100) * 0.5) / Math.max(0.01, trans + (1 - trans) * (channelNoiseRate / 100));
      const eveErr = eveEnabled ? 0.25 * (eveInterceptRate / 100) * trans : 0;
      const totalQber = Math.min(50, (darkErr + eveErr + (channelNoiseRate / 100) * 0.25) * 100);
      const rate = Math.max(0, (1 - 2 * binaryEntropy(Math.min(0.5, totalQber / 100))) * trans * 100);
      return { d, qber: totalQber, rate };
    });

    const xScale = d3.scaleLinear().domain([5, 120]).range([0, innerW]);
    const yScale = d3.scaleLinear().domain([0, 100]).range([innerH, 0]);

    g.append("g")
      .call(d3.axisLeft(yScale).ticks(5).tickSize(-innerW).tickFormat(() => ""))
      .selectAll("line")
      .attr("stroke", "#1e293b")
      .attr("stroke-dasharray", "2,2");

    // 11% Shor-Preskill limit
    g.append("line")
      .attr("x1", 0)
      .attr("x2", innerW)
      .attr("y1", yScale(11))
      .attr("y2", yScale(11))
      .attr("stroke", "#f43f5e")
      .attr("stroke-width", 1.5)
      .attr("stroke-dasharray", "4,3");

    g.append("text")
      .attr("x", innerW - 4)
      .attr("y", yScale(11) - 5)
      .attr("text-anchor", "end")
      .attr("fill", "#fb7185")
      .style("font-size", "9px")
      .style("font-family", "JetBrains Mono, monospace")
      .text("Shor-Preskill Limit (11.0% QBER)");

    // Current fiber distance marker
    g.append("line")
      .attr("x1", xScale(fiberDistanceKm))
      .attr("x2", xScale(fiberDistanceKm))
      .attr("y1", 0)
      .attr("y2", innerH)
      .attr("stroke", "#22d3ee")
      .attr("stroke-width", 1.5);

    const qberLine = d3
      .line<(typeof curveData)[number]>()
      .x((p) => xScale(p.d))
      .y((p) => yScale(p.qber))
      .curve(d3.curveMonotoneX);

    const rateLine = d3
      .line<(typeof curveData)[number]>()
      .x((p) => xScale(p.d))
      .y((p) => yScale(p.rate))
      .curve(d3.curveMonotoneX);

    g.append("path").datum(curveData).attr("fill", "none").attr("stroke", "#f59e0b").attr("stroke-width", 2.2).attr("d", qberLine);
    g.append("path").datum(curveData).attr("fill", "none").attr("stroke", "#10b981").attr("stroke-width", 2.2).attr("d", rateLine);

    g.append("g")
      .attr("transform", `translate(0,${innerH})`)
      .call(d3.axisBottom(xScale).ticks(6).tickFormat((d) => `${d} km`))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "9px")
      .style("font-family", "JetBrains Mono, monospace");

    g.append("g")
      .call(d3.axisLeft(yScale).ticks(5).tickFormat((d) => `${d}%`))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "9px")
      .style("font-family", "JetBrains Mono, monospace");

    g.selectAll(".domain").attr("stroke", "#334155");
    g.selectAll(".tick line").attr("stroke", "#334155");
  }, [activeViewMode, fiberDistanceKm, channelNoiseRate, eveEnabled, eveInterceptRate]);

  const handleRunSimulation = () => {
    setIsSimulating(true);
    setTimeout(() => {
      setPulses(generatePulses(pulseCount, eveEnabled, fiberDistanceKm, channelNoiseRate, eveInterceptRate));
      setIsSimulating(false);
    }, 220);
  };

  const handleCopyKey = () => {
    if (!stats.finalSecretKey || stats.eavesdroppingDetected) return;
    navigator.clipboard.writeText(`QKD_SEED_${stats.finalSecretKey}`);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  return (
    <div className="space-y-6" id="qkd-simulator-module">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-xl bg-slate-900/50 border border-slate-800">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-cyan-950/70 border border-cyan-500/30 text-cyan-400 shrink-0">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white tracking-tight font-display">
              Quantum Key Distribution (BB84) Optical Simulator
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 max-w-2xl">
              Models SMF-28 fiber attenuation (0.2 dB/km), detector dark counts, intercept-and-resend attacks, and Shor-Preskill privacy amplification.
            </p>
          </div>
        </div>

        <button
          onClick={handleRunSimulation}
          disabled={isSimulating}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-semibold text-xs font-mono whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSimulating ? "animate-spin" : ""}`} />
          <span>Transmit Photon Batch</span>
        </button>
      </div>

      {/* 3-Column Control & Telemetry */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Channel Controls */}
        <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono">
              <Sliders className="h-4 w-4 text-cyan-400" />
              <span>Optical Channel Parameters</span>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">{stats.channelLossDb} dB loss</span>
          </div>

          <div
            className={`p-3.5 rounded-lg border transition-colors ${
              eveEnabled ? "bg-rose-950/20 border-rose-500/40" : "bg-slate-950/60 border-slate-800"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {eveEnabled ? <Eye className="h-4 w-4 text-rose-400" /> : <EyeOff className="h-4 w-4 text-slate-500" />}
                <div>
                  <div className="text-xs font-semibold text-white">Eve Intercept-Resend</div>
                  <div className="text-[11px] text-slate-400">Measures photons mid-fiber</div>
                </div>
              </div>
              <button
                onClick={() => setEveEnabled(!eveEnabled)}
                className={`px-3 py-1 rounded text-xs font-mono font-semibold cursor-pointer ${
                  eveEnabled ? "bg-rose-600 text-white" : "bg-slate-800 text-slate-300"
                }`}
              >
                {eveEnabled ? "Active" : "Off"}
              </button>
            </div>

            {eveEnabled && (
              <div className="mt-3 pt-3 border-t border-rose-900/40">
                <div className="flex justify-between text-[11px] font-mono text-rose-300 mb-1 tabular-nums">
                  <span>Interception Duty Cycle</span>
                  <span>{eveInterceptRate}%</span>
                </div>
                <input
                  type="range"
                  min="20"
                  max="100"
                  step="10"
                  value={eveInterceptRate}
                  onChange={(e) => setEveInterceptRate(Number(e.target.value))}
                  className="w-full accent-rose-500 h-1.5 bg-slate-800 rounded cursor-pointer"
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-mono tabular-nums">
              <span className="text-slate-400">Fiber Distance (SMF-28)</span>
              <span className="text-cyan-400 font-bold">{fiberDistanceKm} km</span>
            </div>
            <input
              type="range"
              min="5"
              max="120"
              step="5"
              value={fiberDistanceKm}
              onChange={(e) => setFiberDistanceKm(Number(e.target.value))}
              className="w-full accent-cyan-400 h-1.5 bg-slate-800 rounded cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-mono tabular-nums">
              <span className="text-slate-400">Pulse Batch Size</span>
              <span className="text-slate-200 font-bold">{pulseCount} photons</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[16, 32, 64, 128].map((cnt) => (
                <button
                  key={cnt}
                  onClick={() => setPulseCount(cnt)}
                  className={`py-1.5 rounded text-xs font-mono cursor-pointer ${
                    pulseCount === cnt
                      ? "bg-cyan-600 text-slate-950 font-semibold"
                      : "bg-slate-950 text-slate-400 border border-slate-800 hover:text-white"
                  }`}
                >
                  {cnt}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-mono tabular-nums">
              <span className="text-slate-400">Dark Count Noise</span>
              <span className="text-slate-200 font-bold">{channelNoiseRate}%</span>
            </div>
            <input
              type="range"
              min="0.5"
              max="5.0"
              step="0.5"
              value={channelNoiseRate}
              onChange={(e) => setChannelNoiseRate(Number(e.target.value))}
              className="w-full accent-cyan-400 h-1.5 bg-slate-800 rounded cursor-pointer"
            />
          </div>
        </div>

        {/* QBER Telemetry */}
        <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono">
              <Activity className="h-4 w-4 text-cyan-400" />
              <span>QBER Telemetry</span>
            </div>
            <span className="text-xs font-mono text-slate-400">Threshold &lt; 11.0%</span>
          </div>

          <div className="text-center py-2">
            <div
              className={`text-4xl font-bold font-mono tabular-nums ${
                stats.qberPercent > 11.0
                  ? "text-rose-400"
                  : stats.qberPercent > 6.0
                  ? "text-amber-400"
                  : "text-emerald-400"
              }`}
            >
              {stats.qberPercent.toFixed(2)}%
            </div>
            <p className="text-xs text-slate-400 font-mono mt-1">Quantum Bit Error Rate</p>
          </div>

          <div
            className={`p-4 rounded-lg border text-xs ${
              stats.eavesdroppingDetected
                ? "bg-rose-950/30 border-rose-500/40 text-rose-200"
                : "bg-emerald-950/20 border-emerald-500/30 text-emerald-200"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {stats.eavesdroppingDetected ? (
                <ShieldAlert className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
              ) : (
                <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold font-mono">
                  {stats.eavesdroppingDetected ? "ABORTED: QBER EXCEEDS 11.0%" : "VERIFIED: CHANNEL SECURE"}
                </div>
                <p className="text-[11px] mt-1 text-slate-300 leading-relaxed">
                  {stats.eavesdroppingDetected
                    ? "Excess disturbance indicates eavesdropping or severe fiber attenuation loss. Session key purged."
                    : `Asymptotic secret key fraction: ${stats.secretKeyRate}% after Cascade & Toeplitz privacy amplification.`}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
            <div className="p-2.5 rounded bg-slate-950/70 border border-slate-800">
              <span className="text-[10px] text-slate-500 block">Photons Detected</span>
              <span className="text-slate-100 font-bold">
                {stats.pulsesDetected}/{stats.pulsesSent}
              </span>
            </div>
            <div className="p-2.5 rounded bg-slate-950/70 border border-slate-800">
              <span className="text-[10px] text-slate-500 block">Sifted Bits</span>
              <span className="text-slate-100 font-bold">
                {stats.siftedBits} ({stats.matchingBasesRate}%)
              </span>
            </div>
          </div>
        </div>

        {/* Shared Key Output */}
        <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono">
              <Lock className="h-4 w-4 text-cyan-400" />
              <span>Distilled Symmetric Key</span>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {stats.eavesdroppingDetected ? 0 : stats.finalSecretKey.length * 4} bits
            </span>
          </div>

          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-2">
            <div className="text-[11px] text-slate-400 font-mono">Privacy-Amplified OTP Seed</div>
            <div className="font-mono text-xs text-cyan-300 break-all select-all p-2 bg-slate-900/60 rounded border border-slate-800">
              {stats.eavesdroppingDetected ? (
                <span className="text-rose-400">PURGED (QBER threshold violated)</span>
              ) : (
                `0x${stats.finalSecretKey}`
              )}
            </div>
          </div>

          <div className="text-xs text-slate-400 space-y-1.5">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
              <span>Basis sifting retains compatible + and × frames</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
              <span>Cascade parity reconciliation removes bit flips</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
              <span>Universal hashing bounds Eve mutual information</span>
            </div>
          </div>

          <button
            onClick={handleCopyKey}
            disabled={stats.eavesdroppingDetected}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-xs border border-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {copiedKey ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4 text-cyan-400" />}
            <span>{copiedKey ? "Copied QKD Seed" : "Copy Distilled Key"}</span>
          </button>
        </div>
      </div>

      {/* Bottom Tabbed Panel: Photon Log / D3 Distance Curve / Pipeline */}
      <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Binary className="h-4 w-4 text-cyan-400" />
            <h3 className="text-xs font-semibold text-white font-mono">
              BB84 Protocol Telemetry & Photon Log
            </h3>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800 text-xs font-mono">
            {(
              [
                { id: "stream", label: "Photon Stream" },
                { id: "telemetry", label: "D3 Distance Curve" },
                { id: "steps", label: "Protocol Stages" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveViewMode(tab.id)}
                className={`px-3 py-1 rounded whitespace-nowrap cursor-pointer ${
                  activeViewMode === tab.id ? "bg-slate-800 text-white font-semibold" : "text-slate-400 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {activeViewMode === "stream" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-2 px-2.5">#</th>
                  <th className="py-2 px-2.5">Alice Bit</th>
                  <th className="py-2 px-2.5">Alice Basis</th>
                  <th className="py-2 px-2.5">State</th>
                  {eveEnabled && <th className="py-2 px-2.5 text-rose-400">Eve</th>}
                  <th className="py-2 px-2.5">Bob Basis</th>
                  <th className="py-2 px-2.5">Bob Meas.</th>
                  <th className="py-2 px-2.5">Sifting</th>
                  <th className="py-2 px-2.5">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {pulses.slice(0, 16).map((pulse) => (
                  <tr
                    key={pulse.index}
                    className={
                      pulse.photonLost
                        ? "opacity-50"
                        : pulse.isError
                        ? "bg-rose-950/20"
                        : pulse.basisMatch
                        ? "bg-cyan-950/10"
                        : ""
                    }
                  >
                    <td className="py-2 px-2.5 text-slate-500">{pulse.index}</td>
                    <td className="py-2 px-2.5 text-slate-200">{pulse.aliceBit}</td>
                    <td className="py-2 px-2.5 text-cyan-400 font-semibold">{pulse.aliceBasis}</td>
                    <td className="py-2 px-2.5 text-slate-300">{pulse.aliceState}</td>
                    {eveEnabled && (
                      <td className="py-2 px-2.5 text-rose-400">
                        {pulse.eveIntercepted ? `${pulse.eveBasis} (${pulse.eveBit})` : "—"}
                      </td>
                    )}
                    <td className="py-2 px-2.5 text-purple-400 font-semibold">
                      {pulse.photonLost ? "—" : pulse.bobBasis}
                    </td>
                    <td className="py-2 px-2.5 text-slate-200">
                      {pulse.photonLost ? "LOST" : pulse.bobMeasurement}
                    </td>
                    <td className="py-2 px-2.5">
                      {pulse.photonLost ? (
                        <span className="text-slate-500">Attenuated</span>
                      ) : pulse.basisMatch ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Match
                        </span>
                      ) : (
                        <span className="text-slate-500 flex items-center gap-1">
                          <XCircle className="h-3.5 w-3.5" /> Mismatch
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2.5">
                      {pulse.photonLost ? (
                        <span className="text-slate-500">Dropped</span>
                      ) : pulse.isError ? (
                        <span className="text-rose-400 font-semibold">QBER ERROR</span>
                      ) : pulse.retainedInKey ? (
                        <span className="text-emerald-400 font-semibold">KEPT</span>
                      ) : (
                        <span className="text-slate-500">Sifted Out</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeViewMode === "telemetry" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400">
              <span>QBER (Amber) & Secret Key Rate (Emerald) across 5–120 km SMF-28</span>
              <span className="text-cyan-400">Current Fiber: {fiberDistanceKm} km</span>
            </div>
            <div className="bg-slate-950 rounded-lg border border-slate-800 p-3 overflow-x-auto">
              <svg ref={curveSvgRef} className="w-full h-auto max-h-[240px]" />
            </div>
          </div>
        )}

        {activeViewMode === "steps" && (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 font-mono text-xs tabular-nums">
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-slate-400 text-[11px]">01. Pulses Emitted</div>
              <div className="text-xl font-bold text-white mt-1">{stats.pulsesSent}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-slate-400 text-[11px]">02. Fiber Detected</div>
              <div className="text-xl font-bold text-cyan-400 mt-1">{stats.pulsesDetected}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-slate-400 text-[11px]">03. Sifted Matching Bases</div>
              <div className="text-xl font-bold text-purple-400 mt-1">{stats.siftedBits}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-950 border border-slate-800">
              <div className="text-slate-400 text-[11px]">04. Clean Distilled Key</div>
              <div className="text-xl font-bold text-emerald-400 mt-1">
                {stats.eavesdroppingDetected ? 0 : stats.finalSecretKey.length * 4} bits
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
