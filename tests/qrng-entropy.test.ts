import assert from "node:assert/strict";
import test from "node:test";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { sampleEntropyBitstream } from "../src/components/QrngEntropyLab";

const deterministicCrypto = {
  getRandomValues<T extends ArrayBufferView>(array: T): T {
    new Uint8Array(array.buffer, array.byteOffset, array.byteLength).fill(0xaa);
    return array;
  },
  subtle: webcrypto.subtle,
} as unknown as Crypto;

const response = (bits: unknown, ok = true, status = ok ? 200 : 503) =>
  ({ ok, status, json: async () => ({ bits }) }) as Response;

test("server CSPRNG bits feed the Von Neumann extractor", async () => {
  const serverBits = "0110".repeat(128);
  const result = await sampleEntropyBitstream(
    "SERVER_CSPRNG",
    "VON_NEUMANN",
    false,
    async () => response(serverBits),
    deterministicCrypto,
  );
  assert.equal(result.bits, "01".repeat(128));
  assert.equal(result.sourceUsed, "SERVER_CSPRNG");
  assert.equal(result.warning, undefined);
});

test("server CSPRNG raw path returns validated bits, not a zero buffer", async () => {
  const serverBits = "10110010".repeat(64);
  const result = await sampleEntropyBitstream(
    "SERVER_CSPRNG",
    "RAW_UNCONDITIONED",
    false,
    async () => response(serverBits),
    deterministicCrypto,
  );
  assert.equal(result.bits, serverBits);
  assert.equal(result.sourceUsed, "SERVER_CSPRNG");
});

test("non-OK server response falls back to browser CSPRNG", async () => {
  const result = await sampleEntropyBitstream(
    "SERVER_CSPRNG",
    "RAW_UNCONDITIONED",
    false,
    async () => response("", false),
    deterministicCrypto,
  );
  assert.equal(result.bits, "10101010".repeat(64));
  assert.equal(result.sourceUsed, "WEB_CRYPTO");
  assert.match(result.warning ?? "", /fallback was used/);
});

test("malformed server bits fall back to browser CSPRNG", async () => {
  const result = await sampleEntropyBitstream(
    "SERVER_CSPRNG",
    "RAW_UNCONDITIONED",
    false,
    async () => response("not-bits"),
    deterministicCrypto,
  );
  assert.equal(result.bits, "10101010".repeat(64));
  assert.equal(result.sourceUsed, "WEB_CRYPTO");
  assert.match(result.warning ?? "", /malformed entropy bits/);
});

test("SHA-256 conditioning always returns 512 output bits", async () => {
  const result = await sampleEntropyBitstream(
    "SERVER_CSPRNG",
    "SHA256_CONDITIONER",
    false,
    async () => response("0101".repeat(128)),
    deterministicCrypto,
  );
  assert.equal(result.bits.length, 512);
  assert.match(result.bits, /^[01]+$/);
  assert.equal(result.sourceUsed, "SERVER_CSPRNG");
});

test("fault injection remains a deterministic test pattern", async () => {
  const result = await sampleEntropyBitstream(
    "WEB_CRYPTO",
    "RAW_UNCONDITIONED",
    true,
    async () => response(""),
    deterministicCrypto,
  );
  assert.equal(result.bits.length, 512);
  assert.equal(result.bits.slice(0, 8), "11111110");
  assert.equal(result.sourceUsed, "FAULT_INJECTION");
  assert.match(result.warning ?? "", /no entropy source was sampled/);
});

test("security policy does not claim unsupported FIPS or SP 800-90B validation", () => {
  const policy = readFileSync(new URL("../SECURITY.md", import.meta.url), "utf8");
  assert.doesNotMatch(policy, /Fully Supported/);
  assert.match(policy, /no ML-KEM implementation or FIPS validation/i);
  assert.match(policy, /NIST SP 800-90B\s*\|\s*Not implemented/i);
  assert.doesNotMatch(policy, /security@aegis-quantum\.org|0xAEG1S2024PQC/);
});

test("biased optical source is explicitly labeled as a simulation", async () => {
  const result = await sampleEntropyBitstream(
    "BIASED_OPTICAL",
    "RAW_UNCONDITIONED",
    false,
    async () => response(""),
    deterministicCrypto,
  );
  assert.equal(result.sourceUsed, "BIASED_OPTICAL");
  assert.match(result.warning ?? "", /not physical optical entropy/);
});
