# GIR — Changelog

## v0.1.0-rc1 — 2026-11-20

- Backend API: auth (scrypt, JWT, rotating refresh with family revocation), scoped consent, imports, TTS jobs with alignment, byte-range audio, usage metering, cited AI summaries, collections, account export/deletion, audit log and rate limits.
- Security remediation: socket-peer client IP with explicit trusted proxies; scoped consent enforced in routes and worker; USD caps before TTS/LLM calls; LLM circuit breaker; NAT64 SSRF checks; redirect-to-private-IP integration tests; audio path boundary check; refresh-reuse/ logout/ consent-denial audit events; account-sharing warning.
- Mobile: Arabic-first RTL UI with ar/fr/en strings, background/lock-screen player controls, speed/skip/sleep timer, progress/highlight sync, per-sentence language override, resumable offline downloads, collections/history/progress UI, on-device fallback, local cache purge on logout/delete, export-file cleanup and server-URL safety.
- Backups: AES-256-GCM encrypted archives using `VACUUM INTO`, nested audio restore, `--confirm` guards, retention pruning and account-deletion purge scripts.
- Quality: 87 tests (core 49, API 33, mobile 5), typecheck, build, Android/iOS bundle exports, licence inventory, dependency audit, fail-closed secret scan and encrypted backup/restore evidence.
- Post-verifier hardening: `billing.spend_denied` audit events, worker-side USD cap recheck, deterministic licence inventory and final verifier sign-off.
- Local annotated tag `v0.1.0-rc1` created at `aafd8d2f09bc1e18fa7cccb9a8cd81c03a59bf92`; final verifier closure addendum PASS.
- Docs: evidence, decisions, assumptions, runbooks, account-sharing policy, AR/FR/EN store listings, privacy-policy draft, HANDOFF and final owner queue.

## Unreleased before rc1

- Earlier vertical slices: core domain logic, API routes, mobile scaffold and screens, CI skeleton.

## Released

- None. The RC is local and unpublished; no store or public deployment was performed.
