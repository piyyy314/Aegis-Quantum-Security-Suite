/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from "react";
import * as d3 from "d3";
import {
  ShieldAlert,
  Clock,
  TrendingUp,
  Plus,
  Trash2,
  Download,
  Database,
  ShieldCheck,
  Sparkles,
  Check,
  RotateCcw,
} from "lucide-react";
import { HndlAsset } from "../types";

interface HndlMatrixProps {
  onSendToAiAuditor?: (promptText: string) => void;
}

export default function HndlMatrix({ onSendToAiAuditor }: HndlMatrixProps) {
  const currentYear = new Date().getFullYear();
  const idCounterRef = useRef(100);
  const timelineSvgRef = useRef<SVGSVGElement | null>(null);

  const [globalShelfLife, setGlobalShelfLife] = useState<number>(20); // X
  const [globalMigrationTime, setGlobalMigrationTime] = useState<number>(5); // Y
  const [crqcArrivalYears, setCrqcArrivalYears] = useState<number>(7); // Z

  const [assets, setAssets] = useState<HndlAsset[]>([
    {
      id: "hndl-1",
      name: "Diplomatic Cables & Defense Telemetry",
      category: "NATIONAL_SECURITY",
      currentCrypto: "RSA-4096 / ECC P-384",
      pqcTarget: "ML-KEM-1024 + ML-DSA-87",
      shelfLifeYears: 40,
      migrationYears: 6,
      dataVolumeGb: 1420,
      sensitivityLevel: "TOP_SECRET",
      migrated: false,
    },
    {
      id: "hndl-2",
      name: "Genomic Sequencing & Clinical Trial Data",
      category: "HEALTHCARE_GENOMICS",
      currentCrypto: "RSA-2048 / AES-128-CBC",
      pqcTarget: "ML-KEM-768 + AES-256-GCM",
      shelfLifeYears: 50,
      migrationYears: 4,
      dataVolumeGb: 8900,
      sensitivityLevel: "CRITICAL",
      migrated: false,
    },
    {
      id: "hndl-3",
      name: "Interbank SWIFT Settlement Records",
      category: "FINANCIAL",
      currentCrypto: "RSA-2048 / SHA-256",
      pqcTarget: "ML-DSA-65 (FIPS 204)",
      shelfLifeYears: 25,
      migrationYears: 5,
      dataVolumeGb: 3200,
      sensitivityLevel: "CRITICAL",
      migrated: false,
    },
    {
      id: "hndl-4",
      name: "Aerospace Propulsion CAD & Patent Secrets",
      category: "CORPORATE_IP",
      currentCrypto: "ECDSA P-256 / ECDH",
      pqcTarget: "FN-DSA-512 + ML-KEM-768",
      shelfLifeYears: 15,
      migrationYears: 3,
      dataVolumeGb: 650,
      sensitivityLevel: "RESTRICTED",
      migrated: false,
    },
    {
      id: "hndl-5",
      name: "External Gateway TLS Session Captures",
      category: "TLS_ARCHIVE",
      currentCrypto: "ECDHE-RSA-2048",
      pqcTarget: "X25519MLKEM768 Hybrid",
      shelfLifeYears: 10,
      migrationYears: 2,
      dataVolumeGb: 18500,
      sensitivityLevel: "CONFIDENTIAL",
      migrated: false,
    },
  ]);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newAssetName, setNewAssetName] = useState("");
  const [newAssetCategory, setNewAssetCategory] = useState<HndlAsset["category"]>("FINANCIAL");
  const [newAssetCrypto, setNewAssetCrypto] = useState("RSA-2048");
  const [newAssetTarget, setNewAssetTarget] = useState("ML-KEM-768");
  const [newAssetShelfLife, setNewAssetShelfLife] = useState(15);
  const [newAssetMigration, setNewAssetMigration] = useState(3);
  const [newAssetVolume, setNewAssetVolume] = useState(500);

  // Dynamically recompute Mosca breach window and status whenever crqcArrivalYears or assets change
  const evaluatedAssets = useMemo(() => {
    return assets.map((asset) => {
      const breachWindowYears = asset.migrated
        ? 0
        : asset.shelfLifeYears + asset.migrationYears - crqcArrivalYears;
      const status: "PROTECTED" | "EXPOSED" | "VULNERABLE" | "ON_TRACK" = asset.migrated
        ? "PROTECTED"
        : breachWindowYears > 10
        ? "EXPOSED"
        : breachWindowYears > 0
        ? "VULNERABLE"
        : "ON_TRACK";
      return {
        ...asset,
        breachWindowYears,
        status,
      };
    });
  }, [assets, crqcArrivalYears]);

  const moscaBreachWindow = globalShelfLife + globalMigrationTime - crqcArrivalYears;
  const isGlobalCompromised = moscaBreachWindow > 0;
  const crqcEstimatedCalendarYear = currentYear + crqcArrivalYears;

  const exposedArchiveGb = evaluatedAssets
    .filter((a) => a.breachWindowYears > 0)
    .reduce((sum, a) => sum + a.dataVolumeGb, 0);

  // D3 Mosca Exposure Horizontal Timeline Chart
  useEffect(() => {
    if (!timelineSvgRef.current || evaluatedAssets.length === 0) return;

    const svg = d3.select(timelineSvgRef.current);
    svg.selectAll("*").remove();

    const width = 760;
    const rowHeight = 36;
    const margin = { top: 24, right: 40, bottom: 28, left: 220 };
    const innerW = width - margin.left - margin.right;
    const innerH = evaluatedAssets.length * rowHeight;
    const height = innerH + margin.top + margin.bottom;

    const maxAssetHorizon = evaluatedAssets.reduce(
      (max, d) => Math.max(max, d.shelfLifeYears + d.migrationYears),
      60
    );
    const maxYears = Math.max(25, crqcArrivalYears + 5, maxAssetHorizon);

    const g = svg
      .attr("viewBox", `0 0 ${width} ${height}`)
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const xScale = d3.scaleLinear().domain([0, maxYears]).range([0, innerW]);
    const yScale = d3
      .scaleBand<string>()
      .domain(evaluatedAssets.map((d) => d.id))
      .range([0, innerH])
      .padding(0.32);

    // X Gridlines
    g.append("g")
      .call(d3.axisBottom(xScale).ticks(6).tickSize(innerH).tickFormat(() => ""))
      .selectAll("line")
      .attr("stroke", "#1e293b")
      .attr("stroke-dasharray", "2,2");

    // Bars: Migration (Y) + Shelf Life (X)
    evaluatedAssets.forEach((asset) => {
      const yPos = yScale(asset.id) || 0;
      const bh = yScale.bandwidth();

      // Label on left
      g.append("text")
        .attr("x", -10)
        .attr("y", yPos + bh / 2 + 4)
        .attr("text-anchor", "end")
        .attr("fill", asset.migrated ? "#34d399" : "#cbd5e1")
        .style("font-size", "10px")
        .style("font-family", "JetBrains Mono, monospace")
        .text(asset.name.length > 28 ? asset.name.slice(0, 27) + "…" : asset.name);

      // Y (Migration segment)
      g.append("rect")
        .attr("x", 0)
        .attr("y", yPos)
        .attr("width", Math.max(2, xScale(asset.migrationYears)))
        .attr("height", bh)
        .attr("rx", 2)
        .attr("fill", asset.migrated ? "#10b981" : "#a855f7");

      // X (Shelf-Life segment)
      g.append("rect")
        .attr("x", xScale(asset.migrationYears))
        .attr("y", yPos)
        .attr("width", Math.max(2, xScale(asset.shelfLifeYears)))
        .attr("height", bh)
        .attr("rx", 2)
        .attr(
          "fill",
          asset.migrated
            ? "#059669"
            : asset.breachWindowYears > 0
            ? "#f43f5e"
            : "#06b6d4"
        )
        .attr("fill-opacity", 0.78);

      // Year value label
      g.append("text")
        .attr("x", xScale(asset.migrationYears + asset.shelfLifeYears) + 6)
        .attr("y", yPos + bh / 2 + 3)
        .attr("fill", asset.migrated ? "#34d399" : asset.breachWindowYears > 0 ? "#fb7185" : "#22d3ee")
        .style("font-size", "9px")
        .style("font-family", "JetBrains Mono, monospace")
        .text(
          asset.migrated
            ? "Migrated"
            : `${asset.migrationYears + asset.shelfLifeYears}y`
        );
    });

    // Vertical Z (CRQC Arrival Horizon) Line
    g.append("line")
      .attr("x1", xScale(crqcArrivalYears))
      .attr("x2", xScale(crqcArrivalYears))
      .attr("y1", -10)
      .attr("y2", innerH)
      .attr("stroke", "#f59e0b")
      .attr("stroke-width", 2)
      .attr("stroke-dasharray", "5,3");

    g.append("text")
      .attr("x", xScale(crqcArrivalYears))
      .attr("y", -13)
      .attr("text-anchor", "middle")
      .attr("fill", "#fbbf24")
      .style("font-size", "10px")
      .style("font-weight", "bold")
      .style("font-family", "JetBrains Mono, monospace")
      .text(`Q-Day Z=${crqcArrivalYears}y (${crqcEstimatedCalendarYear})`);

    g.append("g")
      .attr("transform", `translate(0,${innerH})`)
      .call(d3.axisBottom(xScale).ticks(6).tickFormat((d) => `+${d}y`))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "9px")
      .style("font-family", "JetBrains Mono, monospace");

    g.selectAll(".domain").attr("stroke", "#334155");
    g.selectAll(".tick line").attr("stroke", "#334155");
  }, [evaluatedAssets, crqcArrivalYears, crqcEstimatedCalendarYear]);

  const handleAddAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssetName.trim()) return;
    idCounterRef.current += 1;

    const newObj: HndlAsset = {
      id: `hndl-${idCounterRef.current}`,
      name: newAssetName.trim(),
      category: newAssetCategory,
      currentCrypto: newAssetCrypto,
      pqcTarget: newAssetTarget,
      shelfLifeYears: newAssetShelfLife,
      migrationYears: newAssetMigration,
      dataVolumeGb: newAssetVolume,
      sensitivityLevel: "CRITICAL",
      migrated: false,
    };

    setAssets((prev) => [newObj, ...prev]);
    setIsAddModalOpen(false);
    setNewAssetName("");
  };

  const handleToggleMigrated = (id: string) => {
    setAssets((prev) =>
      prev.map((a) => (a.id === id ? { ...a, migrated: !a.migrated } : a))
    );
  };

  const handleDeleteAsset = (id: string) => {
    setAssets((prev) => prev.filter((a) => a.id !== id));
  };

  const handleDownloadReport = () => {
    const report = {
      title: "Aegis Post-Quantum HNDL Threat Assessment",
      timestamp: new Date().toISOString(),
      evaluationFramework: "Mosca's Theorem: X (Shelf-life) + Y (Migration Time) > Z (CRQC Arrival)",
      crqcArrivalYears,
      crqcEstimatedYear: crqcEstimatedCalendarYear,
      totalAssetsAnalyzed: evaluatedAssets.length,
      exposedAssetsCount: evaluatedAssets.filter((a) => a.breachWindowYears > 0).length,
      exposedArchiveGb,
      assets: evaluatedAssets,
    };

    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aegis-hndl-matrix-${currentYear}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6" id="hndl-matrix-module">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-xl bg-slate-900/50 border border-slate-800">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-amber-950/70 border border-amber-500/30 text-amber-400 shrink-0">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white tracking-tight font-display">
              Harvest Now, Decrypt Later (HNDL) Threat Radar
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 max-w-2xl">
              Model Mosca's Theorem (X + Y &gt; Z) across encrypted repositories. Adjust the Q-Day horizon below to inspect retroactive decryption windows.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {onSendToAiAuditor && (
            <button
              onClick={() =>
                onSendToAiAuditor(
                  `Evaluate our HNDL exposure at CRQC horizon Z=${crqcArrivalYears} years (${crqcEstimatedCalendarYear}). Currently ${evaluatedAssets.filter((a) => a.breachWindowYears > 0).length} repositories totaling ${exposedArchiveGb.toLocaleString()} GB exceed the safe window. Prioritize migration sequence.`
                )
              }
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-semibold text-xs font-mono whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Prioritize</span>
            </button>
          )}
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono border border-slate-700 whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-cyan-400" />
            <span>Add Repository</span>
          </button>
          <button
            onClick={handleDownloadReport}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 font-semibold text-xs font-mono whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Audit</span>
          </button>
        </div>
      </div>

      {/* Mosca's Equation Interactive Simulator */}
      <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-amber-400" />
            <h3 className="text-xs font-semibold text-white font-mono">
              Mosca's Theorem Vulnerability Engine (X + Y &gt; Z)
            </h3>
          </div>
          <div className="text-xs font-mono text-slate-400 tabular-nums">
            Estimated Q-Day: <span className="text-amber-400 font-semibold">{crqcEstimatedCalendarYear}</span> ({crqcArrivalYears} yrs)
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="p-4 rounded-lg bg-slate-950/60 border border-slate-800 space-y-2">
            <div className="flex justify-between items-center text-xs font-mono">
              <span className="text-slate-400">X = Confidentiality Shelf-Life</span>
              <span className="text-cyan-400 font-bold tabular-nums">{globalShelfLife} yrs</span>
            </div>
            <input
              type="range"
              min="5"
              max="50"
              step="5"
              value={globalShelfLife}
              onChange={(e) => setGlobalShelfLife(Number(e.target.value))}
              className="w-full accent-cyan-400 h-1.5 bg-slate-800 rounded cursor-pointer"
            />
            <p className="text-[11px] text-slate-500">Required secrecy lifetime for baseline scenario.</p>
          </div>

          <div className="p-4 rounded-lg bg-slate-950/60 border border-slate-800 space-y-2">
            <div className="flex justify-between items-center text-xs font-mono">
              <span className="text-slate-400">Y = PQC Migration Lead Time</span>
              <span className="text-purple-400 font-bold tabular-nums">{globalMigrationTime} yrs</span>
            </div>
            <input
              type="range"
              min="1"
              max="15"
              step="1"
              value={globalMigrationTime}
              onChange={(e) => setGlobalMigrationTime(Number(e.target.value))}
              className="w-full accent-purple-400 h-1.5 bg-slate-800 rounded cursor-pointer"
            />
            <p className="text-[11px] text-slate-500">Duration to inventory and replace classical PKI.</p>
          </div>

          <div className="p-4 rounded-lg bg-slate-950/60 border border-slate-800 space-y-2">
            <div className="flex justify-between items-center text-xs font-mono">
              <span className="text-slate-400">Z = CRQC Arrival Horizon</span>
              <span className="text-amber-400 font-bold tabular-nums">{crqcArrivalYears} yrs</span>
            </div>
            <input
              type="range"
              min="3"
              max="25"
              step="1"
              value={crqcArrivalYears}
              onChange={(e) => setCrqcArrivalYears(Number(e.target.value))}
              className="w-full accent-amber-400 h-1.5 bg-slate-800 rounded cursor-pointer"
            />
            <p className="text-[11px] text-slate-500">Updates all repository breach windows live below.</p>
          </div>
        </div>

        <div
          className={`p-4 rounded-lg border text-xs flex flex-col sm:flex-row items-center justify-between gap-4 ${
            isGlobalCompromised
              ? "bg-rose-950/30 border-rose-500/40 text-rose-200"
              : "bg-emerald-950/20 border-emerald-500/30 text-emerald-200"
          }`}
        >
          <div className="flex items-start gap-3">
            {isGlobalCompromised ? (
              <ShieldAlert className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-bold text-sm font-mono tabular-nums">
                {isGlobalCompromised
                  ? `CRITICAL EXPOSURE: X + Y (${globalShelfLife + globalMigrationTime} yrs) > Z (${crqcArrivalYears} yrs)`
                  : `SAFE WINDOW: X + Y (${globalShelfLife + globalMigrationTime} yrs) ≤ Z (${crqcArrivalYears} yrs)`}
              </div>
              <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
                {isGlobalCompromised
                  ? `Adversaries archiving ciphertext today gain a ${moscaBreachWindow}-year decryption window before confidentiality obligations expire.`
                  : `Migration completes ahead of CRQC arrival with zero retroactive breach window.`}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0 font-mono tabular-nums">
            <span className="text-[11px] text-slate-400 block">Breach Window</span>
            <span className={`text-2xl font-bold ${isGlobalCompromised ? "text-rose-400" : "text-emerald-400"}`}>
              {isGlobalCompromised ? `+${moscaBreachWindow} yrs` : "0 yrs"}
            </span>
          </div>
        </div>
      </div>

      {/* D3 Mosca Exposure Timeline Chart */}
      <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <h3 className="text-xs font-semibold text-white font-mono">
            Repository Exposure Timeline vs Q-Day Horizon (Z = {crqcArrivalYears} yrs)
          </h3>
          <div className="flex items-center gap-4 text-[11px] font-mono text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-purple-500" /> Migration (Y)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Exposed Shelf-Life (X)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Migrated / Safe
            </span>
          </div>
        </div>
        <div className="bg-slate-950 rounded-lg border border-slate-800 p-3 overflow-x-auto">
          <svg ref={timelineSvgRef} className="w-full h-auto min-w-[540px]" />
        </div>
      </div>

      {/* Asset Inventory Table */}
      <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-cyan-400" />
            <h3 className="text-xs font-semibold text-white font-mono">
              Classified Asset Exposure Register ({evaluatedAssets.length} Repositories)
            </h3>
          </div>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            Exposed Volume: <strong className="text-rose-400">{exposedArchiveGb.toLocaleString()} GB</strong> /{" "}
            {evaluatedAssets.reduce((sum, a) => sum + a.dataVolumeGb, 0).toLocaleString()} GB
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                <th className="py-2.5 px-3">Repository</th>
                <th className="py-2.5 px-3">Current Crypto</th>
                <th className="py-2.5 px-3">PQC Target</th>
                <th className="py-2.5 px-3 text-right">X (Shelf)</th>
                <th className="py-2.5 px-3 text-right">Y (Migr)</th>
                <th className="py-2.5 px-3 text-right">Window</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {evaluatedAssets.map((asset) => (
                <tr key={asset.id} className="hover:bg-slate-900/50 transition-colors">
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-100 font-sans">{asset.name}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {asset.category.replace("_", " ")} · {asset.dataVolumeGb.toLocaleString()} GB
                    </div>
                  </td>
                  <td className="py-3 px-3 text-rose-300">{asset.currentCrypto}</td>
                  <td className="py-3 px-3 text-cyan-300">{asset.pqcTarget}</td>
                  <td className="py-3 px-3 text-right text-slate-300">{asset.shelfLifeYears}y</td>
                  <td className="py-3 px-3 text-right text-slate-300">{asset.migrationYears}y</td>
                  <td className="py-3 px-3 text-right font-semibold">
                    <span className={asset.breachWindowYears > 0 ? "text-rose-400" : "text-emerald-400"}>
                      {asset.breachWindowYears > 0 ? `+${asset.breachWindowYears}y` : "0y"}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${
                        asset.status === "PROTECTED"
                          ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                          : asset.status === "EXPOSED"
                          ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                          : asset.status === "VULNERABLE"
                          ? "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                          : "bg-cyan-500/15 text-cyan-400 border border-cyan-500/30"
                      }`}
                    >
                      {asset.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => handleToggleMigrated(asset.id)}
                        className={`px-2 py-1 rounded text-[11px] border transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                          asset.migrated
                            ? "bg-slate-800 text-slate-300 border-slate-700 hover:text-white"
                            : "bg-emerald-950/60 text-emerald-300 border-emerald-600/40 hover:bg-emerald-900/60"
                        }`}
                      >
                        {asset.migrated ? <RotateCcw className="h-3 w-3" /> : <Check className="h-3 w-3" />}
                        <span>{asset.migrated ? "Revert" : "Migrate"}</span>
                      </button>
                      <button
                        onClick={() => handleDeleteAsset(asset.id)}
                        className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                        title="Remove Repository"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Asset Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-[#0b1329] border border-slate-700 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-sm font-semibold text-white font-display">Register Encrypted Repository</h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                ✕
              </button>
            </div>

            <form onSubmit={handleAddAsset} className="space-y-3 text-xs font-mono">
              <div>
                <label className="text-slate-400 block mb-1">Repository Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Core Customer PII Vault"
                  value={newAssetName}
                  onChange={(e) => setNewAssetName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white focus:border-cyan-500 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Category</label>
                  <select
                    value={newAssetCategory}
                    onChange={(e) => setNewAssetCategory(e.target.value as HndlAsset["category"])}
                    className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-2 text-white outline-none"
                  >
                    <option value="NATIONAL_SECURITY">National Security</option>
                    <option value="FINANCIAL">Financial</option>
                    <option value="HEALTHCARE_GENOMICS">Healthcare / Genomics</option>
                    <option value="CORPORATE_IP">Corporate IP</option>
                    <option value="TLS_ARCHIVE">TLS Archive</option>
                    <option value="INFRASTRUCTURE">Infrastructure</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Archive Size (GB)</label>
                  <input
                    type="number"
                    min="1"
                    value={newAssetVolume}
                    onChange={(e) => setNewAssetVolume(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Current Crypto</label>
                  <select
                    value={newAssetCrypto}
                    onChange={(e) => setNewAssetCrypto(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-2 text-white outline-none"
                  >
                    <option value="RSA-2048">RSA-2048</option>
                    <option value="RSA-4096">RSA-4096</option>
                    <option value="ECDSA P-256">ECDSA P-256</option>
                    <option value="ECC P-384">ECC P-384</option>
                    <option value="AES-128-CBC">AES-128-CBC</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">PQC Replacement</label>
                  <select
                    value={newAssetTarget}
                    onChange={(e) => setNewAssetTarget(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-2 text-white outline-none"
                  >
                    <option value="ML-KEM-768">ML-KEM-768</option>
                    <option value="ML-KEM-1024">ML-KEM-1024</option>
                    <option value="ML-DSA-65">ML-DSA-65</option>
                    <option value="FN-DSA-512">FN-DSA-512</option>
                    <option value="SLH-DSA-128f">SLH-DSA-128f</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Shelf Life (Years)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={newAssetShelfLife}
                    onChange={(e) => setNewAssetShelfLife(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Migration Time (Years)</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={newAssetMigration}
                    onChange={(e) => setNewAssetMigration(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3 py-1.5 rounded bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-semibold cursor-pointer"
                >
                  Add Asset
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
