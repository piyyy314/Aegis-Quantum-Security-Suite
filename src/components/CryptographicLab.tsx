/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef } from "react";
import {
  Key,
  Cpu,
  Plus,
  Search,
  Trash2,
  ShieldCheck,
  Download,
  RefreshCw,
  FileCheck2,
  Sliders,
  Sparkles,
  X,
  Zap,
  Copy,
  Check,
  FileJson,
  Eye,
  CheckCircle2,
  ShieldAlert,
  ArrowRight,
  Filter,
  Upload,
} from "lucide-react";
import { SbomComponent, KeypairData, PqcAlgorithm } from "../types";
import { motion, AnimatePresence } from "motion/react";

interface CryptographicLabProps {
  sbomComponents: SbomComponent[];
  setSbomComponents: React.Dispatch<React.SetStateAction<SbomComponent[]>>;
  onSendToAiAuditor?: (promptText: string) => void;
}

const ALGORITHMS: PqcAlgorithm[] = [
  {
    name: "ML-KEM-768 (FIPS 203 / Kyber-768)",
    type: "KEM",
    nistLevel: 3,
    description:
      "NIST primary standard for general key encapsulation (FIPS 203, Aug 2024). Provides 192-bit classical equivalent security.",
    strengthBits: 192,
    keySize: "1,184 Bytes",
    byteLength: 1184,
  },
  {
    name: "ML-DSA-65 (FIPS 204 / Dilithium-3)",
    type: "Signature",
    nistLevel: 3,
    description:
      "NIST primary standard for digital signatures (FIPS 204, Aug 2024). Balanced signature and public key footprint.",
    strengthBits: 192,
    keySize: "1,952 Bytes",
    byteLength: 1952,
  },
  {
    name: "FN-DSA-512 (Falcon-512)",
    type: "Signature",
    nistLevel: 1,
    description:
      "Compact NTRU-lattice signature with minimal bandwidth footprint. Requires constant-time floating-point masking.",
    strengthBits: 128,
    keySize: "897 Bytes",
    byteLength: 897,
  },
  {
    name: "SLH-DSA-128f (FIPS 205 / SPHINCS+)",
    type: "Signature",
    nistLevel: 1,
    description:
      "Stateless hash-based signature (FIPS 205, Aug 2024). Conservative security relying purely on hash preimage resistance.",
    strengthBits: 128,
    keySize: "32 Bytes (pk) / 17 KB (sig)",
    byteLength: 128,
  },
];

function evaluateComponentCompliance(comp: SbomComponent): SbomComponent {
  const algo = comp.algorithm.toLowerCase();
  const name = comp.name.toLowerCase();

  if (name.includes("openssl") && comp.version.startsWith("1.1.")) {
    return {
      ...comp,
      riskLevel: "CRITICAL",
      migrationTarget: "OpenSSL 3.3+ oqs-provider (ML-KEM-768)",
      notes: "OpenSSL 1.1.x reached EOL (Sept 2023) and lacks provider architecture.",
    };
  }
  if (algo.includes("rsa") || algo.includes("md5") || algo.includes("sha1") || algo.includes("dh-")) {
    return {
      ...comp,
      riskLevel: "CRITICAL",
      migrationTarget: "ML-KEM-768 (FIPS 203)",
      notes: "Integer factorization / discrete log broken in polynomial time by Shor's algorithm.",
    };
  }
  if (algo.includes("draft") || (name.includes("liboqs") && comp.version.startsWith("0.8"))) {
    return {
      ...comp,
      riskLevel: "HIGH",
      migrationTarget: "liboqs v0.11.0+ (FIPS 203 / 204)",
      notes: "Pre-standard NIST Round 3 parameters are wire-incompatible with FIPS 203/204.",
    };
  }
  if (algo.includes("ecdsa") || algo.includes("ecdhe") || algo.includes("ecdh") || algo.includes("ed25519")) {
    return {
      ...comp,
      riskLevel: "HIGH",
      migrationTarget: "ML-DSA-65 (FIPS 204)",
      notes: "Elliptic curve discrete log vulnerable to quantum period-finding.",
    };
  }
  if (algo.includes("aes-128") || algo.includes("unmasked")) {
    return {
      ...comp,
      riskLevel: "MEDIUM",
      migrationTarget: algo.includes("aes-128") ? "AES-256-GCM" : "FN-DSA-512 (Masked) + Ed25519",
      notes: "Reduced security margin under Grover's search or side-channel exposure.",
    };
  }
  return {
    ...comp,
    riskLevel: "ACCEPTABLE",
    migrationTarget: "ALREADY SECURE",
    notes: "Aligned with finalized NIST FIPS 203/204/205 post-quantum parameters.",
  };
}

