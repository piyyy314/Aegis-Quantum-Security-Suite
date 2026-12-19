/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from "react";
import {
  Terminal,
  Cpu,
  Sparkles,
  Network,
  Clock,
  Radio,
  FileCheck2,
  Gauge,
  Zap,
  ChevronRight,
} from "lucide-react";
import SocTerminal from "./components/SocTerminal";
import CryptographicLab from "./components/CryptographicLab";
import GbsPlayground from "./components/GbsPlayground";
import GeminiAuditor from "./components/GeminiAuditor";
import QkdSimulator from "./components/QkdSimulator";
import HndlMatrix from "./components/HndlMatrix";
import HybridCertBuilder from "./components/HybridCertBuilder";
import QrngEntropyLab from "./components/QrngEntropyLab";
import SideChannelLab from "./components/SideChannelLab";
import { SbomComponent, ServerHealthStatus } from "./types";
import { motion, AnimatePresence } from "motion/react";

type ActiveTabType = "soc" | "gemini" | "lab" | "qkd" | "hndl" | "hybrid" | "qrng" | "sca" | "gbs";

interface NavItem {
  id: ActiveTabType;
  label: string;
  shortLabel: string;
  group: "command" | "pqc" | "labs";
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: "soc", label: "Command Center (SOC)", shortLabel: "SOC", group: "command", icon: Terminal, accentClass: "text-cyan-400" },
  { id: "gemini", label: "AI Cryptographic Auditor", shortLabel: "AI Auditor", group: "command", icon: Sparkles, accentClass: "text-cyan-400" },
  { id: "lab", label: "PQC Keygen & C-SBOM", shortLabel: "PQC Lab", group: "pqc", icon: Cpu, accentClass: "text-cyan-400" },
  { id: "qkd", label: "QKD & BB84 Channel", shortLabel: "QKD", group: "pqc", icon: Radio, accentClass: "text-cyan-400" },
  { id: "hndl", label: "HNDL Threat Radar", shortLabel: "HNDL", group: "pqc", icon: Clock, accentClass: "text-amber-400" },
  { id: "hybrid", label: "Hybrid TLS 1.3 / X.509", shortLabel: "Hybrid TLS", group: "pqc", icon: FileCheck2, accentClass: "text-indigo-400" },
  { id: "qrng", label: "QRNG & NIST SP 800-22", shortLabel: "QRNG", group: "labs", icon: Gauge, accentClass: "text-emerald-400" },
  { id: "sca", label: "Side-Channel & Fault Lab", shortLabel: "Side-Channel", group: "labs", icon: Zap, accentClass: "text-rose-400" },
  { id: "gbs", label: "GBS Tensor Simulator", shortLabel: "GBS", group: "labs", icon: Network, accentClass: "text-cyan-400" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTabType>("soc");
  const [currentTime, setCurrentTime] = useState<string>("");
  const [serverHealth, setServerHealth] = useState<ServerHealthStatus | null>(null);
  const [healthError, setHealthError] = useState<boolean>(false);
  const [queuedAuditPrompt, setQueuedAuditPrompt] = useState<string | null>(null);

  // Shared C-SBOM State so additions/deletions/migrations immediately sync across modules and AI Auditor
  const [sbomComponents, setSbomComponents] = useState<SbomComponent[]>([
    {
      id: "sb-1",
      name: "openssl",
      version: "1.1.1t",
      license: "Apache-2.0",
      algorithm: "Kyber-768 (Draft) / EOL 1.1.1",
      riskLevel: "CRITICAL",
      migrationTarget: "OpenSSL 3.3+ oqs-provider (ML-KEM-768)",
      notes: "OpenSSL 1.1.1 reached EOL Sept 2023; uses pre-standard Round 3 OIDs.",
    },
    {
      id: "sb-2",
      name: "liboqs",
      version: "0.8.0",
      license: "MIT",
      algorithm: "Kyber-768 (Draft)",
      riskLevel: "HIGH",
      migrationTarget: "liboqs v0.11.0+ (FIPS 203 ML-KEM-768)",
      notes: "Pre-standardization draft parameter set lacks FIPS 203 domain separation.",
    },
    {
      id: "sb-3",
      name: "jose-jwt",
      version: "4.1.0",
      license: "Apache-2.0",
      algorithm: "RSA-2048 / Dilithium-3 (Draft)",
      riskLevel: "CRITICAL",
      migrationTarget: "ML-DSA-65 (FIPS 204)",
      notes: "Non-interoperable signature format; legacy RSA-2048 fallback exposed to Shor's.",
    },
    {
      id: "sb-4",
      name: "nginx-ingress-controller",
      version: "1.3.0",
      license: "Apache-2.0",
      algorithm: "ECDHE-ECDSA-P256",
      riskLevel: "HIGH",
      migrationTarget: "X25519MLKEM768 (FIPS 203 Hybrid)",
      notes: "Outdated controller lacking NIST standardized ML-KEM hybrid TLS 1.3 group.",
    },
    {
      id: "sb-5",
      name: "ssh-credential-vault",
      version: "2.4.2",
      license: "BSD-3-Clause",
      algorithm: "Ed25519 / Falcon-512 (Unmasked)",
      riskLevel: "MEDIUM",
      migrationTarget: "FN-DSA-512 + Ed25519 Hybrid",
      notes: "Floating-point Falcon implementation requires constant-time masking.",
    },
    {
      id: "sb-6",
      name: "aegis-core-secure-channel",
      version: "1.2.0",
      license: "Apache-2.0",
      algorithm: "ML-KEM-768 + AES-256-GCM",
      riskLevel: "ACCEPTABLE",
      migrationTarget: "ALREADY SECURE",
      notes: "Compliant with NIST FIPS 203 and CNSA 2.0 hybrid transport profile.",
    },
  ]);

  // Live UTC clock
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(now.toISOString().replace("T", " ").substring(0, 19) + " UTC");
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Poll real /api/health endpoint for live backend telemetry
  const fetchHealth = useCallback(async () => {
    try {
      const res = await fetch("/api/health");
      if (!res.ok) throw new Error("Health check failed");
      const data: ServerHealthStatus = await res.json();
      setServerHealth(data);
      setHealthError(false);
    } catch {
      setHealthError(true);
    }
  }, []);

  useEffect(() => {
    fetchHealth();
    const timer = setInterval(fetchHealth, 15000);
    return () => clearInterval(timer);
  }, [fetchHealth]);

  const handleLaunchAiAudit = (promptText: string) => {
    setQueuedAuditPrompt(promptText);
    setActiveTab("gemini");
  };

  // Live posture derived directly from shared C-SBOM state
  const totalCount = sbomComponents.length;
  const secureCount = sbomComponents.filter((c) => c.riskLevel === "ACCEPTABLE").length;
  const criticalCount = sbomComponents.filter((c) => c.riskLevel === "CRITICAL").length;
  const readinessPercent = totalCount > 0 ? Math.round((secureCount / totalCount) * 100) : 100;

  const activeItem = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const renderNavGroup = (group: NavItem["group"], title: string) => (
    <div>
      <div className="px-3 py-1 text-[11px] text-slate-400 font-semibold tracking-tight">
        {title}
      </div>
      <nav className="mt-1 space-y-1">
        {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-left whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? "bg-slate-900 text-white border border-slate-700 font-semibold"
                  : "text-slate-400 hover:text-slate-100 hover:bg-slate-900/50 border border-transparent"
              }`}
              id={`sidebar-btn-${item.id}`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? item.accentClass : "text-slate-500"}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 flex flex-col font-sans antialiased selection:bg-cyan-500/20" id="main-cockpit">
      {/* Top Bar */}
      <header className="h-14 border-b border-slate-800 bg-[#020617]/95 backdrop-blur-sm px-6 sticky top-0 z-40 flex items-center justify-between gap-8 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-base font-bold font-display tracking-tight text-white whitespace-nowrap shrink-0">
            Aegis Security Suite
          </span>
          <ChevronRight className="h-4 w-4 text-slate-600 hidden sm:block shrink-0" />
          <span className="text-xs font-medium text-slate-400 hidden sm:inline truncate">
            {activeItem.label}
          </span>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono tabular-nums shrink-0" id="header-telemetry">
          <div className="hidden md:flex items-center gap-1.5 text-slate-400 whitespace-nowrap">
            <Clock className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
            <span>{currentTime}</span>
          </div>

          <div
            className={`flex items-center gap-2 text-xs whitespace-nowrap ${
              healthError ? "text-rose-400" : "text-emerald-400"
            }`}
            title={
              serverHealth
                ? `Node ${serverHealth.nodeVersion} · RSS ${serverHealth.rssMb} MB · Uptime ${serverHealth.uptimeSeconds}s`
                : "Checking server API status"
            }
          >
            <span
              className={`h-2 w-2 rounded-full ${
                healthError ? "bg-rose-500" : "bg-emerald-500"
              }`}
            />
            <span>{healthError ? "API Offline" : "API Connected"}</span>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Desktop Sidebar */}
        <aside
          className="w-64 border-r border-slate-800 bg-[#020617] p-4 hidden md:flex flex-col shrink-0 justify-between gap-6"
          id="sidebar-nav"
        >
          <div className="space-y-5">
            {renderNavGroup("command", "Command & AI")}
            {renderNavGroup("pqc", "Post-Quantum Crypto")}
            {renderNavGroup("labs", "Hardware & Quantum Labs")}
          </div>

          {/* Live C-SBOM Posture Summary (computed from live state) */}
          <div className="p-3.5 bg-slate-900/50 rounded-lg border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 font-medium">PQC Readiness</span>
              <span className="font-mono font-semibold text-cyan-400 tabular-nums">{readinessPercent}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  readinessPercent >= 80
                    ? "bg-emerald-500"
                    : readinessPercent >= 40
                    ? "bg-amber-500"
                    : "bg-rose-500"
                }`}
                style={{ width: `${readinessPercent}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-400 font-mono tabular-nums flex items-center justify-between">
              <span>{secureCount}/{totalCount} Compliant</span>
              <span className={criticalCount > 0 ? "text-rose-400" : "text-emerald-400"}>
                {criticalCount} Critical
              </span>
            </div>
          </div>
        </aside>

        {/* Mobile Horizontal Tabs */}
        <nav
          className="bg-[#020617] border-b border-slate-800 px-3 py-2 md:hidden overflow-x-auto scrollbar-none flex gap-1.5 shrink-0"
          id="navigation-tabs-mobile"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? "bg-slate-900 text-white border border-slate-700 font-semibold"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${isActive ? item.accentClass : ""}`} />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Module Viewport */}
        <main className="flex-1 min-w-0 p-6 overflow-y-auto bg-[#020617]" id="cockpit-viewport">
          <div className="max-w-[1440px] mx-auto w-full">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                className="w-full"
                id="rendered-viewport"
              >
                {activeTab === "soc" && <SocTerminal />}
                {activeTab === "gemini" && (
                  <GeminiAuditor
                    sbomContext={sbomComponents}
                    initialPrompt={queuedAuditPrompt}
                    onClearInitialPrompt={() => setQueuedAuditPrompt(null)}
                  />
                )}
                {activeTab === "lab" && (
                  <CryptographicLab
                    sbomComponents={sbomComponents}
                    setSbomComponents={setSbomComponents}
                    onSendToAiAuditor={handleLaunchAiAudit}
                  />
                )}
                {activeTab === "qkd" && <QkdSimulator />}
                {activeTab === "hndl" && (
                  <HndlMatrix onSendToAiAuditor={handleLaunchAiAudit} />
                )}
                {activeTab === "hybrid" && <HybridCertBuilder />}
                {activeTab === "qrng" && <QrngEntropyLab />}
                {activeTab === "sca" && <SideChannelLab />}
                {activeTab === "gbs" && <GbsPlayground />}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </div>

      {/* Clean Footer */}
      <footer className="border-t border-slate-800 py-3 px-6 text-xs text-slate-500 bg-[#020617] shrink-0">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row justify-between items-center gap-2">
          <span>Aegis Quantum Security Suite · Post-Quantum Cryptography & Hardware Assurance Workspace</span>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
            NIST FIPS 203 · FIPS 204 · FIPS 205 · SP 800-22
          </span>
        </div>
      </footer>
    </div>
  );
}
