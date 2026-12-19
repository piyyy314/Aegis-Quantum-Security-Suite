import express from "express";
import path from "path";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "50mb" }));

  // Live server telemetry & health check endpoint
  app.get("/api/health", (_req, res) => {
    const mem = process.memoryUsage();
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      rssMb: Math.round(mem.rss / 1024 / 1024),
      heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
      nodeVersion: process.version,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Real CSPRNG entropy endpoint backed by Node.js crypto.randomBytes
  app.get("/api/qrng/entropy", (req, res) => {
    const requestedBytes = Math.min(Math.max(Number(req.query.bytes) || 64, 16), 512);
    const buffer = crypto.randomBytes(requestedBytes);
    const bits = Array.from(buffer)
      .map((byte) => byte.toString(2).padStart(8, "0"))
      .join("");
    res.json({
      bytes: requestedBytes,
      bits,
      hex: buffer.toString("hex").toUpperCase(),
      sha256: crypto.createHash("sha256").update(buffer).digest("hex").toUpperCase(),
      timestamp: new Date().toISOString(),
    });
  });

  // Real SHA-256 verification endpoint for FIM & C-SBOM artifacts
  app.post("/api/crypto/digest", (req, res) => {
    const { payload } = req.body ?? {};
    if (typeof payload !== "string") {
      return res.status(400).json({ error: "String payload is required." });
    }
    const sha256 = crypto.createHash("sha256").update(payload, "utf8").digest("hex");
    const sha3_256 = crypto.createHash("sha3-256").update(payload, "utf8").digest("hex");
    res.json({
      sha256,
      sha3_256,
      byteLength: Buffer.byteLength(payload, "utf8"),
      timestamp: new Date().toISOString(),
    });
  });

  const buildAuditorSystemInstruction = () => `You are Aegis-AI, an elite Post-Quantum Cryptography (PQC) auditor and cybersecurity engineer.
Your goal is to evaluate the user's cryptographic queries, legacy code blocks, or C-SBOM software dependencies, and provide an authoritative, technical risk report.
Your response MUST be structured, accurate, and directly cover:
- Cryptographic risk of the current state (RSA, ECC, AES key sizes, draft vs finalized implementations, EOL libraries like OpenSSL 1.1.1).
- NIST Post-Quantum Cryptography standards finalized August 2024: FIPS 203 (ML-KEM / Kyber), FIPS 204 (ML-DSA / Dilithium), FIPS 205 (SLH-DSA / SPHINCS+), and draft FN-DSA (Falcon), plus NSA CNSA 2.0 timelines.
- Concrete migration architecture (e.g., X25519MLKEM768 hybrid key exchange, OpenSSL 3.3+ with oqs-provider, liboqs v0.11.0+).
- Actionable remediation steps ordered by priority.

Format your output in clean Markdown with clear section headers, concise bullet points, and code/config blocks where helpful.`;

  // Streaming Gemini PQC Security Audit Endpoint (SSE via Interactions API)
  app.post("/api/gemini/audit/stream", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        error: "GEMINI_API_KEY is not configured on the server. Please configure it in Settings > Secrets.",
      });
    }

    const { prompt, context } = req.body ?? {};
    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ error: "Prompt is required." });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { "User-Agent": "aistudio-build" },
      },
    });

    const input = `User Query: ${prompt}\n\nActive Security Context (C-SBOM & Telemetry):\n${JSON.stringify(context ?? {}, null, 2)}`;
    const systemInstruction = buildAuditorSystemInstruction();
    const modelsToTry = ["gemini-4-hydrogen", "gemini-helium"];

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");

    let streamed = false;
    let lastError: unknown = null;

    for (const modelName of modelsToTry) {
      try {
        const stream = await ai.interactions.create({
          model: modelName,
          input,
          system_instruction: systemInstruction,
          stream: true,
          store: false,
        });

        res.write(`data: ${JSON.stringify({ type: "meta", model: modelName })}\n\n`);

        for await (const event of stream) {
          if (event.event_type === "step.delta" && event.delta?.type === "text" && event.delta.text) {
            streamed = true;
            res.write(`data: ${JSON.stringify({ type: "delta", text: event.delta.text })}\n\n`);
          }
        }

        res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
        res.end();
        return;
      } catch (err) {
        lastError = err;
        if (streamed) {
          const message = err instanceof Error ? err.message : String(err);
          res.write(`data: ${JSON.stringify({ type: "error", error: message })}\n\n`);
          res.end();
          return;
        }
      }
    }

    const message = lastError instanceof Error ? lastError.message : "Failed to receive a response from Gemini AI.";
    res.write(`data: ${JSON.stringify({ type: "error", error: message })}\n\n`);
    res.end();
  });

  // Non-streaming Gemini PQC Security Audit Endpoint (Interactions API)
  app.post("/api/gemini/audit", async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error: "GEMINI_API_KEY is not configured on the server. Please configure it in Settings > Secrets.",
        });
      }

      const { prompt, context } = req.body ?? {};
      if (!prompt || typeof prompt !== "string") {
        return res.status(400).json({ error: "Prompt is required." });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { "User-Agent": "aistudio-build" },
        },
      });

      const input = `User Query: ${prompt}\n\nActive Security Context (C-SBOM & Telemetry):\n${JSON.stringify(context ?? {}, null, 2)}`;
      const systemInstruction = buildAuditorSystemInstruction();
      const modelsToTry = ["gemini-4-hydrogen", "gemini-helium"];

      let outputText: string | undefined;
      let usedModel = modelsToTry[0];
      let lastError: unknown = null;

      for (const modelName of modelsToTry) {
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const interaction = await ai.interactions.create({
              model: modelName,
              input,
              system_instruction: systemInstruction,
              store: false,
            });
            if (interaction.output_text) {
              outputText = interaction.output_text;
              usedModel = modelName;
              break;
            }
          } catch (err: unknown) {
            lastError = err;
            const errStr = err instanceof Error ? err.message : String(err);
            const isTransient = errStr.includes("503") || errStr.includes("429") || errStr.includes("high demand");
            if (isTransient && attempt < 2) {
              await new Promise((r) => setTimeout(r, attempt * 1000));
            } else {
              break;
            }
          }
        }
        if (outputText) break;
      }

      if (!outputText) {
        const errMsg = lastError instanceof Error ? lastError.message : String(lastError);
        const is503 = errMsg.includes("503") || errMsg.includes("high demand");
        return res.status(is503 ? 503 : 500).json({
          error: is503
            ? "The Gemini AI model is currently experiencing temporary high demand (503). Please try again shortly."
            : errMsg || "Failed to receive a response from Gemini AI.",
        });
      }

      res.json({ text: outputText, model: usedModel });
    } catch (err: unknown) {
      console.error("Gemini API Error:", err);
      const errMsg = err instanceof Error ? err.message : String(err);
      const is503 = errMsg.includes("503") || errMsg.includes("high demand");
      res.status(is503 ? 503 : 500).json({
        error: is503
          ? "The Gemini AI model is currently experiencing temporary high demand (503). Please try again shortly."
          : errMsg || "An error occurred during Gemini AI analysis.",
      });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start full-stack server:", err);
});
