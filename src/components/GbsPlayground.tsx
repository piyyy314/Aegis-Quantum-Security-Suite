/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from "react";
import * as d3 from "d3";
import { Sliders, Info, RefreshCw, Grid, Sparkles } from "lucide-react";

interface MatrixCell {
  i: number;
  j: number;
  val: number;
  clicked: boolean;
}

export default function GbsPlayground() {
  const [lossRate, setLossRate] = useState<number>(75); // 0 to 95%
  const [modeDensity, setModeDensity] = useState<number>(12); // 8 to 20 modes
  const [bondDimension, setBondDimension] = useState<number>(8); // 2 to 64 max D
  const [squeezing, setSqueezing] = useState<number>(1.2); // 0.2 to 2.0 r

  // Interactive photon detection parameters
  const [detectorType, setDetectorType] = useState<"PNR" | "THRESHOLD">("PNR");
  const [detectorEfficiency, setDetectorEfficiency] = useState<number>(85); // 50 to 99%
  const [darkCountsEnabled, setDarkCountsEnabled] = useState<boolean>(false);

  const [sampleSeed, setSampleSeed] = useState<number>(1);
  const [selectedCell, setSelectedCell] = useState<MatrixCell | null>(null);

  const heatmapSvgRef = useRef<SVGSVGElement | null>(null);
  const svdSvgRef = useRef<SVGSVGElement | null>(null);

  // Physics-derived metrics incorporating detector efficiency & mode
  const effectiveTransmission = ((100 - lossRate) / 100) * (detectorEfficiency / 100);

  const entanglementEntropy = parseFloat(
    (3.2 * Math.exp(-lossRate / 35) * (squeezing / 1.0) * (modeDensity / 12)).toFixed(2)
  );

  const rawSpeedup =
    Math.pow(1.8, lossRate / 10) * (64 / bondDimension) * (squeezing * 1.2);
  const classicalSpeedup = Math.round(rawSpeedup);

  const rawRequiredBond = Math.round(
    Math.pow(2, modeDensity / 4) * Math.exp(-lossRate / 22) * squeezing
  );
  const actualRequiredBond = Math.max(2, Math.min(rawRequiredBond, 512));

  const accuracy = Math.round(
    Math.min(100, Math.max(45, 100 - Math.max(0, actualRequiredBond - bondDimension) * 0.8))
  );

  const singularValues = useMemo(() => {
    const vals: number[] = [];
    const decayFactor = 0.1 + (lossRate / 100) * 0.55;
    for (let i = 0; i < 16; i++) {
      const v = Math.exp(-i * decayFactor) * (1 - i * 0.015) * (squeezing / 1.2);
      vals.push(Math.max(0.002, parseFloat(v.toFixed(3))));
    }
    return vals;
  }, [lossRate, squeezing]);

  const matrixCells = useMemo(() => {
    const N = modeDensity;
    const cells: MatrixCell[] = [];
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const dist = Math.abs(i - j);
        const coupling = Math.exp(-dist * 0.35);
        const squeezeTerm = Math.sinh(squeezing) * Math.cosh(squeezing);
        const coherence = dist === 0 ? 1.0 : Math.pow(Math.max(0.05, effectiveTransmission), dist * 0.8);
        let rawP = squeezeTerm * coupling * coherence * (1 / (1 + dist * 0.2));

        // Threshold detectors saturate multi-photon clicks via 1 - e^(-P)
        if (detectorType === "THRESHOLD") {
          rawP = 1 - Math.exp(-rawP * 1.35);
        }
        if (darkCountsEnabled) {
          rawP = Math.min(1.0, rawP + 0.04);
        }

        const val = parseFloat(Math.min(1.0, Math.max(0.001, rawP)).toFixed(4));
        // Deterministic pseudo-random photon click sample conditioned on val and sampleSeed
        const pseudoHash = Math.abs(Math.sin((i * 31 + j * 17 + sampleSeed * 13) * 12.9898) * 43758.5453) % 1;
        cells.push({ i, j, val, clicked: pseudoHash < val * 0.75 });
      }
    }
    return cells;
  }, [modeDensity, squeezing, effectiveTransmission, detectorType, darkCountsEnabled, sampleSeed]);

  const detectedClickCount = useMemo(
    () => matrixCells.filter((c) => c.clicked).length,
    [matrixCells]
  );

  // D3 Coincidence Probability Heatmap
  useEffect(() => {
    if (!heatmapSvgRef.current) return;
    const N = modeDensity;
    const svg = d3.select(heatmapSvgRef.current);
    svg.selectAll("*").remove();

    const width = 460;
    const height = 310;
    const margin = { top: 22, right: 62, bottom: 28, left: 36 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const g = svg
      .attr("viewBox", `0 0 ${width} ${height}`)
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const xScale = d3.scaleBand<number>().domain(d3.range(N)).range([0, innerWidth]).padding(0.06);
    const yScale = d3.scaleBand<number>().domain(d3.range(N)).range([0, innerHeight]).padding(0.06);
    const colorScale = d3.scaleSequential<string>().domain([0, 1]).interpolator(d3.interpolateTurbo);

    g.selectAll<SVGRectElement, MatrixCell>("rect")
      .data<MatrixCell>(matrixCells)
      .enter()
      .append("rect")
      .attr("x", (d) => xScale(d.j) || 0)
      .attr("y", (d) => yScale(d.i) || 0)
      .attr("width", xScale.bandwidth())
      .attr("height", yScale.bandwidth())
      .attr("rx", 2)
      .attr("fill", (d) => colorScale(d.val))
      .attr("stroke", (d) => (d.clicked ? "#ffffff" : "#0f172a"))
      .attr("stroke-width", (d) => (d.clicked ? 1.3 : 0.5))
      .style("cursor", "pointer")
      .on("mouseover", function (_event, d) {
        d3.select(this).attr("stroke", "#38bdf8").attr("stroke-width", 2);
        setSelectedCell(d);
      })
      .on("click", function (_event, d) {
        setSelectedCell(d);
      })
      .on("mouseout", function (_event, d) {
        d3.select(this)
          .attr("stroke", d.clicked ? "#ffffff" : "#0f172a")
          .attr("stroke-width", d.clicked ? 1.3 : 0.5);
      });

    // Overlay small photon click dots on triggered coincidence pairs
    g.selectAll<SVGCircleElement, MatrixCell>("circle")
      .data<MatrixCell>(matrixCells.filter((d) => d.clicked))
      .enter()
      .append("circle")
      .attr("cx", (d) => (xScale(d.j) || 0) + xScale.bandwidth() / 2)
      .attr("cy", (d) => (yScale(d.i) || 0) + yScale.bandwidth() / 2)
      .attr("r", Math.max(1.5, Math.min(3.5, xScale.bandwidth() * 0.16)))
      .attr("fill", "#ffffff")
      .attr("fill-opacity", 0.9)
      .style("pointer-events", "none");

    g.append("g")
      .attr("transform", `translate(0,${innerHeight})`)
      .call(d3.axisBottom(xScale).tickFormat((d) => `M${Number(d) + 1}`))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "8px")
      .style("font-family", "JetBrains Mono, monospace");

    g.append("g")
      .call(d3.axisLeft(yScale).tickFormat((d) => `M${Number(d) + 1}`))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "8px")
      .style("font-family", "JetBrains Mono, monospace");

    g.selectAll(".domain").attr("stroke", "#334155");
    g.selectAll(".tick line").attr("stroke", "#334155");

    // Colorbar legend
    const legendWidth = 12;
    const legendHeight = innerHeight;
    const legendGroup = svg
      .append("g")
      .attr("transform", `translate(${width - margin.right + 14},${margin.top})`);

    const defs = svg.append("defs");
    const grad = defs
      .append("linearGradient")
      .attr("id", "gbs-heatmap-grad")
      .attr("x1", "0%")
      .attr("y1", "100%")
      .attr("x2", "0%")
      .attr("y2", "0%");

    for (let i = 0; i <= 10; i++) {
      const p = i / 10;
      grad.append("stop").attr("offset", `${p * 100}%`).attr("stop-color", colorScale(p));
    }

    legendGroup.append("rect").attr("width", legendWidth).attr("height", legendHeight).style("fill", "url(#gbs-heatmap-grad)").attr("rx", 2);

    const legendScale = d3.scaleLinear().domain([0, 1]).range([legendHeight, 0]);
    legendGroup
      .append("g")
      .attr("transform", `translate(${legendWidth},0)`)
      .call(d3.axisRight(legendScale).ticks(5).tickFormat(d3.format(".1f")))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "8px")
      .style("font-family", "JetBrains Mono, monospace");

    legendGroup.selectAll(".domain").attr("stroke", "#334155");
    legendGroup.selectAll(".tick line").attr("stroke", "#334155");
  }, [matrixCells, modeDensity]);

  // D3 SVD Singular Value Spectrum Chart
  useEffect(() => {
    if (!svdSvgRef.current) return;
    const svg = d3.select(svdSvgRef.current);
    svg.selectAll("*").remove();

    const width = 520;
    const height = 110;
    const margin = { top: 10, right: 14, bottom: 22, left: 32 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const g = svg
      .attr("viewBox", `0 0 ${width} ${height}`)
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const xScale = d3
      .scaleBand<number>()
      .domain(d3.range(singularValues.length))
      .range([0, innerW])
      .padding(0.18);

    const yScale = d3
      .scaleLinear()
      .domain([0, Math.max(1, ...singularValues)])
      .range([innerH, 0]);

    g.selectAll<SVGRectElement, number>("rect")
      .data<number>(singularValues)
      .enter()
      .append("rect")
      .attr("x", (_d, i) => xScale(i) || 0)
      .attr("y", (d) => yScale(d))
      .attr("width", xScale.bandwidth())
      .attr("height", (d) => innerH - yScale(d))
      .attr("rx", 2)
      .attr("fill", (_d, i) => (i >= bondDimension ? "#1e293b" : "#10b981"));

    g.append("g")
      .attr("transform", `translate(0,${innerH})`)
      .call(d3.axisBottom(xScale).tickFormat((d) => `λ${Number(d) + 1}`))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "8px")
      .style("font-family", "JetBrains Mono, monospace");

    g.append("g")
      .call(d3.axisLeft(yScale).ticks(3))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "8px")
      .style("font-family", "JetBrains Mono, monospace");

    g.selectAll(".domain").attr("stroke", "#334155");
    g.selectAll(".tick line").attr("stroke", "#334155");
  }, [singularValues, bondDimension]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" id="gbs-playground-container">
      {/* Banner */}
      <div className="lg:col-span-12 bg-slate-900/50 border border-slate-800 p-4 rounded-xl text-xs leading-relaxed text-slate-300">
        <div className="flex gap-3 items-start">
          <Info className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-white text-sm font-display">
              Gaussian Boson Sampling (GBS) & SVD Tensor Compression
            </h3>
            <p className="text-slate-400 mt-1">
              Explore how optical photon loss, detector efficiency, and Threshold vs Photon-Number-Resolving (PNR) readout alter the Hafnian coincidence probability matrix P(n_i, n_j) and Matrix Product State truncation fidelity.
            </p>
          </div>
        </div>
      </div>

      {/* Left Controls */}
      <div className="lg:col-span-4 bg-slate-900/40 rounded-xl border border-slate-800 p-5 flex flex-col justify-between gap-5" id="gbs-sliders-panel">
        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <Sliders className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100 font-display">Interferometer & Detection Controls</h2>
          </div>

          {/* Detector Mode Toggle */}
          <div className="space-y-1.5 font-mono text-xs">
            <span className="text-slate-400 block">Photon Detector Mode</span>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-950 rounded-lg border border-slate-800">
              {(["PNR", "THRESHOLD"] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setDetectorType(mode)}
                  className={`py-1.5 rounded text-xs cursor-pointer ${
                    detectorType === mode ? "bg-cyan-600 text-slate-950 font-semibold" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {mode === "PNR" ? "PNR (Exact)" : "Threshold"}
                </button>
              ))}
            </div>
          </div>

          {/* Detector Efficiency */}
          <div className="space-y-1.5 font-mono text-xs">
            <div className="flex justify-between tabular-nums">
              <span className="text-slate-400">Detector Efficiency (η_d)</span>
              <span className="text-cyan-400 font-semibold">{detectorEfficiency}%</span>
            </div>
            <input
              type="range"
              min="50"
              max="99"
              step="1"
              value={detectorEfficiency}
              onChange={(e) => setDetectorEfficiency(Number(e.target.value))}
              className="w-full accent-cyan-400 h-1.5 bg-slate-800 rounded cursor-pointer"
            />
          </div>

          {/* Dark Count Toggle */}
          <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono">
            <span className="text-slate-300">Detector Dark Counts</span>
            <button
              onClick={() => setDarkCountsEnabled((v) => !v)}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                darkCountsEnabled ? "bg-amber-600 text-slate-950" : "bg-slate-800 text-slate-400"
              }`}
            >
              {darkCountsEnabled ? "Enabled" : "Off"}
            </button>
          </div>

          {/* Squeezing r */}
          <div className="space-y-1.5 font-mono text-xs">
            <div className="flex justify-between tabular-nums">
              <span className="text-slate-400">Squeezing (r)</span>
              <span className="text-amber-400 font-semibold">r = {squeezing.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min="0.2"
              max="2.0"
              step="0.1"
              value={squeezing}
              onChange={(e) => setSqueezing(parseFloat(e.target.value))}
              className="w-full accent-amber-400 h-1.5 bg-slate-800 rounded cursor-pointer"
            />
          </div>

          {/* Photon Loss Rate */}
          <div className="space-y-1.5 font-mono text-xs">
            <div className="flex justify-between tabular-nums">
              <span className="text-slate-400">Channel Loss Rate</span>
              <span className="text-cyan-400 font-semibold">{lossRate}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="95"
              step="5"
              value={lossRate}
              onChange={(e) => setLossRate(parseInt(e.target.value, 10))}
              className="w-full accent-cyan-400 h-1.5 bg-slate-800 rounded cursor-pointer"
            />
          </div>

          {/* Modes N */}
          <div className="space-y-1.5 font-mono text-xs">
            <div className="flex justify-between tabular-nums">
              <span className="text-slate-400">Interferometer Modes (N)</span>
              <span className="text-purple-400 font-semibold">{modeDensity} Modes</span>
            </div>
            <input
              type="range"
              min="8"
              max="20"
              step="2"
              value={modeDensity}
              onChange={(e) => setModeDensity(parseInt(e.target.value, 10))}
              className="w-full accent-purple-400 h-1.5 bg-slate-800 rounded cursor-pointer"
            />
          </div>

          {/* Max Bond Dimension D */}
          <div className="space-y-1.5 font-mono text-xs">
            <div className="flex justify-between tabular-nums">
              <span className="text-slate-400">Max SVD Bond Dimension (D)</span>
              <span className="text-emerald-400 font-semibold">D = {bondDimension}</span>
            </div>
            <input
              type="range"
              min="2"
              max="16"
              step="1"
              value={bondDimension}
              onChange={(e) => setBondDimension(parseInt(e.target.value, 10))}
              className="w-full accent-emerald-400 h-1.5 bg-slate-800 rounded cursor-pointer"
            />
          </div>
        </div>

        <button
          onClick={() => setSampleSeed((s) => s + 1)}
          className="w-full py-2.5 px-4 bg-cyan-600 hover:bg-cyan-500 text-slate-950 rounded-lg text-xs font-mono font-semibold flex items-center justify-center gap-2 cursor-pointer"
          id="reseed-gbs-btn"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Sample Photon Clicks ({detectedClickCount} hits)</span>
        </button>
      </div>

      {/* Right Visualizations */}
      <div className="lg:col-span-8 bg-slate-900/40 rounded-xl border border-slate-800 p-5 flex flex-col justify-between gap-4" id="gbs-visual-panel">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums" id="gbs-stats-row">
          <div className="bg-slate-950 p-3 rounded-lg border border-slate-800">
            <span className="text-[11px] text-slate-400 block">Entanglement Entropy</span>
            <span className="text-base font-bold text-cyan-400">{entanglementEntropy} Nats</span>
          </div>
          <div className="bg-slate-950 p-3 rounded-lg border border-slate-800">
            <span className="text-[11px] text-slate-400 block">Exact Bond Required</span>
            <span className="text-base font-bold text-purple-400">{actualRequiredBond}</span>
          </div>
          <div className="bg-slate-950 p-3 rounded-lg border border-slate-800">
            <span className="text-[11px] text-slate-400 block">Classical Speedup</span>
            <span className="text-base font-bold text-emerald-400">{classicalSpeedup.toLocaleString()}x</span>
          </div>
          <div className="bg-slate-950 p-3 rounded-lg border border-slate-800">
            <span className="text-[11px] text-slate-400 block">MPS Fidelity</span>
            <span className="text-base font-bold text-amber-400">{accuracy}%</span>
          </div>
        </div>

        {/* D3 Heatmap */}
        <div className="bg-slate-950 rounded-lg border border-slate-800 p-3.5 flex flex-col gap-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs font-mono border-b border-slate-800 pb-2">
            <span className="flex items-center gap-1.5 font-semibold text-slate-200">
              <Grid className="h-3.5 w-3.5 text-cyan-400" />
              <span>D3 GBS Coincidence Matrix ({modeDensity}×{modeDensity} · {detectorType})</span>
            </span>
            <span className="text-cyan-300 tabular-nums">
              {selectedCell
                ? `Mode(${selectedCell.i + 1}, ${selectedCell.j + 1}) P=${selectedCell.val} · ${
                    selectedCell.clicked ? "Click Detected" : "Vacuum"
                  }`
                : "Hover cells to inspect probability & click state"}
            </span>
          </div>

          <div className="flex items-center justify-center w-full overflow-hidden">
            <svg ref={heatmapSvgRef} className="w-full h-auto max-h-[300px] select-none" />
          </div>
        </div>

        {/* D3 SVD Spectrum */}
        <div className="bg-slate-950 rounded-lg border border-slate-800 p-3.5 space-y-2" id="svd-spectrum-container">
          <div className="flex justify-between items-center text-[11px] font-mono text-slate-400 tabular-nums">
            <span>D3 Singular Value Decay Spectrum ({lossRate}% Loss)</span>
            <span className="text-emerald-400">Retained Modes: D = {bondDimension} / 16</span>
          </div>
          <svg ref={svdSvgRef} className="w-full h-auto max-h-[110px]" />
        </div>
      </div>
    </div>
  );
}
