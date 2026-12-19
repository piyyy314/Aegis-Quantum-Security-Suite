/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from "react";
import {
  FileCheck2,
  Activity,
  Sliders,
  Download,
  Copy,
  Check,
  ShieldCheck,
  Binary,
  Split,
} from "lucide-react";
import { HybridCertConfig, HandshakeBenchmark } from "../types";

export default function HybridCertBuilder() {
  const [config, setConfig] = useState<HybridCertConfig>({
    commonName: "api.aegis-defense.quantum",
    organization: "Aegis Cyber Resilience Labs",
    validityDays: 365,
    classicalKem: "X25519",
    pqcKem: "ML-KEM-768 (Kyber-768)",
    classicalSig: "ECDSA P-256",
    pqcSig: "ML-DSA-65 (Dilithium-3)",
    enableDualCertChain: true,
  });

  const [networkType, setNetworkType] = useState<"FIBER" | "5G_CELLULAR" | "SATELLITE_LEO">("5G_CELLULAR");
  const [packetLossPercent, setPacketLossPercent] = useState<number>(1.0);
  const [copiedPem, setCopiedPem] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"certificate" | "benchmark" | "asn1">("certificate");

  const validityRange = useMemo(() => {
    const start = new Date();
    const end = new Date(start.getTime() + config.validityDays * 86400 * 1000);
    const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
    return { notBefore: fmt(start), notAfter: fmt(end) };
  }, [config.validityDays]);

  const benchmark: HandshakeBenchmark = useMemo(() => {
    let classicalBytes = 0;
    if (config.classicalKem === "X25519") classicalBytes += 32;
    else if (config.classicalKem === "secp256r1") classicalBytes += 65;
    else classicalBytes += 97;

    if (config.classicalSig === "ECDSA P-256") classicalBytes += 72 + 65;
    else if (config.classicalSig === "RSA-3072") classicalBytes += 384 + 384;
    else classicalBytes += 64 + 32;

    let pqcBytes = 0;
    if (config.pqcKem.includes("ML-KEM-512")) pqcBytes += 800 + 768;
    else if (config.pqcKem.includes("ML-KEM-768")) pqcBytes += 1184 + 1088;
    else if (config.pqcKem.includes("ML-KEM-1024")) pqcBytes += 1568 + 1568;
    else pqcBytes += 261120 + 128;

    if (config.pqcSig.includes("ML-DSA-44")) pqcBytes += 2420 + 1312;
    else if (config.pqcSig.includes("ML-DSA-65")) pqcBytes += 3309 + 1952;
    else if (config.pqcSig.includes("ML-DSA-87")) pqcBytes += 4627 + 2592;
    else if (config.pqcSig.includes("Falcon-512")) pqcBytes += 690 + 897;
    else pqcBytes += 7856 + 32;

    const chainMultiplier = config.enableDualCertChain ? 1.25 : 1.0;
    const baseHandshakeOverhead = 450;
    const totalHybridBytes = Math.round(baseHandshakeOverhead + classicalBytes + pqcBytes * chainMultiplier);
    const tcpMtuPackets = Math.ceil(totalHybridBytes / 1440);

    let fragmentationRisk: HandshakeBenchmark["fragmentationRisk"] = "LOW";
    if (tcpMtuPackets > 6) fragmentationRisk = "CRITICAL";
    else if (tcpMtuPackets > 3) fragmentationRisk = "HIGH";
    else if (tcpMtuPackets > 1) fragmentationRisk = "MODERATE";

    let baseRtt = 15;
    if (networkType === "5G_CELLULAR") baseRtt = 42;
    else if (networkType === "SATELLITE_LEO") baseRtt = 95;

    const dropProb = 1 - Math.pow(1 - packetLossPercent / 100, tcpMtuPackets);
    const rttEstimatedMs = Math.round(baseRtt * 1.5 + dropProb * baseRtt * 2.5);

    const cpuMult =
      (config.pqcKem.includes("1024") || config.pqcSig.includes("87") ? 3.4 : 2.1) +
      (config.enableDualCertChain ? 0.5 : 0);

    return {
      classicalBytes,
      pqcBytes,
      totalHybridBytes,
      tcpMtuPackets,
      fragmentationRisk,
      rttEstimatedMs,
      serverCpuCyclesMultiplier: parseFloat(cpuMult.toFixed(1)),
    };
  }, [config, networkType, packetLossPercent]);

  const syntheticPem = useMemo(() => {
    return `-----BEGIN DUAL-HYBRID CERTIFICATE-----
Subject: CN=${config.commonName}, O=${config.organization}
Issuer: C=US, O=Aegis PQC Root Authority, CN=Aegis Dual-Root G1
Validity:
  Not Before: ${validityRange.notBefore}
  Not After : ${validityRange.notAfter} (${config.validityDays} Days)
Chain Mode: ${config.enableDualCertChain ? "Dual-Certificate Composite Chain (IETF Catalyst)" : "Single Embedded PQC Extension"}
Classical-Suite: ${config.classicalKem} / ${config.classicalSig}
Post-Quantum-Suite: ${config.pqcKem} / ${config.pqcSig}
X509v3 Extensions:
  Subject Alternative Name: DNS:${config.commonName}
  Key Usage: Digital Signature, Key Encipherment
  1.3.6.1.4.1.2.267.1 (NIST-PQC-Hybrid-KEM): ${benchmark.pqcBytes} octets
Dual-Signature-Verification:
  [${config.classicalSig}]: verified
  [${config.pqcSig}]: verified
-----END DUAL-HYBRID CERTIFICATE-----`;
  }, [config, validityRange, benchmark.pqcBytes]);

  const handleCopyPem = () => {
    navigator.clipboard.writeText(syntheticPem);
    setCopiedPem(true);
    setTimeout(() => setCopiedPem(false), 2000);
  };

  const handleDownloadPem = () => {
    const blob = new Blob([syntheticPem], { type: "application/x-pem-file" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${config.commonName}_hybrid_pqc_cert.pem`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6" id="hybrid-cert-module">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-xl bg-slate-900/50 border border-slate-800">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-indigo-950/70 border border-indigo-500/30 text-indigo-400 shrink-0">
            <FileCheck2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white tracking-tight font-display">
              Hybrid PQC TLS 1.3 & X.509 Certificate Builder
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 max-w-2xl">
              Pair classical ECDHE/ECDSA with FIPS 203/204 lattice primitives and benchmark handshake flight bytes, TCP MSS fragmentation, and network RTT under packet loss.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleCopyPem}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono border border-slate-700 whitespace-nowrap cursor-pointer"
          >
            {copiedPem ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-cyan-400" />}
            <span>{copiedPem ? "Copied PEM" : "Copy PEM"}</span>
          </button>
          <button
            onClick={handleDownloadPem}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs font-mono whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download .PEM</span>
          </button>
        </div>
      </div>

      {/* 3-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: CipherSuite & Certificate Identity */}
        <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono">
              <Sliders className="h-4 w-4 text-indigo-400" />
              <span>CipherSuite & Identity</span>
            </div>
          </div>

          <div className="space-y-3 text-xs font-mono">
            <div>
              <label className="text-slate-400 block mb-1">Common Name (FQDN)</label>
              <input
                type="text"
                value={config.commonName}
                onChange={(e) => setConfig({ ...config, commonName: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded px-3 py-2 text-white focus:border-indigo-500 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-slate-400 block mb-1">Organization</label>
                <input
                  type="text"
                  value={config.organization}
                  onChange={(e) => setConfig({ ...config, organization: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-2 text-white focus:border-indigo-500 outline-none"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Validity (Days)</label>
                <select
                  value={config.validityDays}
                  onChange={(e) => setConfig({ ...config, validityDays: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-2 text-white outline-none"
                >
                  <option value={90}>90 Days</option>
                  <option value={365}>365 Days</option>
                  <option value={730}>730 Days</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Classical KEM</label>
              <select
                value={config.classicalKem}
                onChange={(e) => setConfig({ ...config, classicalKem: e.target.value as HybridCertConfig["classicalKem"] })}
                className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-2 text-white outline-none"
              >
                <option value="X25519">X25519 (32 B)</option>
                <option value="secp256r1">secp256r1 (65 B)</option>
                <option value="secp384r1">secp384r1 (97 B)</option>
              </select>
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Post-Quantum KEM (FIPS 203)</label>
              <select
                value={config.pqcKem}
                onChange={(e) => setConfig({ ...config, pqcKem: e.target.value as HybridCertConfig["pqcKem"] })}
                className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-2 text-indigo-300 font-semibold outline-none"
              >
                <option value="ML-KEM-512 (Kyber-512)">ML-KEM-512 (Level 1)</option>
                <option value="ML-KEM-768 (Kyber-768)">ML-KEM-768 (Level 3)</option>
                <option value="ML-KEM-1024 (Kyber-1024)">ML-KEM-1024 (Level 5)</option>
                <option value="Classic McEliece 348864">Classic McEliece (261 KB)</option>
              </select>
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Classical Signature</label>
              <select
                value={config.classicalSig}
                onChange={(e) => setConfig({ ...config, classicalSig: e.target.value as HybridCertConfig["classicalSig"] })}
                className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-2 text-white outline-none"
              >
                <option value="ECDSA P-256">ECDSA P-256 (72 B)</option>
                <option value="Ed25519">Ed25519 (64 B)</option>
                <option value="RSA-3072">RSA-3072 (384 B)</option>
              </select>
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Post-Quantum Signature (FIPS 204/205)</label>
              <select
                value={config.pqcSig}
                onChange={(e) => setConfig({ ...config, pqcSig: e.target.value as HybridCertConfig["pqcSig"] })}
                className="w-full bg-slate-950 border border-slate-800 rounded px-2.5 py-2 text-indigo-300 font-semibold outline-none"
              >
                <option value="ML-DSA-44 (Dilithium-2)">ML-DSA-44 (2,420 B)</option>
                <option value="ML-DSA-65 (Dilithium-3)">ML-DSA-65 (3,309 B)</option>
                <option value="ML-DSA-87 (Dilithium-5)">ML-DSA-87 (4,627 B)</option>
                <option value="Falcon-512">FN-DSA-512 / Falcon (690 B)</option>
                <option value="SLH-DSA-128f">SLH-DSA-128f (7,856 B)</option>
              </select>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <span className="text-slate-300">Dual-Cert Chain Overhead</span>
              <button
                type="button"
                onClick={() => setConfig({ ...config, enableDualCertChain: !config.enableDualCertChain })}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                  config.enableDualCertChain
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {config.enableDualCertChain ? "Enabled" : "Single"}
              </button>
            </div>
          </div>
        </div>

        {/* Middle: MTU Fragmentation & Network Simulation */}
        <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono">
              <Activity className="h-4 w-4 text-indigo-400" />
              <span>Handshake Flight & MTU</span>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">1,440 B MSS</span>
          </div>

          <div className="space-y-3">
            <div className="flex justify-between items-center text-xs font-mono">
              <span className="text-slate-400">Total Flight Size</span>
              <span className="text-indigo-300 font-bold text-base tabular-nums">
                {benchmark.totalHybridBytes.toLocaleString()} Bytes
              </span>
            </div>

            <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden flex">
              <div
                style={{ width: `${Math.max(4, (benchmark.classicalBytes / benchmark.totalHybridBytes) * 100)}%` }}
                className="bg-blue-500 h-full"
                title="Classical Payload"
              />
              <div
                style={{ width: `${(benchmark.pqcBytes / benchmark.totalHybridBytes) * 100}%` }}
                className="bg-indigo-500 h-full"
                title="PQC Payload"
              />
            </div>

            <div className="flex justify-between text-[11px] font-mono text-slate-400 tabular-nums">
              <span>Classical: {benchmark.classicalBytes} B</span>
              <span>PQC: {benchmark.pqcBytes.toLocaleString()} B</span>
            </div>
          </div>

          <div
            className={`p-3.5 rounded-lg border text-xs ${
              benchmark.fragmentationRisk === "CRITICAL"
                ? "bg-rose-950/30 border-rose-500/50 text-rose-200"
                : benchmark.fragmentationRisk === "HIGH"
                ? "bg-amber-950/30 border-amber-500/50 text-amber-200"
                : "bg-emerald-950/20 border-emerald-500/30 text-emerald-200"
            }`}
          >
            <div className="flex items-start gap-2">
              <Split className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold font-mono tabular-nums">
                  {benchmark.tcpMtuPackets} TCP Segments · {benchmark.fragmentationRisk} Risk
                </div>
                <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                  {benchmark.tcpMtuPackets > 1
                    ? `Exceeds single 1,440 B MSS frame. Drops require TCP retransmission across ${benchmark.tcpMtuPackets} segments.`
                    : `Fits inside a single TCP segment without fragmentation.`}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-800">
            <div className="grid grid-cols-3 gap-1.5">
              {(["FIBER", "5G_CELLULAR", "SATELLITE_LEO"] as const).map((net) => (
                <button
                  key={net}
                  onClick={() => setNetworkType(net)}
                  className={`py-1.5 px-2 rounded text-[11px] font-mono whitespace-nowrap cursor-pointer ${
                    networkType === net
                      ? "bg-indigo-600 text-white font-semibold"
                      : "bg-slate-950 text-slate-400 border border-slate-800 hover:text-white"
                  }`}
                >
                  {net.replace("_", " ")}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                <span>Link Packet Loss</span>
                <span className="text-slate-200">{packetLossPercent.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="10"
                step="0.5"
                value={packetLossPercent}
                onChange={(e) => setPacketLossPercent(Number(e.target.value))}
                className="w-full accent-indigo-400 h-1.5 bg-slate-800 rounded cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums pt-1">
              <div className="p-2 rounded bg-slate-950 border border-slate-800">
                <span className="text-[10px] text-slate-500 block">Estimated RTT</span>
                <span className="text-white font-bold">{benchmark.rttEstimatedMs} ms</span>
              </div>
              <div className="p-2 rounded bg-slate-950 border border-slate-800">
                <span className="text-[10px] text-slate-500 block">Server CPU Load</span>
                <span className="text-indigo-300 font-bold">{benchmark.serverCpuCyclesMultiplier}x</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Tabbed Inspector (ASN.1 / PEM / Segment Map) */}
        <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3 gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 font-mono">
              <Binary className="h-4 w-4 text-indigo-400" />
              <span>Certificate Inspector</span>
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-slate-950 rounded border border-slate-800 text-[11px] font-mono">
              {(
                [
                  { id: "certificate", label: "ASN.1" },
                  { id: "asn1", label: "PEM" },
                  { id: "benchmark", label: "MTU Map" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id)}
                  className={`px-2 py-0.5 rounded cursor-pointer whitespace-nowrap ${
                    activeTab === t.id ? "bg-slate-800 text-white font-semibold" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {activeTab === "certificate" && (
            <div className="bg-slate-950 p-3.5 rounded-lg border border-slate-800 text-xs font-mono text-slate-300 space-y-2 overflow-y-auto flex-1 max-h-[340px]">
              <div className="text-indigo-400 font-semibold">X.509 v3 Dual-Signature Certificate</div>
              <div className="space-y-1 text-[11px] tabular-nums">
                <div><span className="text-slate-500">Subject:</span> CN={config.commonName}, O={config.organization}</div>
                <div><span className="text-slate-500">Not Before:</span> {validityRange.notBefore}</div>
                <div><span className="text-slate-500">Not After:</span> {validityRange.notAfter}</div>
                <div className="pt-2 text-cyan-400 font-semibold">SubjectPublicKeyInfo</div>
                <div>Classical KEM: {config.classicalKem} ({benchmark.classicalBytes} B)</div>
                <div>PQC KEM: {config.pqcKem} ({benchmark.pqcBytes.toLocaleString()} B)</div>
                <div className="pt-2 text-amber-400 font-semibold">SignatureAlgorithm</div>
                <div>Primary: {config.classicalSig}</div>
                <div>Extension OID 2.16.840: {config.pqcSig}</div>
              </div>
            </div>
          )}

          {activeTab === "asn1" && (
            <pre className="bg-slate-950 p-3.5 rounded-lg border border-slate-800 text-[10px] font-mono text-cyan-300 overflow-auto flex-1 max-h-[340px] select-all leading-relaxed">
              {syntheticPem}
            </pre>
          )}

          {activeTab === "benchmark" && (
            <div className="bg-slate-950 p-3.5 rounded-lg border border-slate-800 flex-1 max-h-[340px] overflow-y-auto space-y-2.5">
              <div className="text-xs font-mono text-slate-300">
                TCP 1,440-Byte Frame Allocation ({benchmark.tcpMtuPackets} segments)
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {Array.from({ length: Math.min(benchmark.tcpMtuPackets, 24) }).map((_, i) => (
                  <div
                    key={i}
                    className={`p-2 rounded border text-center font-mono text-[10px] tabular-nums ${
                      i === 0
                        ? "bg-blue-950/50 border-blue-700/60 text-blue-300"
                        : "bg-indigo-950/50 border-indigo-700/60 text-indigo-300"
                    }`}
                  >
                    Seg #{i + 1}
                  </div>
                ))}
              </div>
              {benchmark.tcpMtuPackets > 24 && (
                <p className="text-[11px] font-mono text-rose-400">
                  +{benchmark.tcpMtuPackets - 24} additional segments (excessive fragmentation; consider ML-KEM instead of McEliece).
                </p>
              )}
            </div>
          )}

          <div className="p-3 rounded-lg bg-indigo-950/20 border border-indigo-500/20 text-xs text-slate-300 flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Hybrid verification requires both classical and PQC signatures to validate, preserving backwards security while adding quantum resistance.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
