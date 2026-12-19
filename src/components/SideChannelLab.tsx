/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from "react";
import * as d3 from "d3";
import {
  Zap,
  Activity,
  ShieldCheck,
  ShieldAlert,
  Sliders,
  Flame,
  Cpu,
  CheckCircle2,
} from "lucide-react";
import { ScaSimulationPoint, FaultInjectionScenario } from "../types";

export default function SideChannelLab() {
  const [maskingOrder, setMaskingOrder] = useState<0 | 1 | 2>(1);
  const [shuffleCoefficients, setShuffleCoefficients] = useState<boolean>(true);
  const [blindingNoiseLevel, setBlindingNoiseLevel] = useState<number>(30);
  const [isInjectingFault, setIsInjectingFault] = useState<boolean>(false);
  const [faultType, setFaultType] = useState<"CLOCK_GLITCH" | "LASER_VOLTAGE_DIP" | "EM_PROBE">("CLOCK_GLITCH");
  const [lastGlitchOutcome, setLastGlitchOutcome] = useState<string | null>(null);

  const traceSvgRef = useRef<SVGSVGElement | null>(null);

  const [faultScenarios, setFaultScenarios] = useState<FaultInjectionScenario[]>([
    {
      id: "fi-1",
      name: "NTT Butterfly Modular Reduction Skip",
      targetStage: "NTT_POLYNOMIAL_MULTIPLICATION",
      glitchDurationNs: 8,
      voltageDipPercent: 45,
      bitsLeaked: 0,
      keyRecovered: false,
      defenseStatus: "RESISTANT",
    },
    {
      id: "fi-2",
      name: "Rejection Sampler Coefficient Clamping",
      targetStage: "REJECTION_SAMPLING",
      glitchDurationNs: 12,
      voltageDipPercent: 60,
      bitsLeaked: 0,
      keyRecovered: false,
      defenseStatus: "DETECTED_HALTED",
    },
    {
      id: "fi-3",
      name: "Secret Key Vector s[k] Deserialization",
      targetStage: "KEY_UNPACKING",
      glitchDurationNs: 5,
      voltageDipPercent: 30,
      bitsLeaked: 0,
      keyRecovered: false,
      defenseStatus: "RESISTANT",
    },
  ]);

  const tracePoints: ScaSimulationPoint[] = useMemo(() => {
    const points: ScaSimulationPoint[] = [];
    const leakCycle = 14;

    for (let c = 1; c <= 30; c++) {
      // Deterministic baseline + seeded cycle jitter so toggling controls cleanly compares traces
      const jitter = Math.sin(c * 2.3 + blindingNoiseLevel * 0.1) * 2.2;
      const basePower = 40 + Math.sin(c * 0.8) * 14 + jitter;

      let unprotectedPower = basePower;
      if (c === leakCycle) unprotectedPower += 38.5;
      else if (Math.abs(c - leakCycle) === 1) unprotectedPower += 12.0;

      let maskedPower = basePower;
      if (maskingOrder === 0) {
        maskedPower = unprotectedPower;
      } else if (maskingOrder === 1) {
        maskedPower += Math.cos(c * 1.9) * 3.5 + blindingNoiseLevel * 0.12;
      } else {
        maskedPower += Math.cos(c * 3.1) * 1.8 + blindingNoiseLevel * 0.18;
      }

      let correlation = 0.06 + Math.abs(Math.sin(c * 1.3)) * 0.04;
      if (maskingOrder === 0 && c === leakCycle) {
        correlation = 0.88;
      } else if (maskingOrder === 1 && c === leakCycle) {
        const noiseAtten = Math.max(0.45, 1 - blindingNoiseLevel / 200);
        correlation = (shuffleCoefficients ? 0.19 : 0.34) * noiseAtten;
      } else if (maskingOrder === 2 && c === leakCycle) {
        correlation = 0.09;
      }

      points.push({
        cycle: c,
        unprotectedPowerMv: parseFloat(unprotectedPower.toFixed(2)),
        maskedPowerMv: parseFloat(maskedPower.toFixed(2)),
        correlationCoeff: parseFloat(correlation.toFixed(3)),
        leakageThreshold: 0.25,
      });
    }
    return points;
  }, [maskingOrder, shuffleCoefficients, blindingNoiseLevel]);

  const maxCorrelation = Math.max(...tracePoints.map((p) => p.correlationCoeff));
  const isVulnerableToCpa = maxCorrelation > 0.25;

  // D3 Dual-Trace Power Oscilloscope & TVLA Correlation Overlay
  useEffect(() => {
    if (!traceSvgRef.current) return;
    const svg = d3.select(traceSvgRef.current);
    svg.selectAll("*").remove();

    const width = 760;
    const height = 230;
    const margin = { top: 24, right: 48, bottom: 30, left: 48 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const g = svg
      .attr("viewBox", `0 0 ${width} ${height}`)
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const xScale = d3.scaleLinear().domain([1, 30]).range([0, innerW]);
    const yPower = d3.scaleLinear().domain([15, 105]).range([innerH, 0]);
    const yCorr = d3.scaleLinear().domain([0, 1]).range([innerH, 0]);

    // Gridlines
    g.append("g")
      .call(d3.axisLeft(yPower).ticks(4).tickSize(-innerW).tickFormat(() => ""))
      .selectAll("line")
      .attr("stroke", "#1e293b")
      .attr("stroke-dasharray", "2,2");

    // Cycle 14 NTT highlight band
    g.append("rect")
      .attr("x", xScale(13.5))
      .attr("y", 0)
      .attr("width", xScale(14.5) - xScale(13.5))
      .attr("height", innerH)
      .attr("fill", "#f59e0b")
      .attr("fill-opacity", 0.12);

    // TVLA rho = 0.25 threshold line
    g.append("line")
      .attr("x1", 0)
      .attr("x2", innerW)
      .attr("y1", yCorr(0.25))
      .attr("y2", yCorr(0.25))
      .attr("stroke", "#f59e0b")
      .attr("stroke-width", 1.2)
      .attr("stroke-dasharray", "4,3");

    const unprotLine = d3
      .line<ScaSimulationPoint>()
      .x((d) => xScale(d.cycle))
      .y((d) => yPower(d.unprotectedPowerMv))
      .curve(d3.curveMonotoneX);

    const maskedLine = d3
      .line<ScaSimulationPoint>()
      .x((d) => xScale(d.cycle))
      .y((d) => yPower(d.maskedPowerMv))
      .curve(d3.curveMonotoneX);

    const corrLine = d3
      .line<ScaSimulationPoint>()
      .x((d) => xScale(d.cycle))
      .y((d) => yCorr(d.correlationCoeff))
      .curve(d3.curveMonotoneX);

    // Unprotected reference trace
    g.append("path")
      .datum(tracePoints)
      .attr("fill", "none")
      .attr("stroke", "#f43f5e")
      .attr("stroke-opacity", 0.55)
      .attr("stroke-width", 1.5)
      .attr("stroke-dasharray", "4,3")
      .attr("d", unprotLine);

    // Active masked trace
    g.append("path")
      .datum(tracePoints)
      .attr("fill", "none")
      .attr("stroke", "#22d3ee")
      .attr("stroke-width", 2.4)
      .attr("d", maskedLine);

    // CPA Correlation rho curve
    g.append("path")
      .datum(tracePoints)
      .attr("fill", "none")
      .attr("stroke", "#fbbf24")
      .attr("stroke-width", 1.8)
      .attr("d", corrLine);

    g.append("g")
      .attr("transform", `translate(0,${innerH})`)
      .call(d3.axisBottom(xScale).ticks(10).tickFormat((d) => `C${d}`))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "9px")
      .style("font-family", "JetBrains Mono, monospace");

    g.append("g")
      .call(d3.axisLeft(yPower).ticks(4).tickFormat((d) => `${d}mV`))
      .selectAll("text")
      .style("fill", "#22d3ee")
      .style("font-size", "9px")
      .style("font-family", "JetBrains Mono, monospace");

    g.append("g")
      .attr("transform", `translate(${innerW},0)`)
      .call(d3.axisRight(yCorr).ticks(4).tickFormat((d) => `ρ=${d}`))
      .selectAll("text")
      .style("fill", "#fbbf24")
      .style("font-size", "9px")
      .style("font-family", "JetBrains Mono, monospace");

    g.selectAll(".domain").attr("stroke", "#334155");
    g.selectAll(".tick line").attr("stroke", "#334155");
  }, [tracePoints]);

  const handleTriggerFault = () => {
    setIsInjectingFault(true);

    setTimeout(() => {
      setIsInjectingFault(false);

      const severity = faultType === "LASER_VOLTAGE_DIP" ? 2 : faultType === "EM_PROBE" ? 1 : 0;
      const updated = faultScenarios.map((sc, idx) => {
        const protectedByCountermeasures =
          maskingOrder === 2 || (maskingOrder === 1 && shuffleCoefficients && blindingNoiseLevel >= 20);
        if (!protectedByCountermeasures && (maskingOrder === 0 || idx === severity)) {
          const leaked = maskingOrder === 0 ? 128 + idx * 32 : 24;
          return {
            ...sc,
            bitsLeaked: leaked,
            keyRecovered: maskingOrder === 0,
            defenseStatus: "BYPASSED" as const,
          };
        }
        return {
          ...sc,
          bitsLeaked: 0,
          keyRecovered: false,
          defenseStatus: idx === 1 || severity >= 1 ? ("DETECTED_HALTED" as const) : ("RESISTANT" as const),
        };
      });

      setFaultScenarios(updated);
      const bypassed = updated.filter((u) => u.defenseStatus === "BYPASSED").length;
      setLastGlitchOutcome(
        bypassed > 0
          ? `${faultType}: ${bypassed} pipeline stage(s) leaked secret bits! Enable higher-order masking + shuffling.`
          : `${faultType}: Dual-rail parity validator detected fault and zeroized registers cleanly.`
      );
    }, 350);
  };

  return (
    <div className="space-y-6" id="side-channel-lab-module">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-xl bg-slate-900/50 border border-slate-800">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-rose-950/70 border border-rose-500/30 text-rose-400 shrink-0">
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white tracking-tight font-display">
              Side-Channel Power Analysis (DPA/CPA) & Fault Injection Lab
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 max-w-2xl">
              Evaluate Boolean masking, Fisher-Yates NTT shuffling, and clock-jitter blinding against differential power correlation and physical glitch attacks.
            </p>
          </div>
        </div>

        <button
          onClick={handleTriggerFault}
          disabled={isInjectingFault}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs font-mono whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <Flame className={`h-3.5 w-3.5 ${isInjectingFault ? "animate-bounce" : ""}`} />
          <span>{isInjectingFault ? "Injecting Glitch..." : "Inject Physical Glitch"}</span>
        </button>
      </div>

      {/* Controls & Leakage Index */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono">
              <Sliders className="h-4 w-4 text-rose-400" />
              <span>Hardware Countermeasures</span>
            </div>
          </div>

          <div className="space-y-3 text-xs font-mono">
            <div>
              <div className="flex justify-between text-slate-300 mb-1.5">
                <span>Masking Order</span>
                <span className="text-cyan-400 font-semibold">
                  {maskingOrder === 0 ? "Unmasked" : maskingOrder === 1 ? "1st Order" : "2nd Order"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([0, 1, 2] as const).map((order) => (
                  <button
                    key={order}
                    onClick={() => setMaskingOrder(order)}
                    className={`py-1.5 rounded text-xs cursor-pointer ${
                      maskingOrder === order
                        ? "bg-rose-600 text-white font-semibold"
                        : "bg-slate-950 text-slate-400 border border-slate-800 hover:text-white"
                    }`}
                  >
                    {order === 0 ? "0th" : `${order}${order === 1 ? "st" : "nd"}`}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-200">Coefficient Shuffling</div>
                <div className="text-[11px] text-slate-400">Randomize NTT butterfly order</div>
              </div>
              <button
                onClick={() => setShuffleCoefficients(!shuffleCoefficients)}
                className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                  shuffleCoefficients ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-400"
                }`}
              >
                {shuffleCoefficients ? "On" : "Off"}
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-slate-400 tabular-nums">
                <span>Clock Jitter Blinding</span>
                <span className="text-white font-semibold">{blindingNoiseLevel}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="10"
                value={blindingNoiseLevel}
                onChange={(e) => setBlindingNoiseLevel(Number(e.target.value))}
                className="w-full accent-rose-400 h-1.5 bg-slate-800 rounded cursor-pointer"
              />
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Fault Injection Vector</label>
              <select
                value={faultType}
                onChange={(e) => setFaultType(e.target.value as typeof faultType)}
                className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-2 text-white outline-none text-xs"
              >
                <option value="CLOCK_GLITCH">Clock Jitter Glitch (Phase Skip)</option>
                <option value="LASER_VOLTAGE_DIP">Laser Fault Injection (LFI Bit-Flip)</option>
                <option value="EM_PROBE">Electromagnetic Pulse (EMFI)</option>
              </select>
            </div>
          </div>
        </div>

        {/* CPA Leakage Status */}
        <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono">
              <Activity className="h-4 w-4 text-rose-400" />
              <span>CPA Leakage Index</span>
            </div>
            <span className="text-xs font-mono text-slate-400">TVLA ρ &lt; 0.250</span>
          </div>

          <div className="text-center py-2">
            <div className={`text-4xl font-bold font-mono tabular-nums ${isVulnerableToCpa ? "text-rose-400" : "text-emerald-400"}`}>
              ρ = {maxCorrelation.toFixed(3)}
            </div>
            <p className="text-xs text-slate-400 font-mono mt-1">Peak Power-Key Correlation</p>
          </div>

          <div
            className={`p-3.5 rounded-lg border text-xs ${
              isVulnerableToCpa
                ? "bg-rose-950/30 border-rose-500/40 text-rose-200"
                : "bg-emerald-950/20 border-emerald-500/30 text-emerald-200"
            }`}
          >
            <div className="flex items-start gap-2">
              {isVulnerableToCpa ? (
                <ShieldAlert className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
              ) : (
                <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold font-mono">
                  {isVulnerableToCpa ? "KEY LEAKAGE DETECTED" : "PROTECTED AGAINST CPA"}
                </div>
                <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                  {isVulnerableToCpa
                    ? "Power spike at Cycle 14 correlates with secret NTT coefficients above TVLA threshold."
                    : "Boolean shares and shuffling flatten correlation into the thermal noise floor."}
                </p>
              </div>
            </div>
          </div>

          {lastGlitchOutcome && (
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-300">
              {lastGlitchOutcome}
            </div>
          )}
        </div>

        {/* Hardware Accelerator Specs */}
        <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono">
              <Cpu className="h-4 w-4 text-rose-400" />
              <span>NTT Co-Processor</span>
            </div>
            <span className="text-xs font-mono text-cyan-400">ML-KEM / ML-DSA</span>
          </div>

          <div className="space-y-2.5 text-xs font-mono">
            <div className="p-3 rounded bg-slate-950 border border-slate-800">
              <div className="text-[11px] text-slate-400">Polynomial Ring</div>
              <div className="text-white font-semibold mt-0.5">Rq = Zq[X]/(X^256 + 1), q = 3329</div>
            </div>
            <div className="p-3 rounded bg-slate-950 border border-slate-800">
              <div className="text-[11px] text-slate-400">Constant-Time Arithmetic</div>
              <div className="text-emerald-400 font-semibold flex items-center gap-1.5 mt-0.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Montgomery & Barrett Reduction</span>
              </div>
            </div>
            <div className="p-3 rounded bg-slate-950 border border-slate-800">
              <div className="text-[11px] text-slate-400">Fault Redundancy</div>
              <div className="text-slate-200 mt-0.5">Dual-core lockstep with zeroization</div>
            </div>
          </div>

          <div className="text-[11px] font-mono text-slate-500">
            ISO/IEC 17825 & FIPS 140-3 Level 3 test profile
          </div>
        </div>
      </div>

      {/* D3 Dual-Trace Oscilloscope */}
      <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-rose-400" />
            <h3 className="text-xs font-semibold text-white font-mono">
              D3 Power Oscilloscope & CPA Correlation Trace (Cycles 1–30)
            </h3>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-mono text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-rose-400" /> Unprotected (mV)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-cyan-400" /> Masked (mV)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-amber-400" /> Correlation ρ
            </span>
          </div>
        </div>

        <div className="bg-slate-950 rounded-lg border border-slate-800 p-3 overflow-x-auto">
          <svg ref={traceSvgRef} className="w-full h-auto min-w-[540px]" />
        </div>
      </div>

      {/* Fault Injection Scenarios Register */}
      <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h3 className="text-xs font-semibold text-white font-mono">
            Hardware Fault Injection Scenarios ({faultType.replace("_", " ")})
          </h3>
          <span className="text-xs font-mono text-slate-400">Click "Inject Physical Glitch" above to test</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                <th className="py-2 px-3">Attack Vector</th>
                <th className="py-2 px-3">Target Stage</th>
                <th className="py-2 px-3 text-right">Glitch Width</th>
                <th className="py-2 px-3 text-right">Dip</th>
                <th className="py-2 px-3 text-right">Bits Leaked</th>
                <th className="py-2 px-3">Defense Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {faultScenarios.map((sc) => (
                <tr key={sc.id} className="hover:bg-slate-900/50">
                  <td className="py-2.5 px-3 font-sans font-semibold text-slate-100">{sc.name}</td>
                  <td className="py-2.5 px-3 text-slate-400">{sc.targetStage}</td>
                  <td className="py-2.5 px-3 text-right text-slate-300">{sc.glitchDurationNs} ns</td>
                  <td className="py-2.5 px-3 text-right text-slate-300">{sc.voltageDipPercent}%</td>
                  <td className="py-2.5 px-3 text-right font-bold text-slate-100">{sc.bitsLeaked}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        sc.defenseStatus === "BYPASSED"
                          ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                          : sc.defenseStatus === "DETECTED_HALTED"
                          ? "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                          : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                      }`}
                    >
                      {sc.defenseStatus}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
