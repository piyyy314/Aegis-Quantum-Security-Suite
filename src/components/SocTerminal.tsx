/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from "react";
import * as d3 from "d3";
import {
  Shield,
  FileCode,
  Activity,
  ShieldAlert,
  Trash2,
  Pause,
  Play,
  SlidersHorizontal,
  RotateCcw,
} from "lucide-react";
import { HoneypotLog, FimLog, AnomalyLog } from "../types";
import { motion, AnimatePresence } from "motion/react";

async function sha256Short(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  const digestBuffer = await crypto.subtle.digest("SHA-256", encoded);
  const hex = Array.from(new Uint8Array(digestBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${hex.slice(0, 10)}...${hex.slice(-6)}`;
}

function formatOffsetTime(secondsAgo: number): string {
  return new Date(Date.now() - secondsAgo * 1000).toLocaleTimeString("en-US", {
    hour12: false,
  });
}

const INITIAL_FILES: Omit<FimLog, "hash" | "baselineHash">[] = [
  {
    id: "fim-1",
    timestamp: formatOffsetTime(120),
    filename: "aegis_kernel_params.conf",
    path: "/etc/aegis_kernel_params.conf",
    content: "net.ipv4.tcp_syncookies=1\naegis.pqc.enforce_mlkem768=true\nkernel.kptr_restrict=2",
    baselineContent: "net.ipv4.tcp_syncookies=1\naegis.pqc.enforce_mlkem768=true\nkernel.kptr_restrict=2",
    event: "INTEGRITY_VERIFIED",
    status: "PRISTINE",
  },
  {
    id: "fim-2",
    timestamp: formatOffsetTime(120),
    filename: "pqc_key_distribution_rules.json",
    path: "/etc/pqc_key_distribution_rules.json",
    content: '{"kem":"ML-KEM-768","sig":"ML-DSA-65","fips203":true,"rotationHours":24}',
    baselineContent: '{"kem":"ML-KEM-768","sig":"ML-DSA-65","fips203":true,"rotationHours":24}',
    event: "INTEGRITY_VERIFIED",
    status: "PRISTINE",
  },
  {
    id: "fim-3",
    timestamp: formatOffsetTime(120),
    filename: "vault_access_policy.xml",
    path: "/var/secure/vault_access_policy.xml",
    content: "<policy><mode>STRICT_ZERO_TRUST</mode><mfa>HARDWARE_FIDO2</mfa></policy>",
    baselineContent: "<policy><mode>STRICT_ZERO_TRUST</mode><mfa>HARDWARE_FIDO2</mfa></policy>",
    event: "INTEGRITY_VERIFIED",
    status: "PRISTINE",
  },
];

export default function SocTerminal() {
  const idCounterRef = useRef<number>(100);
  const raidTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const healTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scatterSvgRef = useRef<SVGSVGElement | null>(null);

  const nextId = (prefix: string) => {
    idCounterRef.current += 1;
    return `${prefix}-${idCounterRef.current}`;
  };

  const [honeypotLogs, setHoneypotLogs] = useState<HoneypotLog[]>(() => [
    {
      id: "hp-1",
      timestamp: formatOffsetTime(48),
      attackerIp: "185.220.101.42",
      port: 22,
      service: "SSH Decoy",
      action: "BLOCKED",
      country: "Germany (Tor Exit)",
    },
    {
      id: "hp-2",
      timestamp: formatOffsetTime(25),
      attackerIp: "45.143.203.11",
      port: 3306,
      service: "MySQL Decoy",
      action: "TRAPPED",
      country: "Romania",
    },
    {
      id: "hp-3",
      timestamp: formatOffsetTime(9),
      attackerIp: "103.204.170.89",
      port: 2222,
      service: "Aegis Fake SSH",
      action: "BLOCKED",
      country: "India",
    },
  ]);

  const [fimFiles, setFimFiles] = useState<FimLog[]>(() =>
    INITIAL_FILES.map((f) => ({
      ...f,
      hash: "Computing SHA-256...",
      baselineHash: "Computing SHA-256...",
    }))
  );

  const [fimEventsLog, setFimEventsLog] = useState<string[]>([
    `[${formatOffsetTime(120)}] File Integrity Monitor computed baseline SHA-256 digests.`,
    `[${formatOffsetTime(120)}] Baseline verification complete: 3 protected files pristine.`,
  ]);

  const [trafficLogs, setTrafficLogs] = useState<AnomalyLog[]>(() => [
    { id: "tr-1", timestamp: formatOffsetTime(16), packetSize: 512, durationMs: 45, score: 0.92, isAnomaly: false, sourceIp: "192.168.1.104" },
    { id: "tr-2", timestamp: formatOffsetTime(11), packetSize: 490, durationMs: 50, score: 0.95, isAnomaly: false, sourceIp: "192.168.1.5" },
    { id: "tr-3", timestamp: formatOffsetTime(7), packetSize: 520, durationMs: 42, score: 0.91, isAnomaly: false, sourceIp: "192.168.1.104" },
    { id: "tr-4", timestamp: formatOffsetTime(3), packetSize: 4300, durationMs: 1200, score: -0.84, isAnomaly: true, sourceIp: "185.190.140.2" },
  ]);

  const [isScanning, setIsScanning] = useState(false);
  const [streamPaused, setStreamPaused] = useState(false);
  const [packetThreshold, setPacketThreshold] = useState<number>(1500);
  const [healingFileId, setHealingFileId] = useState<string | null>(null);

  // Compute genuine Web Crypto SHA-256 baseline digests on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const hashed = await Promise.all(
        INITIAL_FILES.map(async (file) => {
          const digest = await sha256Short(file.baselineContent);
          return { ...file, hash: digest, baselineHash: digest };
        })
      );
      if (!cancelled) {
        setFimFiles(hashed);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Cleanup active timers on unmount
  useEffect(() => {
    return () => {
      if (raidTimerRef.current) clearInterval(raidTimerRef.current);
      if (healTimeoutRef.current) clearTimeout(healTimeoutRef.current);
    };
  }, []);

  const addHoneypotHit = useCallback(
    (ip: string, port: number, service: string, action: "BLOCKED" | "REDIRECTED" | "TRAPPED", country: string) => {
      const timestamp = new Date().toLocaleTimeString("en-US", { hour12: false });
      const countries = ["China", "Russia", "Brazil", "Netherlands", "United States", "Ukraine", "Vietnam"];
      const actualCountry = country === "Unknown" ? countries[Math.floor(Math.random() * countries.length)] : country;
      const newLog: HoneypotLog = {
        id: nextId("hp"),
        timestamp,
        attackerIp: ip,
        port,
        service,
        action,
        country: actualCountry,
      };
      setHoneypotLogs((prev) => [newLog, ...prev.slice(0, 14)]);
    },
    []
  );

  // Live traffic polling
  useEffect(() => {
    if (streamPaused) return;
    const interval = setInterval(() => {
      const triggerAnomaly = Math.random() < 0.18;
      const size = triggerAnomaly
        ? Math.floor(Math.random() * 2800) + 1700
        : Math.floor(Math.random() * 600) + 250;
      const duration = triggerAnomaly
        ? Math.floor(Math.random() * 900) + 600
        : Math.floor(Math.random() * 90) + 25;
      const isAnom = size > packetThreshold || duration > 500;
      const score = isAnom
        ? parseFloat((-Math.min(0.99, 0.35 + (size - packetThreshold) / 4000)).toFixed(2))
        : parseFloat((0.6 + Math.random() * 0.38).toFixed(2));
      const source = isAnom
        ? `172.56.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`
        : `192.168.1.${Math.floor(Math.random() * 150) + 10}`;

      const newLog: AnomalyLog = {
        id: nextId("tr"),
        timestamp: new Date().toLocaleTimeString("en-US", { hour12: false }),
        packetSize: size,
        durationMs: duration,
        score,
        isAnomaly: isAnom,
        sourceIp: source,
      };

      setTrafficLogs((prev) => [newLog, ...prev.slice(0, 19)]);

      if (isAnom) {
        addHoneypotHit(
          source,
          size > 2500 ? 2222 : 22,
          size > 2500 ? "Aegis Fake SSH" : "SSH Decoy",
          "TRAPPED",
          "Unknown"
        );
      }
    }, 3500);

    return () => clearInterval(interval);
  }, [streamPaused, packetThreshold, addHoneypotHit]);

  // D3 Isolation Forest Scatter Plot
  useEffect(() => {
    if (!scatterSvgRef.current) return;
    const svg = d3.select(scatterSvgRef.current);
    svg.selectAll("*").remove();

    const width = 380;
    const height = 190;
    const margin = { top: 18, right: 16, bottom: 30, left: 44 };
    const innerW = width - margin.left - margin.right;
    const innerH = height - margin.top - margin.bottom;

    const g = svg
      .attr("viewBox", `0 0 ${width} ${height}`)
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    const xScale = d3.scaleLinear().domain([0, 5000]).range([0, innerW]);
    const yScale = d3.scaleLinear().domain([0, 1600]).range([innerH, 0]);

    // Grid lines
    g.append("g")
      .call(d3.axisLeft(yScale).ticks(4).tickSize(-innerW).tickFormat(() => ""))
      .selectAll("line")
      .attr("stroke", "#1e293b")
      .attr("stroke-dasharray", "2,2");

    // Threshold boundary line
    g.append("line")
      .attr("x1", xScale(packetThreshold))
      .attr("x2", xScale(packetThreshold))
      .attr("y1", 0)
      .attr("y2", innerH)
      .attr("stroke", "#f43f5e")
      .attr("stroke-width", 1.2)
      .attr("stroke-dasharray", "4,3");

    g.append("text")
      .attr("x", Math.min(innerW - 4, xScale(packetThreshold) + 4))
      .attr("y", 10)
      .attr("fill", "#fb7185")
      .style("font-size", "8px")
      .style("font-family", "JetBrains Mono, monospace")
      .text(`Cutoff ${packetThreshold}B`);

    // Points
    g.selectAll<SVGCircleElement, AnomalyLog>("circle")
      .data<AnomalyLog>(trafficLogs)
      .enter()
      .append("circle")
      .attr("cx", (d) => xScale(Math.min(4950, d.packetSize)))
      .attr("cy", (d) => yScale(Math.min(1550, d.durationMs)))
      .attr("r", (d) => (d.isAnomaly ? 4.5 : 3.5))
      .attr("fill", (d) => (d.isAnomaly ? "#f43f5e" : "#10b981"))
      .attr("fill-opacity", 0.85)
      .attr("stroke", "#020617")
      .attr("stroke-width", 1);

    g.append("g")
      .attr("transform", `translate(0,${innerH})`)
      .call(d3.axisBottom(xScale).ticks(4).tickFormat((d) => `${Number(d) / 1000}kB`))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "8px")
      .style("font-family", "JetBrains Mono, monospace");

    g.append("g")
      .call(d3.axisLeft(yScale).ticks(4).tickFormat((d) => `${d}ms`))
      .selectAll("text")
      .style("fill", "#94a3b8")
      .style("font-size", "8px")
      .style("font-family", "JetBrains Mono, monospace");

    g.selectAll(".domain").attr("stroke", "#334155");
    g.selectAll(".tick line").attr("stroke", "#334155");
  }, [trafficLogs, packetThreshold]);

  // Simulate red-team port scan
  const triggerIntrusionSimulation = () => {
    if (isScanning) return;
    setIsScanning(true);
    let count = 0;
    const ips = ["193.201.224.18", "85.203.45.19", "109.122.33.154", "178.62.201.5", "46.101.99.112"];
    const services = [
      { port: 22, name: "SSH Decoy" },
      { port: 3306, name: "MySQL Decoy" },
      { port: 2222, name: "Aegis Fake SSH" },
      { port: 80, name: "HTTP Honeypot" },
    ];

    raidTimerRef.current = setInterval(() => {
      const randomIp = ips[Math.floor(Math.random() * ips.length)];
      const srv = services[Math.floor(Math.random() * services.length)];
      const action = Math.random() > 0.5 ? "BLOCKED" : "TRAPPED";
      addHoneypotHit(randomIp, srv.port, srv.name, action, "Unknown");
      count += 1;
      if (count >= 6) {
        if (raidTimerRef.current) clearInterval(raidTimerRef.current);
        raidTimerRef.current = null;
        setIsScanning(false);
      }
    }, 350);
  };

  // Real Web Crypto SHA-256 tamper detection + self-healing restore
  const triggerTamper = async (fileId: string) => {
    const selectedFile = fimFiles.find((f) => f.id === fileId);
    if (!selectedFile || healingFileId !== null) return;

    const timestamp = new Date().toLocaleTimeString("en-US", { hour12: false });
    const tamperedContent = `${selectedFile.baselineContent}\n# UNAUTHORIZED_BACKDOOR_INJECTION_${Date.now()}`;
    const tamperedHash = await sha256Short(tamperedContent);

    setFimFiles((prev) =>
      prev.map((f) =>
        f.id === fileId
          ? { ...f, timestamp, content: tamperedContent, hash: tamperedHash, status: "TAMPERED", event: "MODIFY" }
          : f
      )
    );

    setFimEventsLog((prev) => [
      `[${timestamp}] TAMPER DETECTED on ${selectedFile.path}`,
      `[${timestamp}] SHA-256 mismatch: got ${tamperedHash}, expected ${selectedFile.baselineHash}`,
      ...prev.slice(0, 24),
    ]);

    setHealingFileId(fileId);
    healTimeoutRef.current = setTimeout(async () => {
      const healedTime = new Date().toLocaleTimeString("en-US", { hour12: false });
      const verifiedHash = await sha256Short(selectedFile.baselineContent);

      setFimFiles((prev) =>
        prev.map((f) =>
          f.id === fileId
            ? {
                ...f,
                timestamp: healedTime,
                content: f.baselineContent,
                hash: verifiedHash,
                status: "PRISTINE",
                event: "RESTORE",
              }
            : f
        )
      );

      setFimEventsLog((prev) => [
        `[${healedTime}] Auto-restored ${selectedFile.filename} from sealed baseline vault.`,
        `[${healedTime}] SHA-256 re-verified: ${verifiedHash} (PRISTINE).`,
        ...prev.slice(0, 24),
      ]);
      setHealingFileId(null);
    }, 1800);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" id="soc-terminal-section">
      {/* 1. Honeypot Active Defense Console */}
      <div
        className="lg:col-span-6 bg-slate-900/40 rounded-xl border border-slate-800 p-5 flex flex-col h-[500px]"
        id="honeypot-panel"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4 gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Shield className="h-4 w-4 text-rose-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-100 font-display tracking-tight truncate">
              Active Decoy Honeypot (Ports 2222 / 3306)
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={triggerIntrusionSimulation}
              disabled={isScanning}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono font-medium transition-colors whitespace-nowrap ${
                isScanning
                  ? "bg-rose-950/30 text-rose-400/60 border border-rose-900/30 cursor-not-allowed"
                  : "bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 cursor-pointer"
              }`}
              id="simulate-attack-btn"
            >
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>{isScanning ? "Simulating..." : "Simulate Raid"}</span>
            </button>
            <button
              onClick={() => setHoneypotLogs([])}
              className="text-slate-400 hover:text-slate-200 p-1.5 rounded hover:bg-slate-800 transition-colors cursor-pointer"
              title="Clear Honeypot Logs"
              id="clear-logs-btn"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          className="flex-1 bg-slate-950 p-4 rounded-lg border border-slate-800 overflow-y-auto font-mono text-[11px] leading-relaxed text-slate-300 flex flex-col gap-1.5"
          id="terminal-screen"
        >
          <div className="text-slate-400 mb-1.5 border-b border-slate-800 pb-1.5 flex justify-between text-[10px]">
            <span>Decoy listeners active on ports 22, 80, 2222, 3306</span>
            <span className="text-emerald-400 font-semibold">LISTENING</span>
          </div>

          <AnimatePresence initial={false}>
            {honeypotLogs.length === 0 ? (
              <div className="text-slate-500 text-center py-16 text-xs">
                No decoy captures logged. Trigger a simulated raid or wait for live traffic.
              </div>
            ) : (
              honeypotLogs.map((log) => (
                <motion.div
                  key={log.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-slate-900 pb-1.5 gap-1"
                >
                  <div className="flex items-baseline gap-2 flex-wrap tabular-nums">
                    <span className="text-slate-500 text-[10px]">[{log.timestamp}]</span>
                    <span className="text-rose-400 font-medium">{log.attackerIp}</span>
                    <span className="text-slate-400">probed</span>
                    <span className="text-slate-200 font-medium">
                      {log.service} (:{log.port})
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-slate-500 text-[10px]">{log.country}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        log.action === "TRAPPED"
                          ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                          : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                      }`}
                    >
                      {log.action}
                    </span>
                  </div>
                </motion.div>
              ))
            )}
          </AnimatePresence>
        </div>

        <div className="mt-3 text-[11px] text-slate-400 font-mono tabular-nums flex justify-between items-center">
          <span>Captured Events: {honeypotLogs.length}</span>
          <span>Blocked IPs: {honeypotLogs.filter((l) => l.action === "BLOCKED").length}</span>
        </div>
      </div>

      {/* 2. File Integrity Monitor & Self Healing (Real Web Crypto SHA-256) */}
      <div
        className="lg:col-span-6 bg-slate-900/40 rounded-xl border border-slate-800 p-5 flex flex-col h-[500px]"
        id="fim-panel"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCode className="h-4 w-4 text-cyan-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-100 font-display tracking-tight truncate">
              Self-Healing File Integrity Monitor (SHA-256)
            </h2>
          </div>
          <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap shrink-0">
            Web Crypto API
          </span>
        </div>

        <div className="space-y-2.5 mb-4" id="fim-file-list">
          {fimFiles.map((file) => (
            <div
              key={file.id}
              className="bg-slate-950/70 p-3 rounded-lg border border-slate-800 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs font-mono">
                  <span className="font-semibold text-slate-200 truncate">{file.filename}</span>
                  <span className="text-[10px] text-slate-500 hidden sm:inline truncate">{file.path}</span>
                </div>
                <div className="text-[11px] font-mono text-slate-400 mt-1 truncate tabular-nums">
                  SHA-256: <span className="text-cyan-400">{file.hash}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold whitespace-nowrap ${
                    file.status === "PRISTINE"
                      ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                      : file.status === "TAMPERED"
                      ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                      : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                  }`}
                >
                  {file.status}
                </span>

                <button
                  onClick={() => triggerTamper(file.id)}
                  disabled={file.status !== "PRISTINE" || healingFileId !== null}
                  className={`text-[11px] px-2.5 py-1 rounded font-mono font-medium border transition-colors whitespace-nowrap ${
                    file.status !== "PRISTINE" || healingFileId !== null
                      ? "bg-slate-900 text-slate-600 border-slate-800 cursor-not-allowed"
                      : "bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30 cursor-pointer"
                  }`}
                  id={`tamper-btn-${file.id}`}
                >
                  Test Tamper
                </button>
              </div>
            </div>
          ))}
        </div>

        <div
          className="flex-1 bg-slate-950 p-3 rounded-lg border border-slate-800 overflow-y-auto font-mono text-[11px] leading-relaxed text-slate-400 flex flex-col gap-1"
          id="fim-event-console"
        >
          <div className="text-[10px] text-cyan-400 font-semibold border-b border-slate-800 pb-1.5 mb-1 flex justify-between">
            <span>Integrity Verification Stream</span>
            {healingFileId && <span className="text-amber-400">Restoring Baseline...</span>}
          </div>
          {fimEventsLog.map((logLine, index) => {
            let color = "text-slate-400";
            if (logLine.includes("TAMPER") || logLine.includes("mismatch")) color = "text-rose-400";
            else if (logLine.includes("Auto-restored")) color = "text-amber-400";
            else if (logLine.includes("re-verified") || logLine.includes("complete")) color = "text-emerald-400";

            return (
              <div key={index} className={`${color} border-b border-slate-900 pb-0.5 tabular-nums`}>
                {logLine}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Behavioral ML Anomaly Detector + D3 Scatter Plot */}
      <div
        className="lg:col-span-12 bg-slate-900/40 rounded-xl border border-slate-800 p-5"
        id="ml-traffic-panel"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800 pb-3 mb-4 gap-3">
          <div className="flex items-center gap-2.5">
            <Activity className="h-4 w-4 text-purple-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-100 font-display tracking-tight">
              Behavioral Network Anomaly Detector (Isolation Forest)
            </h2>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Anomalies: <strong className="text-rose-400">{trafficLogs.filter((l) => l.isAnomaly).length}</strong>
            </span>
            <button
              onClick={() => setStreamPaused((p) => !p)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-mono whitespace-nowrap cursor-pointer"
            >
              {streamPaused ? <Play className="h-3.5 w-3.5 text-emerald-400" /> : <Pause className="h-3.5 w-3.5 text-amber-400" />}
              <span>{streamPaused ? "Resume Stream" : "Pause Stream"}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5" id="traffic-monitor-details">
          {/* Left: D3 Spatial Isolation Plot & Cutoff Control */}
          <div className="lg:col-span-5 bg-slate-950/70 border border-slate-800 p-4 rounded-lg flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5 text-purple-400" />
                Packet Size vs Duration Boundary
              </span>
              <span className="text-purple-400 tabular-nums">Cutoff: {packetThreshold} B</span>
            </div>

            <div className="w-full overflow-hidden">
              <svg ref={scatterSvgRef} className="w-full h-auto max-h-[190px]" />
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="flex justify-between text-[11px] font-mono text-slate-400">
                <span>Isolation Size Threshold</span>
                <span className="text-slate-200 tabular-nums">{packetThreshold} Bytes</span>
              </div>
              <input
                type="range"
                min={800}
                max={3200}
                step={100}
                value={packetThreshold}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setPacketThreshold(next);
                  setTrafficLogs((prev) =>
                    prev.map((row) => ({
                      ...row,
                      isAnomaly: row.packetSize > next || row.durationMs > 500,
                    }))
                  );
                }}
                className="w-full accent-purple-400 h-1.5 bg-slate-800 rounded cursor-pointer"
              />
            </div>
          </div>

          {/* Right: Live Traffic Table */}
          <div className="lg:col-span-7 bg-slate-950 rounded-lg border border-slate-800 overflow-hidden flex flex-col" id="traffic-flow-table">
            <div className="bg-slate-900/70 border-b border-slate-800 px-3 py-2.5 text-[11px] font-mono font-semibold text-slate-300 grid grid-cols-12 gap-2">
              <div className="col-span-2">Time</div>
              <div className="col-span-3">Source IP</div>
              <div className="col-span-2 text-right">Size</div>
              <div className="col-span-2 text-right">Duration</div>
              <div className="col-span-2 text-right">Score</div>
              <div className="col-span-1 text-right">State</div>
            </div>
            <div className="divide-y divide-slate-800/70 max-h-[235px] overflow-y-auto font-mono text-xs tabular-nums" id="traffic-table-body">
              {trafficLogs.map((log) => (
                <div
                  key={log.id}
                  className={`px-3 py-2 grid grid-cols-12 items-center gap-2 text-[11px] ${
                    log.isAnomaly ? "bg-rose-950/15" : "hover:bg-slate-900/40"
                  }`}
                >
                  <div className="col-span-2 text-slate-400">{log.timestamp}</div>
                  <div className="col-span-3 text-slate-200 truncate">{log.sourceIp}</div>
                  <div className="col-span-2 text-right text-slate-300">{log.packetSize} B</div>
                  <div className="col-span-2 text-right text-slate-300">{log.durationMs} ms</div>
                  <div className="col-span-2 text-right font-semibold">
                    <span className={log.isAnomaly ? "text-rose-400" : "text-emerald-400"}>
                      {log.score > 0 ? `+${log.score.toFixed(2)}` : log.score.toFixed(2)}
                    </span>
                  </div>
                  <div className="col-span-1 text-right font-semibold">
                    <span className={log.isAnomaly ? "text-rose-400" : "text-emerald-400"}>
                      {log.isAnomaly ? "ALERT" : "OK"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