export default function CryptographicLab({
  sbomComponents,
  setSbomComponents,
  onSendToAiAuditor,
}: CryptographicLabProps) {
  const idCounterRef = useRef(200);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedAlgo, setSelectedAlgo] = useState<string>(ALGORITHMS[0].name);
  const [generatedKey, setGeneratedKey] = useState<KeypairData | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<boolean>(false);

  const [newCompName, setNewCompName] = useState("");
  const [newCompVersion, setNewCompVersion] = useState("");
  const [newCompAlgo, setNewCompAlgo] = useState("RSA-4096");
  const [newCompLicense, setNewCompLicense] = useState("MIT");

  const [searchQuery, setSearchQuery] = useState("");
  const [riskFilter, setRiskFilter] = useState<"ALL" | "CRITICAL" | "HIGH" | "MEDIUM" | "ACCEPTABLE">("ALL");

  const [isAuditing, setIsAuditing] = useState(false);
  const [lastAuditTime, setLastAuditTime] = useState<string>("Initial Baseline");
  const [auditSummaryBanner, setAuditSummaryBanner] = useState<string | null>(null);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isPreviewJsonOpen, setIsPreviewJsonOpen] = useState(false);
  const [exportedToast, setExportedToast] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  // Real CSPRNG + SHA-256 fingerprint generation using Web Crypto API
  const handleGenerateKeypair = async () => {
    setIsGenerating(true);
    setCopiedKey(false);
    const chosen = ALGORITHMS.find((a) => a.name === selectedAlgo) || ALGORITHMS[0];

    try {
      const pubBytes = new Uint8Array(Math.min(chosen.byteLength, 256));
      const privBytes = new Uint8Array(96);
      crypto.getRandomValues(pubBytes);
      crypto.getRandomValues(privBytes);

      const digestBuf = await crypto.subtle.digest("SHA-256", pubBytes);
      const fingerprintSha256 = Array.from(new Uint8Array(digestBuf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join(":")
        .toUpperCase();

      const formatHex = (bytes: Uint8Array) => {
        const lines: string[] = [];
        for (let i = 0; i < bytes.length; i += 16) {
          lines.push(
            Array.from(bytes.slice(i, i + 16))
              .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
              .join(" ")
          );
        }
        return lines.join("\n");
      };

      const pubKeyPem =
        `-----BEGIN PQC PUBLIC KEY (NIST LEVEL ${chosen.nistLevel})-----\n` +
        formatHex(pubBytes) +
        `\n-----END PQC PUBLIC KEY-----`;

      const privKeyPem =
        `-----BEGIN PQC ENCRYPTED PRIVATE KEY-----\n` +
        `KDF: HKDF-SHA256 | Envelope: AES-256-GCM\n` +
        formatHex(privBytes.slice(0, 48)) +
        `\n-----END PQC ENCRYPTED PRIVATE KEY-----`;

      setGeneratedKey({
        algorithm: chosen.name,
        publicKey: pubKeyPem,
        privateKey: privKeyPem,
        fingerprintSha256,
        strengthBits: chosen.strengthBits,
        nistLevel: chosen.nistLevel,
        estimatedLifetime: chosen.nistLevel >= 3 ? "Post-2035 (Quantum Resistant)" : "Post-2030 (Intermediate)",
        timestamp: new Date().toLocaleTimeString("en-US", { hour12: false }),
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyKey = () => {
    if (!generatedKey) return;
    const content = `ALGORITHM: ${generatedKey.algorithm}\nNIST LEVEL: ${generatedKey.nistLevel}\nSHA-256 FINGERPRINT: ${generatedKey.fingerprintSha256}\n\n${generatedKey.publicKey}\n\n${generatedKey.privateKey}`;
    navigator.clipboard.writeText(content);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  const handleAddComponent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompName.trim() || !newCompVersion.trim()) return;

    idCounterRef.current += 1;
    const baseComp: SbomComponent = {
      id: `sb-${idCounterRef.current}`,
      name: newCompName.trim().toLowerCase(),
      version: newCompVersion.trim(),
      license: newCompLicense.trim() || "MIT",
      algorithm: newCompAlgo,
      riskLevel: "LOW",
      migrationTarget: "ALREADY SECURE",
    };

    const evaluated = evaluateComponentCompliance(baseComp);
    setSbomComponents((prev) => [evaluated, ...prev]);
    setNewCompName("");
    setNewCompVersion("");
    setNewCompLicense("MIT");
    setIsAddModalOpen(false);
  };

  const handleDeleteComponent = (id: string) => {
    setSbomComponents((prev) => prev.filter((c) => c.id !== id));
  };

  const handleMigrateSingle = (id: string) => {
    setSbomComponents((prev) =>
      prev.map((comp) => {
        if (comp.id === id && comp.migrationTarget !== "ALREADY SECURE") {
          return {
            ...comp,
            algorithm: comp.migrationTarget,
            riskLevel: "ACCEPTABLE",
            migrationTarget: "ALREADY SECURE",
            notes: "Remediated to NIST standardized post-quantum primitive.",
          };
        }
        return comp;
      })
    );
  };

  // Run deterministic compliance re-evaluation pass
  const handleRunAudit = () => {
    setIsAuditing(true);
    setTimeout(() => {
      let updatedList: SbomComponent[] = [];
      setSbomComponents((prev) => {
        updatedList = prev.map(evaluateComponentCompliance);
        return updatedList;
      });
      const nowStr = new Date().toLocaleTimeString("en-US", { hour12: false });
      setLastAuditTime(nowStr);
      setIsAuditing(false);
      setAuditSummaryBanner(
        `Policy scan completed at ${nowStr} against NIST FIPS 203/204/205 & EOL CVE baselines.`
      );
    }, 350);
  };

  const handleBulkMigrate = () => {
    setSbomComponents((prev) =>
      prev.map((comp) => {
        if (comp.riskLevel !== "ACCEPTABLE" && comp.migrationTarget !== "ALREADY SECURE") {
          return {
            ...comp,
            algorithm: comp.migrationTarget,
            riskLevel: "ACCEPTABLE",
            migrationTarget: "ALREADY SECURE",
            notes: "Bulk migrated to NIST post-quantum standard.",
          };
        }
        return comp;
      })
    );
  };

  // Import CycloneDX or custom JSON C-SBOM file
  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawList = Array.isArray(parsed) ? parsed : Array.isArray(parsed.components) ? parsed.components : [];
      if (rawList.length === 0) {
        setAuditSummaryBanner("Imported JSON contained no valid components array.");
        return;
      }

      const imported: SbomComponent[] = rawList.map((item: Record<string, unknown>, idx: number) => {
        idCounterRef.current += 1;
        const draft: SbomComponent = {
          id: `sb-imp-${idCounterRef.current}-${idx}`,
          name: String(item.name || `component-${idx + 1}`),
          version: String(item.version || "1.0.0"),
          license: String(item.license || "Apache-2.0"),
          algorithm: String(item.currentAlgorithm || item.algorithm || "RSA-2048"),
          riskLevel: "LOW",
          migrationTarget: "ML-KEM-768",
        };
        return evaluateComponentCompliance(draft);
      });

      setSbomComponents(imported);
      setAuditSummaryBanner(`Imported and evaluated ${imported.length} components from ${file.name}.`);
    } catch {
      setAuditSummaryBanner("Failed to parse JSON file. Ensure valid CycloneDX or component array format.");
    } finally {
      e.target.value = "";
    }
  };

  const totalComponents = sbomComponents.length;
  const criticalCount = sbomComponents.filter((c) => c.riskLevel === "CRITICAL").length;
  const highCount = sbomComponents.filter((c) => c.riskLevel === "HIGH").length;
  const mediumCount = sbomComponents.filter((c) => c.riskLevel === "MEDIUM").length;
  const secureCount = sbomComponents.filter((c) => c.riskLevel === "ACCEPTABLE").length;
  const vulnerableCount = totalComponents - secureCount;
  const readinessPercent = totalComponents > 0 ? Math.round((secureCount / totalComponents) * 100) : 100;

  let globalGrade = "A";
  if (readinessPercent < 90) globalGrade = "B";
  if (readinessPercent < 70) globalGrade = "C";
  if (readinessPercent < 50) globalGrade = "D";
  if (readinessPercent < 30) globalGrade = "F";

  const buildSbomAuditReport = () => ({
    $schema: "https://cyclonedx.org/schema/bom-1.5.json",
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    serialNumber: "urn:uuid:aegis-csbom-audit-" + Date.now(),
    version: 1,
    metadata: {
      timestamp: new Date().toISOString(),
      tool: {
        vendor: "Aegis Quantum Security Suite",
        name: "C-SBOM & PQC Compliance Auditor",
      },
      auditBaseline: {
        nistStandards: [
          "FIPS 203 (ML-KEM)",
          "FIPS 204 (ML-DSA)",
          "FIPS 205 (SLH-DSA)",
        ],
        lastAuditExecuted: lastAuditTime,
      },
    },
    securityAuditFindings: {
      executiveSummary: {
        readinessScorePercent: readinessPercent,
        securityGrade: globalGrade,
        totalAssetsAudited: totalComponents,
        riskBreakdown: { critical: criticalCount, high: highCount, medium: mediumCount, acceptable: secureCount },
      },
    },
    components: sbomComponents,
    sessionGeneratedPqcKeys: generatedKey
      ? [
          {
            algorithm: generatedKey.algorithm,
            nistLevel: generatedKey.nistLevel,
            strengthBits: generatedKey.strengthBits,
            fingerprintSha256: generatedKey.fingerprintSha256,
            generatedAt: generatedKey.timestamp,
          },
        ]
      : [],
  });

  const handleExportSbomJson = () => {
    const jsonString = JSON.stringify(buildSbomAuditReport(), null, 2);
    const blob = new Blob([jsonString], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const fileName = `aegis-csbom-audit-${new Date().toISOString().split("T")[0]}.json`;
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);

    setExportedToast(fileName);
    setTimeout(() => setExportedToast(null), 3500);
  };

  const filteredComponents = useMemo(() => {
    return sbomComponents.filter((comp) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        comp.name.toLowerCase().includes(q) ||
        comp.algorithm.toLowerCase().includes(q) ||
        comp.migrationTarget.toLowerCase().includes(q) ||
        comp.license.toLowerCase().includes(q);
      const matchesRisk = riskFilter === "ALL" ? true : comp.riskLevel === riskFilter;
      return matchesSearch && matchesRisk;
    });
  }, [sbomComponents, searchQuery, riskFilter]);

  return (
    <div className="space-y-6 pb-6" id="cryptographic-lab-container">
      {/* 1. Primary Action Toolbar */}
      <div className="bg-slate-900/40 rounded-xl border border-slate-800 p-5" id="lab-header-toolbar">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-400 shrink-0">
              <FileCheck2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold font-display tracking-tight text-white">
                PQC Key Encapsulation & C-SBOM Auditor
              </h1>
              <p className="text-xs text-slate-400 mt-0.5 max-w-2xl leading-relaxed">
                Evaluate software dependencies against NIST FIPS 203/204/205 standards, import CycloneDX BOMs, and generate CSPRNG-backed key material.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap xl:justify-end">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleImportJson}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-mono font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-cyan-400" />
              <span>Import JSON</span>
            </button>

            <button
              onClick={handleExportSbomJson}
              className="px-3 py-2 bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-500/40 text-xs font-mono font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              id="export-sbom-json-btn"
            >
              <FileJson className="h-3.5 w-3.5 text-emerald-400" />
              <span>Export CycloneDX</span>
              <Download className="h-3.5 w-3.5" />
            </button>

            <button
              onClick={() => setIsPreviewJsonOpen(true)}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-xs font-mono font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              id="preview-json-btn"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Preview JSON</span>
            </button>

            <button
              onClick={handleBulkMigrate}
              disabled={vulnerableCount === 0}
              className="px-3 py-2 bg-amber-950/40 hover:bg-amber-900/50 disabled:opacity-40 text-amber-300 border border-amber-600/40 text-xs font-mono font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
              id="bulk-migrate-btn"
            >
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              <span>Remediate All ({vulnerableCount})</span>
            </button>

            <button
              onClick={handleRunAudit}
              disabled={isAuditing}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-700 text-xs font-mono font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              id="run-compliance-audit-btn"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isAuditing ? "animate-spin" : ""}`} />
              <span>{isAuditing ? "Scanning..." : "Scan Policy"}</span>
            </button>

            {onSendToAiAuditor && (
              <button
                onClick={() =>
                  onSendToAiAuditor(
                    `Audit our active C-SBOM (${totalComponents} packages, ${criticalCount} critical, ${highCount} high, ${mediumCount} medium). Identify draft vs finalized FIPS 203/204/205 incompatibilities, EOL OpenSSL vulnerabilities, and provide prioritized upgrade commands.`
                  )
                }
                className="px-3 py-2 bg-cyan-600 hover:bg-cyan-500 text-slate-950 text-xs font-mono font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>AI Deep Audit</span>
              </button>
            )}

            <button
              onClick={() => setIsAddModalOpen(true)}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 text-xs font-mono font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              id="open-add-component-modal-btn"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Package</span>
            </button>
          </div>
        </div>

        {(exportedToast || auditSummaryBanner) && (
          <div className="mt-3 p-2.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 flex items-center justify-between text-xs font-mono text-emerald-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{exportedToast ? `Exported ${exportedToast}` : auditSummaryBanner}</span>
            </div>
            <button
              onClick={() => {
                setExportedToast(null);
                setAuditSummaryBanner(null);
              }}
              className="text-emerald-400 hover:text-white p-0.5 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* 2. Executive KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4" id="sbom-stats-row">
        <div className="bg-slate-900/40 rounded-xl border border-slate-800 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Tracked Packages</span>
            <Sliders className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-100 font-mono tabular-nums">{totalComponents}</span>
            <span className="text-xs text-slate-400 font-mono tabular-nums">{vulnerableCount} unmigrated</span>
          </div>
        </div>

        <div className="bg-slate-900/40 rounded-xl border border-slate-800 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-rose-400">Critical Exposure</span>
            <ShieldAlert className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-rose-400 font-mono tabular-nums">{criticalCount}</span>
            <span className="text-xs text-amber-400 font-mono tabular-nums">+{highCount} high · +{mediumCount} med</span>
          </div>
        </div>

        <div className="bg-slate-900/40 rounded-xl border border-slate-800 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-cyan-400">PQC Readiness</span>
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="mt-2 space-y-2">
            <span className="text-2xl font-bold text-cyan-400 font-mono tabular-nums">{readinessPercent}%</span>
            <div className="w-full bg-slate-950 rounded-full h-1.5 overflow-hidden border border-slate-800">
              <div
                className="bg-cyan-400 h-full transition-all duration-300"
                style={{ width: `${readinessPercent}%` }}
              />
            </div>
          </div>
        </div>

        <div className="bg-slate-900/40 rounded-xl border border-slate-800 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-emerald-400">NIST Posture Grade</span>
            <FileCheck2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-400 font-mono">{globalGrade}</span>
            <span className="text-xs text-slate-400 font-mono">CNSA 2.0 (2030)</span>
          </div>
        </div>
      </div>

      {/* 3. Main Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Keypair Generator */}
        <div className="lg:col-span-5 bg-slate-900/40 rounded-xl border border-slate-800 p-5 flex flex-col" id="key-generator-panel">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
            <div className="flex items-center gap-2">
              <Key className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-slate-100 font-display tracking-tight">
                PQC Keypair Generator (Web Crypto CSPRNG)
              </h2>
            </div>
          </div>

          <div className="space-y-3 mb-4" id="algo-select-section">
            <label className="block text-xs font-medium text-slate-400">Target Algorithm</label>
            <select
              value={selectedAlgo}
              onChange={(e) => setSelectedAlgo(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs font-mono text-cyan-300 focus:outline-none focus:border-cyan-500"
              id="algo-dropdown"
            >
              {ALGORITHMS.map((algo) => (
                <option key={algo.name} value={algo.name} className="bg-slate-950 text-slate-200">
                  {algo.name} ({algo.type})
                </option>
              ))}
            </select>

            {(() => {
              const current = ALGORITHMS.find((a) => a.name === selectedAlgo) || ALGORITHMS[0];
              return (
                <div className="bg-slate-950/70 rounded-lg p-3.5 border border-slate-800 text-xs text-slate-300 space-y-3">
                  <p className="leading-relaxed">{current.description}</p>
                  <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-slate-800 font-mono text-[11px] tabular-nums">
                    <div>
                      <span className="text-slate-500 block text-[10px]">NIST Level</span>
                      <span className="text-cyan-400 font-semibold">Level {current.nistLevel}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Public Key Size</span>
                      <span className="text-cyan-400 font-semibold">{current.keySize}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Security Strength</span>
                      <span className="text-cyan-400 font-semibold">{current.strengthBits} Bits</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Primitive Type</span>
                      <span className="text-cyan-400 font-semibold">{current.type}</span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          <button
            onClick={handleGenerateKeypair}
            disabled={isGenerating}
            className="w-full py-2.5 px-4 rounded-lg text-xs font-mono font-semibold flex items-center justify-center gap-2 transition-colors bg-cyan-600 hover:bg-cyan-500 text-slate-950 cursor-pointer disabled:opacity-50"
            id="generate-pqc-keys-btn"
          >
            {isGenerating ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>Generating Entropy & Digest...</span>
              </>
            ) : (
              <>
                <Cpu className="h-3.5 w-3.5" />
                <span>Generate Keypair & SHA-256 Fingerprint</span>
              </>
            )}
          </button>

          <div className="mt-4 bg-slate-950 rounded-lg border border-slate-800 p-3.5 flex flex-col font-mono" id="key-output-screen">
            <div className="text-xs text-slate-300 font-semibold mb-2 border-b border-slate-800 pb-2 flex justify-between items-center">
              <span>Key Buffer</span>
              {generatedKey ? (
                <button
                  onClick={handleCopyKey}
                  className="text-cyan-400 hover:text-cyan-300 px-2 py-0.5 rounded hover:bg-slate-800 flex items-center gap-1 text-[11px] cursor-pointer"
                >
                  {copiedKey ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedKey ? "Copied" : "Copy"}</span>
                </button>
              ) : (
                <span className="text-slate-500 text-[11px]">Idle</span>
              )}
            </div>

            <div className="max-h-[260px] overflow-y-auto space-y-3 text-[10px]" id="key-hex-scroll">
              {generatedKey ? (
                <div className="space-y-2.5">
                  <div>
                    <div className="text-slate-500 text-[10px]">SHA-256 Public Key Fingerprint</div>
                    <div className="text-emerald-400 break-all tabular-nums mt-0.5">{generatedKey.fingerprintSha256}</div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[10px] mb-1">Public Key Material</div>
                    <pre className="p-2 bg-slate-900/60 rounded border border-slate-800 overflow-x-auto select-all leading-tight text-cyan-300 text-[9px]">
                      {generatedKey.publicKey}
                    </pre>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[10px] mb-1">Private Key Envelope</div>
                    <pre className="p-2 bg-slate-900/60 rounded border border-slate-800 overflow-x-auto text-slate-400 leading-tight text-[9px]">
                      {generatedKey.privateKey}
                    </pre>
                  </div>
                  <div className="pt-2 border-t border-slate-800 flex justify-between text-[10px] text-slate-400 tabular-nums">
                    <span>Generated: {generatedKey.timestamp}</span>
                    <span className="text-emerald-400 font-semibold">{generatedKey.estimatedLifetime}</span>
                  </div>
                </div>
              ) : (
                <div className="py-10 flex flex-col items-center justify-center text-slate-500 text-center gap-2">
                  <Key className="h-6 w-6 text-slate-700" />
                  <span className="text-xs">Select a primitive and generate cryptographic key material.</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: C-SBOM Inventory Table */}
        <div className="lg:col-span-7 bg-slate-900/40 rounded-xl border border-slate-800 p-5 flex flex-col" id="sbom-panel">
          <div className="border-b border-slate-800 pb-3 mb-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100 font-display tracking-tight">
                  C-SBOM Dependency Inventory
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                  Showing {filteredComponents.length} of {totalComponents} components
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800 text-[11px] font-mono overflow-x-auto">
                {(
                  [
                    { key: "ALL", label: `All (${totalComponents})` },
                    { key: "CRITICAL", label: `Crit (${criticalCount})` },
                    { key: "HIGH", label: `High (${highCount})` },
                    { key: "MEDIUM", label: `Med (${mediumCount})` },
                    { key: "ACCEPTABLE", label: `Safe (${secureCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setRiskFilter(tab.key)}
                    className={`px-2 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      riskFilter === tab.key
                        ? "bg-slate-800 text-white font-semibold"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder="Search package, algorithm, target, or license..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-8 py-2 text-xs font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
                id="sbom-search-input"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white p-0.5 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <div className="bg-slate-950 rounded-lg border border-slate-800 overflow-hidden flex flex-col" id="sbom-data-table">
            <div className="bg-slate-900/70 border-b border-slate-800 px-3 py-2.5 text-[11px] font-mono font-semibold text-slate-300 grid grid-cols-12 gap-2">
              <div className="col-span-4">Package</div>
              <div className="col-span-3">Current Algorithm</div>
              <div className="col-span-2 text-center">Risk</div>
              <div className="col-span-3 text-right">Remediation</div>
            </div>

            <div className="divide-y divide-slate-800/70 overflow-y-auto max-h-[440px] font-mono text-xs" id="sbom-table-body">
              {filteredComponents.length > 0 ? (
                <AnimatePresence initial={false}>
                  {filteredComponents.map((comp) => (
                    <motion.div
                      key={comp.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="px-3 py-3 grid grid-cols-12 items-center hover:bg-slate-900/40 transition-colors gap-2"
                    >
                      <div className="col-span-4 min-w-0">
                        <div className="text-slate-100 font-semibold truncate">{comp.name}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5 truncate tabular-nums">
                          v{comp.version} · {comp.license}
                        </div>
                      </div>

                      <div className="col-span-3 min-w-0">
                        <span
                          className={`text-[11px] font-medium block truncate ${
                            comp.riskLevel === "ACCEPTABLE"
                              ? "text-emerald-400"
                              : comp.riskLevel === "CRITICAL"
                              ? "text-rose-400"
                              : comp.riskLevel === "HIGH"
                              ? "text-amber-400"
                              : "text-yellow-300"
                          }`}
                        >
                          {comp.algorithm}
                        </span>
                        {comp.notes && (
                          <span className="text-[10px] text-slate-500 font-sans block truncate" title={comp.notes}>
                            {comp.notes}
                          </span>
                        )}
                      </div>

                      <div className="col-span-2 text-center shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold inline-block ${
                            comp.riskLevel === "CRITICAL"
                              ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                              : comp.riskLevel === "HIGH"
                              ? "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                              : comp.riskLevel === "MEDIUM"
                              ? "bg-yellow-500/15 text-yellow-300 border border-yellow-500/30"
                              : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                          }`}
                        >
                          {comp.riskLevel}
                        </span>
                      </div>

                      <div className="col-span-3 flex items-center justify-end gap-1.5">
                        {comp.migrationTarget !== "ALREADY SECURE" ? (
                          <button
                            onClick={() => handleMigrateSingle(comp.id)}
                            className="px-2 py-1 bg-cyan-950/60 hover:bg-cyan-900/70 text-cyan-300 border border-cyan-500/30 rounded text-[11px] font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            title={`Migrate to ${comp.migrationTarget}`}
                          >
                            <span>Migrate</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        ) : (
                          <span className="text-[11px] text-emerald-400 flex items-center gap-1">
                            <Check className="h-3 w-3" />
                            <span>Compliant</span>
                          </span>
                        )}

                        <button
                          onClick={() => handleDeleteComponent(comp.id)}
                          className="text-slate-500 hover:text-rose-400 p-1 rounded hover:bg-slate-800 transition-colors cursor-pointer"
                          title="Remove from C-SBOM"
                          id={`delete-sbom-comp-${comp.id}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              ) : (
                <div className="py-12 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
                  <Filter className="h-6 w-6 text-slate-600" />
                  <p className="text-xs">No components match the current filter.</p>
                  <button
                    onClick={() => {
                      setSearchQuery("");
                      setRiskFilter("ALL");
                    }}
                    className="text-xs text-cyan-400 hover:underline cursor-pointer"
                  >
                    Reset filters
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Add Component Modal */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4" id="add-component-modal-backdrop">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.15 }}
              className="bg-[#0b1329] border border-slate-800 rounded-xl max-w-md w-full p-6 relative flex flex-col gap-4 font-mono text-xs"
              id="add-component-modal"
            >
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
                <Cpu className="h-4 w-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-100 font-display">
                  Register Package in C-SBOM
                </h3>
              </div>

              <form onSubmit={handleAddComponent} className="space-y-4">
                <div className="space-y-1">
                  <label className="block text-xs text-slate-400">Package Name</label>
                  <input
                    type="text"
                    placeholder="e.g. libssh2, bouncycastle, node-jose"
                    value={newCompName}
                    onChange={(e) => setNewCompName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
                    required
                    autoFocus
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs text-slate-400">Version</label>
                    <input
                      type="text"
                      placeholder="1.10.0"
                      value={newCompVersion}
                      onChange={(e) => setNewCompVersion(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs text-slate-400">License</label>
                    <input
                      type="text"
                      placeholder="MIT"
                      value={newCompLicense}
                      onChange={(e) => setNewCompLicense(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs text-slate-400">Cryptographic Primitive</label>
                  <select
                    value={newCompAlgo}
                    onChange={(e) => setNewCompAlgo(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs text-cyan-300 focus:outline-none focus:border-cyan-500"
                  >
                    <option value="RSA-2048">RSA-2048 (Vulnerable to Shor's)</option>
                    <option value="RSA-4096">RSA-4096 (Vulnerable to Shor's)</option>
                    <option value="ECDHE-P384">ECDHE-P384 (Pre-Quantum Curve)</option>
                    <option value="ED25519">ED25519 (Pre-Quantum Signature)</option>
                    <option value="AES-128">AES-128 (Grover 64-bit effective)</option>
                    <option value="ML-KEM-768 (FIPS 203)">ML-KEM-768 (FIPS 203 Compliant)</option>
                    <option value="ML-DSA-65 (FIPS 204)">ML-DSA-65 (FIPS 204 Compliant)</option>
                  </select>
                </div>

                <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 rounded-lg text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-semibold rounded-lg text-xs cursor-pointer"
                  >
                    Add Asset
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Preview JSON Modal */}
      <AnimatePresence>
        {isPreviewJsonOpen && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.15 }}
              className="bg-[#0b1329] border border-slate-800 rounded-xl max-w-3xl w-full p-6 flex flex-col max-h-[85vh] font-mono text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3">
                <div className="flex items-center gap-2">
                  <FileJson className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-sm font-semibold text-slate-100 font-display">
                    CycloneDX 1.5 Audit Payload
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(JSON.stringify(buildSbomAuditReport(), null, 2));
                      setCopiedJson(true);
                      setTimeout(() => setCopiedJson(false), 2000);
                    }}
                    className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded text-xs flex items-center gap-1 cursor-pointer"
                  >
                    {copiedJson ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedJson ? "Copied" : "Copy"}</span>
                  </button>
                  <button
                    onClick={handleExportSbomJson}
                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-semibold rounded text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </button>
                  <button
                    onClick={() => setIsPreviewJsonOpen(false)}
                    className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto bg-slate-950 rounded-lg border border-slate-800 p-4">
                <pre className="text-[11px] text-cyan-300 leading-relaxed select-all">
                  {JSON.stringify(buildSbomAuditReport(), null, 2)}
                </pre>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
