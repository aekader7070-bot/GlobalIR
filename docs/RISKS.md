# GIR — Risk Register

| ID | Risk | Likelihood | Impact | Mitigation | Owner | Status |
|----|------|------------|--------|------------|-------|--------|
| R-01 | No Android SDK/emulator/Mac: cannot verify background audio, lock-screen, offline playback, device UI or visual RTL. | High | High | Owner manual device checklist in `OWNER_QUEUE.md` item 2; all device behaviour marked UNVERIFIED. | Owner | Open (owner-only) |
| R-02 | No TTS/LLM API keys: provider quality, cost, alignment and retention terms unverified. | High | High | Swappable providers, on-device fallback, live spike queued in `OWNER_QUEUE.md` item 1. | Owner | Open (owner-only) |
| R-03 | ElevenLabs Arabic pronunciation/alignment poor. | Medium | High | Sentence-level alignment fallback, on-device TTS, circuit breaker, live spike before release. | Owner | Open |
| R-04 | Arabic PDF extraction (disconnected letters, reversed order, presentation forms) unreliable. | High | High | NFKC + bidi normalization, conservative segmentation, manual override; real-corpus test remains owner-bound. | Owner | Open |
| R-05 | Free COGS cap $0.30/month exceeded by provider costs. | Medium | Medium | USD caps checked before TTS/LLM calls, per-job 45-min limit, quotas, circuit breakers, caching. | Agent | Mitigated in code; cost values still UNVERIFIED |
| R-06 | SSRF via URL import. | Medium | High | Scheme/port/host checks, IPv4/IPv6/NAT64 blocking, DNS pinning, redirect revalidation, integration tests. | Agent | Mitigated in code; egress proxy still recommended |
| R-07 | Prompt injection hidden in documents. | Medium | High | Prompt isolation, no tools, citation validation, FACT/interpretation labels, coverage disclosure. | Agent | Mitigated in code; semantic entailment not proven |
| R-08 | Account sharing abuse or false-positive warnings. | Low | Medium | WARN + APPEAL only, hashed-IP audit signal, non-blocking warning, human appeal contact required. | Owner | Mitigated in code; appeal contact pending |
| R-09 | No Expo/EAS account: cannot build an installable cloud APK/AAB. | High | Medium | Owner-only EAS build queued; bundle exports prove source compilation only. | Owner | Open (owner-only) |
| R-10 | SQLite single-instance concurrency under load. | Low | Medium | WAL, transactions, in-process worker; migrate to Postgres if load test fails. | Agent | Accepted for MVP; revisit on scaling |
| R-11 | `npm audit` reports 3 moderate `minimatch` advisories via `@expo/fingerprint`; forcing a fix downgrades Expo to 52. | Medium | Low | CI audit threshold is `high`; dev/build-only transitive path; documented in `docs/ASSUMPTIONS.md` A-15. | Agent | Accepted for RC; revisit on SDK 58 patch |
| R-12 | Encrypted backups unreadable if `GIR_BACKUP_KEY` is lost. | Low | High | Owner-managed secret manager, restore dry-run, key generation instructions in `.env.example` and runbooks. | Owner | Open (owner-only) |
| R-13 | Parser libraries run in-process with size/magic-byte limits only; no malware sandbox. | Medium | High | Size/page limits, body caps, format checks; production parser sandbox/scanning recommended. | Owner | Accepted for MVP; revisit before real-user uploads |
| R-14 | No external cost-anomaly alert delivery; only a `billing.spend_denied` audit event is emitted. | Medium | Medium | Caps are re-checked at queue, LLM call and TTS worker; denials fail closed and are audited. Operator must monitor `audit_log` for this action and set thresholds/alerts. | Owner | Accepted for RC; add monitoring before production |
