/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  Send,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  HelpCircle,
  Lock,
  Copy,
  Check,
  Download,
  Trash2,
} from "lucide-react";
import { SbomComponent } from "../types";

interface GeminiAuditorProps {
  sbomContext: SbomComponent[];
  initialPrompt?: string | null;
  onClearInitialPrompt?: () => void;
}

export default function GeminiAuditor({
  sbomContext,
  initialPrompt,
  onClearInitialPrompt,
}: GeminiAuditorProps) {
  const [prompt, setPrompt] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeModel, setActiveModel] = useState<string | null>(null);
  const [response, setResponse] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
      onClearInitialPrompt?.();
    }
  }, [initialPrompt, onClearInitialPrompt]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const templates = [
    {
      title: "Audit Active C-SBOM Inventory",
      text: "Examine our active Cryptographic Software Bill of Materials (C-SBOM). Rank every component by quantum and lifecycle risk (including EOL OpenSSL and draft vs finalized FIPS 203/204/205 standards) and output concrete remediation steps.",
    },
    {
      title: "RSA-2048 & HNDL Deprecation Roadmap",
      text: "Perform a Post-Quantum threat audit on legacy RSA-2048 and ECDHE-P256 deployments. Explain Store-Now-Decrypt-Later exposure and map the NIST/CNSA 2.0 migration timeline.",
    },
    {
      title: "Hybrid X25519MLKEM768 TLS 1.3 Architecture",
      text: "Draft an implementation plan to migrate our TLS 1.3 ingress from ECDHE-RSA to hybrid X25519MLKEM768 and ML-DSA-65 certificates using OpenSSL 3.3+ and oqs-provider.",
    },
  ];

  const runStreamingAudit = async (queryText: string) => {
    if (!queryText.trim() || isLoading) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setIsStreaming(false);
    setResponse("");
    setError(null);
    setActiveModel(null);

    try {
      const res = await fetch("/api/gemini/audit/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: queryText,
          context: sbomContext,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const errPayload = await res.json().catch(() => ({}));
        throw new Error(errPayload.error || "Failed to connect to AI audit stream.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const chunk of lines) {
          const dataLine = chunk
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!dataLine) continue;

          const parsed = JSON.parse(dataLine.slice(6));
          if (parsed.type === "meta") {
            setActiveModel(parsed.model);
          } else if (parsed.type === "delta" && parsed.text) {
            setIsStreaming(true);
            accumulated += parsed.text;
            setResponse(accumulated);
          } else if (parsed.type === "error") {
            throw new Error(parsed.error || "Stream interrupted.");
          }
        }
      }

      if (!accumulated.trim()) {
        setResponse("Audit completed with empty output. Please refine your prompt and retry.");
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "AbortError") return;
      const msg = err instanceof Error ? err.message : "An unexpected error occurred during analysis.";
      setError(msg);
      setResponse(null);
    } finally {
      setIsLoading(false);
      setIsStreaming(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runStreamingAudit(prompt);
  };

  const handleCopyReport = () => {
    if (!response) return;
    navigator.clipboard.writeText(response);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  };

  const handleDownloadReport = () => {
    if (!response) return;
    const blob = new Blob([response], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aegis-pqc-audit-${new Date().toISOString().split("T")[0]}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const parseInlineMarkdown = (text: string): React.ReactNode[] => {
    const parts: React.ReactNode[] = [];
    let currentText = text;
    let keyIdx = 0;

    while (currentText.length > 0) {
      const boldStart = currentText.indexOf("**");
      const codeStart = currentText.indexOf("`");

      if (boldStart === -1 && codeStart === -1) {
        parts.push(<span key={keyIdx++}>{currentText}</span>);
        break;
      }

      if (boldStart !== -1 && (codeStart === -1 || boldStart < codeStart)) {
        if (boldStart > 0) parts.push(<span key={keyIdx++}>{currentText.substring(0, boldStart)}</span>);
        const boldEnd = currentText.indexOf("**", boldStart + 2);
        if (boldEnd !== -1) {
          parts.push(
            <strong key={keyIdx++} className="font-semibold text-white">
              {currentText.substring(boldStart + 2, boldEnd)}
            </strong>
          );
          currentText = currentText.substring(boldEnd + 2);
        } else {
          parts.push(<span key={keyIdx++}>**</span>);
          currentText = currentText.substring(boldStart + 2);
        }
      } else {
        if (codeStart > 0) parts.push(<span key={keyIdx++}>{currentText.substring(0, codeStart)}</span>);
        const codeEnd = currentText.indexOf("`", codeStart + 1);
        if (codeEnd !== -1) {
          parts.push(
            <code
              key={keyIdx++}
              className="bg-slate-900 border border-slate-800 rounded px-1 py-0.5 text-[11px] font-mono text-cyan-300"
            >
              {currentText.substring(codeStart + 1, codeEnd)}
            </code>
          );
          currentText = currentText.substring(codeEnd + 1);
        } else {
          parts.push(<span key={keyIdx++}>`</span>);
          currentText = currentText.substring(codeStart + 1);
        }
      }
    }

    return parts;
  };

  const renderMarkdown = (text: string) => {
    if (!text) return null;

    const lines = text.split("\n");
    let isInsideCodeBlock = false;
    let codeBlockContent: string[] = [];
    let tableRows: string[][] = [];
    const elements: React.ReactNode[] = [];

    const flushTable = (keyPrefix: number) => {
      if (tableRows.length === 0) return;
      const header = tableRows[0];
      const bodyRows = tableRows.slice(1).filter((r) => !r.every((cell) => /^:?-{2,}:?$/.test(cell.trim())));
      elements.push(
        <div key={`tbl-${keyPrefix}`} className="overflow-x-auto my-3 border border-slate-800 rounded-lg">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-900/80 border-b border-slate-800 text-cyan-300">
              <tr>
                {header.map((cell, ci) => (
                  <th key={ci} className="px-3 py-2 font-semibold">
                    {cell.trim()}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {bodyRows.map((row, ri) => (
                <tr key={ri} className="hover:bg-slate-900/40">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-3 py-2 text-slate-300 font-sans">
                      {parseInlineMarkdown(cell.trim())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      tableRows = [];
    };

    lines.forEach((line, idx) => {
      if (line.trim().startsWith("```")) {
        flushTable(idx);
        if (isInsideCodeBlock) {
          isInsideCodeBlock = false;
          elements.push(
            <pre
              key={`code-${idx}`}
              className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 my-3 overflow-x-auto text-xs font-mono text-emerald-400 leading-normal"
            >
              <code>{codeBlockContent.join("\n")}</code>
            </pre>
          );
          codeBlockContent = [];
        } else {
          isInsideCodeBlock = true;
        }
        return;
      }

      if (isInsideCodeBlock) {
        codeBlockContent.push(line);
        return;
      }

      if (line.trim().startsWith("|") && line.trim().endsWith("|")) {
        const cells = line
          .trim()
          .slice(1, -1)
          .split("|");
        tableRows.push(cells);
        return;
      } else if (tableRows.length > 0) {
        flushTable(idx);
      }

      if (line.startsWith("### ")) {
        elements.push(
          <h4
            key={idx}
            className="text-sm font-semibold font-display text-white mt-4 mb-2 border-b border-slate-800 pb-1 flex items-center gap-1.5"
          >
            <ShieldCheck className="h-4 w-4 text-cyan-400 shrink-0" />
            <span>{line.replace("### ", "")}</span>
          </h4>
        );
      } else if (line.startsWith("## ")) {
        elements.push(
          <h3 key={idx} className="text-base font-bold font-display text-cyan-300 mt-5 mb-2">
            {line.replace("## ", "")}
          </h3>
        );
      } else if (line.startsWith("# ")) {
        elements.push(
          <h2 key={idx} className="text-lg font-bold font-display text-white mt-4 mb-2">
            {line.replace("# ", "")}
          </h2>
        );
      } else if (line.trim() === "---") {
        elements.push(<hr key={idx} className="border-slate-800 my-3" />);
      } else if (/^(\d+\.|-|\*)\s+/.test(line.trim())) {
        const cleanText = line.trim().replace(/^(\d+\.|-|\*)\s+/, "");
        elements.push(
          <li key={idx} className="ml-5 list-disc text-slate-300 text-xs leading-relaxed mb-1">
            {parseInlineMarkdown(cleanText)}
          </li>
        );
      } else if (line.trim() === "") {
        elements.push(<div key={idx} className="h-1.5" />);
      } else {
        elements.push(
          <p key={idx} className="text-xs text-slate-300 leading-relaxed mb-1.5">
            {parseInlineMarkdown(line)}
          </p>
        );
      }
    });

    flushTable(lines.length + 1);
    return <div className="space-y-1">{elements}</div>;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" id="gemini-auditor-container">
      {/* Left: Query Input & Quick Templates */}
      <div
        className="lg:col-span-5 bg-slate-900/40 rounded-xl border border-slate-800 p-5 flex flex-col justify-between gap-4 min-h-[540px]"
        id="auditor-input-panel"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-slate-100 font-display tracking-tight">
                AI Cryptographic Auditor
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {sbomContext.length} C-SBOM Assets Linked
            </span>
          </div>

          <p className="text-slate-400 text-xs leading-relaxed">
            Evaluate cryptographic posture, NIST FIPS 203/204/205 migration gaps, or code snippets with live streaming analysis grounded in your active C-SBOM inventory.
          </p>

          <div className="space-y-2" id="templates-section">
            <span className="block text-xs font-medium text-slate-400">
              Audit Presets
            </span>
            <div className="flex flex-col gap-2" id="templates-list">
              {templates.map((tpl, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPrompt(tpl.text)}
                  className="w-full text-left bg-slate-950/60 hover:bg-slate-800/60 border border-slate-800 hover:border-slate-700 p-2.5 rounded-lg text-xs text-slate-300 hover:text-cyan-300 transition-colors flex gap-2 items-center cursor-pointer"
                  id={`template-btn-${i}`}
                >
                  <HelpCircle className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  <span className="truncate">{tpl.title}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3" id="ai-auditor-form">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe your cryptographic architecture, paste a cipher config, or request a C-SBOM audit..."
            className="w-full bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500 transition-colors resize-none h-[130px] leading-relaxed"
            id="prompt-textarea"
            required
          />

          <button
            type="submit"
            disabled={isLoading || !prompt.trim()}
            className="w-full py-2.5 px-4 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 rounded-lg text-xs font-mono font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
            id="ai-submit-btn"
          >
            {isLoading ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>{isStreaming ? "Streaming Audit Report..." : "Analyzing C-SBOM Context..."}</span>
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                <span>Run Cryptographic Audit</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Right: Streaming Response Buffer */}
      <div
        className="lg:col-span-7 bg-slate-900/40 rounded-xl border border-slate-800 p-5 flex flex-col min-h-[540px] max-h-[700px]"
        id="auditor-output-panel"
      >
        <div className="border-b border-slate-800 pb-3 mb-3 flex items-center justify-between gap-3">
          <div className="text-xs font-mono text-slate-300 flex items-center gap-2">
            <span>Audit Report Output</span>
            {activeModel && (
              <span className="text-[11px] text-cyan-400">· {activeModel}</span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyReport}
              disabled={!response}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-mono flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
            >
              {copiedReport ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedReport ? "Copied" : "Copy"}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadReport}
              disabled={!response}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-mono flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export .md</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setResponse(null);
                setError(null);
              }}
              disabled={!response && !error}
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-400 hover:text-slate-200 cursor-pointer disabled:cursor-not-allowed"
              title="Clear Output"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div
          className="flex-1 bg-slate-950 rounded-lg border border-slate-800 p-4 overflow-y-auto"
          id="response-terminal"
        >
          {isLoading && !response ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-cyan-400 font-mono text-xs gap-3 py-16">
              <RefreshCw className="h-7 w-7 animate-spin text-cyan-400" />
              <div className="space-y-1">
                <p className="font-semibold">Evaluating Cryptographic Surface...</p>
                <p className="text-xs text-slate-500 font-sans">
                  Correlating {sbomContext.length} C-SBOM assets against NIST FIPS 203/204/205
                </p>
              </div>
            </div>
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-rose-400 font-mono text-xs gap-3 py-16">
              <AlertTriangle className="h-7 w-7 text-rose-500" />
              <p className="font-semibold">Audit Request Failed</p>
              <p className="text-xs text-slate-400 max-w-md font-sans leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={() => runStreamingAudit(prompt)}
                className="mt-1 px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 rounded-md text-xs font-mono flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry Audit</span>
              </button>
            </div>
          ) : response ? (
            <div className="text-slate-300 leading-relaxed select-text" id="ai-markdown-rendered">
              {renderMarkdown(response)}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-500 text-center py-16 gap-2">
              <Lock className="h-6 w-6 text-slate-700" />
              <p className="text-xs font-mono max-w-xs leading-relaxed">
                Select an audit preset or enter a custom cryptographic query to generate a live report.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
