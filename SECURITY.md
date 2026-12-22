# Security Policy

## Security and PQC Research Scope

Aegis Quantum Lab is a research UI and experimental workflow collection. It includes software-CSPRNG entropy sampling, a subset of NIST SP 800-22 statistical tests, and simulations of quantum-channel and side-channel concepts. It is not a certified cryptographic module, a FIPS-validated implementation, or a physical QRNG.

Production cryptographic operations must use independently audited, standardized implementations and appropriate validation processes (for example, a validated provider or HSM where required). Do not treat this repository's UI, simulations, statistical samples, or labels as proof of algorithm conformance or compliance.

## Reporting Vulnerabilities

Please use GitHub's private vulnerability reporting feature for this repository if it is enabled. If private reporting is unavailable, contact the repository maintainer through a verified contact channel. Do not publish exploit details or secrets in public issues.

No security email address, GPG key, or response-time commitment is published here until the repository owner has verified and approved those details.

## Supported Standards and Implementations

| Standard / Component | Current repository status |
| :--- | :--- |
| NIST FIPS 203 (ML-KEM) | Standard referenced for research; no ML-KEM implementation or FIPS validation is provided by this repository. |
| NIST FIPS 204 (ML-DSA) | Standard referenced for research; no ML-DSA implementation or FIPS validation is provided by this repository. |
| NIST FIPS 205 (SLH-DSA) | Standard referenced for research; no SLH-DSA implementation or FIPS validation is provided by this repository. |
| NIST FIPS 206 Draft (FN-DSA) | Research reference only; no implementation or conformance claim. |
| NIST SP 800-22 | Seven selected statistical tests are implemented as an educational subset; this is not the complete test battery or a validation certification. |
| NIST SP 800-90B | Not implemented. No entropy-source validation or health-test conformance is claimed. |
