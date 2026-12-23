# ⟁ AEGIS // POST-QUANTUM AUDIT LAB

**CRYPTOGRAPHIC INVENTORY · PQC EXPERIMENTS · QUANTUM-CHANNEL SIMULATION**

[![CI](https://github.com/piyyy314/Aegis-Quantum-Security-Suite/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/piyyy314/Aegis-Quantum-Security-Suite/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-3b82f6.svg?style=for-the-badge)](LICENSE)
[![React 19](https://img.shields.io/badge/React-19-61dafb.svg?style=for-the-badge&logo=react)](https://react.dev/)
[![TypeScript 5.8](https://img.shields.io/badge/TypeScript-5.8-3178c6.svg?style=for-the-badge&logo=typescript)](https://www.typescriptlang.org/)
[![NIST PQC](https://img.shields.io/badge/Standards-FIPS%20203%20%2F%20204%20%2F%20205-6d28d9.svg?style=for-the-badge)](https://csrc.nist.gov/projects/post-quantum-cryptography)

*A research suite for cryptographic inventory, post-quantum algorithm experiments, threat modeling, and security audit workflows.*

**Measurement boundary:** software CSPRNG output is not physical QRNG entropy. BB84/QKD and hardware-tampering scenarios are simulations unless independently connected to verified quantum hardware.


---

## Entropy and simulation scope

The current entropy endpoint uses Node.js `crypto.randomBytes`, and the browser path uses Web Crypto `crypto.getRandomValues`. These are cryptographically secure software CSPRNG interfaces, not measurements from a physical quantum-optical QRNG. If the server endpoint fails or returns malformed bits, the UI labels the actual sample source as browser Web Crypto and displays a fallback warning rather than attributing those bits to the server. The Von Neumann and SHA-256 paths are educational post-processing demonstrations, not NIST SP 800-90B conditioning or validation. The BB84/QKD workflow is a simulator; its sample bits/bases are generated for simulation and are not a live quantum channel. Do not describe these outputs as quantum-device entropy or SP 800-90B validated hardware evidence.

## ⚡ Key Capabilities & Modules

### 1. 🛡️ Command Center & Security Operations Center (SOC)
- Real-time cryptographic risk scoring (0-100) based on CNSA 2.0 guidelines.
- Live active threat counter measures for Harvest-Now-Decrypt-Later (HNDL) wire interception.
- Interactive C-SBOM risk distribution telemetry.

### 2. 🧠 AI Cryptographic Auditor (Gemini 4 Hydrogen / Helium)
- Server-side Google Gen AI integration with Gemini 4 Hydrogen and Gemini Helium fallback for automated analysis of Cryptographic Software Bills of Materials (C-SBOM).
- Identifies EOL software (e.g., OpenSSL 1.1.1t), Round 3 draft algorithm mismatches, and deprecated TLS ciphers.
- Generates actionable step-by-step remediation playbooks aligned with CNSA 2.0 timelines (2024–2033).

### 3. 🔑 PQC Keygen & FIPS 203/204/205 C-SBOM Analyzer
- Full interactive key pair generator and wire-size analyzer for:
  - **ML-KEM** (FIPS 203): ML-KEM-512, ML-KEM-768, ML-KEM-1024.
  - **ML-DSA** (FIPS 204): ML-DSA-44, ML-DSA-65, ML-DSA-87.
  - **SLH-DSA** (FIPS 205): SLH-DSA-SHA2-128f, SLH-DSA-SHAKE-256s.
  - **FN-DSA** (FIPS 206 Draft / Falcon-512).
- Export C-SBOM and audit findings directly to standardized JSON (`Aegis_C-SBOM_Export.json`).

### 4. 🛰️ QKD & BB84 Channel Simulator
- Simulates quantum key distribution over fiber-optic lines using the BB84 protocol.
- Interactive Eve eavesdropping injection with Quantum Bit Error Rate (QBER) calculation.
- Automated error estimation and privacy amplification key generation.

### 5. 📡 HNDL Threat Radar (Mosca Quantum Risk Score)
- Calculates organizational exposure to Harvest-Now-Decrypt-Later attacks based on Mosca's Theorem ($x + y > z$).
- Interactive timeline sliders for data confidentiality shelf-life ($x$), migration duration ($y$), and quantum threat time-to-quantum ($z$).

### 6. 🔐 Hybrid TLS 1.3 & X.509 Certificate Builder
- Constructs dual-key hybrid certificates combining classical ECC (P-256/Ed25519) with PQC primitives (ML-KEM-768 / ML-DSA-65).
- Generates compliant OpenSSL 3.3+ diagnostic commands for testing live TLS 1.3 quantum-safe handshakes.

### 7. 🎲 QRNG & NIST SP 800-22 Test Battery (with D3 Line Chart)
- OS/browser CSPRNG entropy acquisition using Node.js `crypto.randomBytes` and Web Crypto `crypto.getRandomValues`; this is **not** a physical quantum-optical QRNG.
- 7 selected NIST SP 800-22 statistical tests (not the full 15-test battery) (Monobit, Block Frequency, Runs, Longest Run, DFT, ApEn, Cusum).
- **D3.js Real-Time Line Chart** visualizing Shannon Entropy ($H$), Min-Entropy ($H_\infty$), and NIST $p$-values across historical sampling ticks.
- Simulated hardware-tampering injection for fault-path demonstrations; SP 800-90B health tests are not implemented.

### 8. ⚡ Side-Channel Analysis & Fault Injection Lab
- Simulates power analysis (SPA/DPA) and timing side-channel leaks in non-constant-time lattice polynomial multiplication.
- Glitch fault injection on NTT (Number Theoretic Transform) coefficient calculations.

### 9. 🌌 GBS Tensor Network Simulator (with D3 Heatmap Matrix)
- Visualizes Gaussian Boson Sampling (GBS) coincidence probability matrices $P(n_i, n_j)$.
- Interactive **D3.js Matrix Heatmap** driven by photon loss rate ($\eta$), squeezing parameter ($r$), mode count ($N$), and SVD bond dimension truncation ($D$).
- Demonstrates how high photon loss destroys quantum entanglement entropy and allows classical supercomputers to spoof quantum supremacy.

---

## 🛠️ Architecture & Tech Stack

- **Frontend**: React 19, TypeScript 5.7, Vite 6, Tailwind CSS v4.
- **Data Visualization**: D3.js v7 (Heatmap matrices, multi-series time-series line charts, spectrum bars).
- **Icons & Motion**: Lucide React, Framer Motion (`motion/react`).
- **Backend API**: Node.js, Express, Google Gen AI SDK (`@google/genai`).
- **Crypto Standards**: NIST FIPS 203 (ML-KEM), FIPS 204 (ML-DSA), FIPS 205 (SLH-DSA), NIST SP 800-22, CNSA 2.0. SP 800-90B health-test conformance is not implemented.

---

## 🚀 Quick Start

### Prerequisites
- **Node.js**: v18.0.0 or higher
- **npm**: v9.0.0 or higher

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/piyyy314/Aegis-Quantum-Security-Suite.git
   cd Aegis-Quantum-Security-Suite
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Set up environment variables (optional for AI audit capabilities):
   ```bash
   cp .env.example .env
   # Add your GEMINI_API_KEY if desired
   ```

4. Start the development server:
   ```bash
   npm run dev
   ```

5. Open your browser and navigate to:
   ```
   http://localhost:3000
   ```

---

## 🧪 Verification Commands

To verify a live quantum-safe TLS 1.3 endpoint configured with OpenSSL 3.3+ and `oqs-provider`:

```bash
openssl s_client -connect your-ingress-domain.com:443 \
  -groups mlkem768:x25519 -tls1_3 -v
```

Expected output:
```text
Peer signature algorithms: ECDSA+SHA256:Ed25519:ML-DSA-65
Server Temp Key: ML-KEM-768, 1184 bits (hybrid with X25519)
```

To verify local `liboqs` standardized FIPS 203 support:
```bash
python3 -c "import oqs; print('ML-KEM-768' in oqs.get_enabled_kem_mechanisms())"
# Output: True
```

---

## 📄 License

Distributed under the Apache 2.0 License. See [`LICENSE`](LICENSE) for details.
