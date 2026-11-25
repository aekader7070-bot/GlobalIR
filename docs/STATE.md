# GIR — State File (source of truth)

Updated at each slice heartbeat. Claims without evidence under `docs/evidence/` are UNVERIFIED.

## Current phase

Phase 5 — Release Candidate delivered. Source RC is complete, independently verified PASS, and tagged locally as `v0.1.0-rc1` at `aafd8d2f09bc1e18fa7cccb9a8cd81c03a59bf92`. No publication, deployment or real-user testing was performed.

## Slice in progress

None. All eight Phase 3 slices are complete. Owner-only and environment-bound items remain parked in `OWNER_QUEUE.md`.

## Done (with evidence)

- Phase 0 bootstrap: workspaces, tsconfig, `.gitignore`, CI, state files, licence inventory. Evidence: `docs/evidence/license-inventory.md`, `.github/workflows/ci.yml`.
- Phase 1 evidence/spikes: `docs/01_evidence.md`; Expo SDK 58 package/type verification; stack choice in D-01; live provider quality and device behaviour explicitly UNVERIFIED and owner-queued.
- Phase 2 spec/architecture: decisions, assumptions, privacy/security matrix, runbooks, account-sharing policy, store drafts and privacy draft.
- Phase 3 slices: auth/CI, import/parsing, TTS/player, offline, metering/consent, library, cited summaries, account export/deletion, hardening.
- Security remediation: scoped consent, worker recheck, USD caps, LLM breaker, trusted-proxy IP handling, refresh-family revocation, mobile cache purge, encrypted backups, NAT64 SSRF fix and redirect harness. Evidence: `docs/SECURITY_REVIEW.md`, `docs/evidence/test.log`, `docs/evidence/backup-restore.log`.
- Quality gates at final source: typecheck, 87 tests (core 49 / API 33 / mobile 5), build, Android + iOS bundle exports, licences, dependency audit and secret scan. Evidence: `docs/evidence/{typecheck,test,build,mobile-export,mobile-export-ios,licenses,audit,secret-scan}.log`.
- Post-verifier hardening: spend-cap denials now emit `billing.spend_denied` audit events; caps are re-checked in the TTS worker and before LLM calls, with regression tests. External alert delivery remains an operator task (R-14).
- Documentation: `docs/HANDOFF.md`, `docs/RUNBOOKS.md`, `docs/STORE_LISTINGS.md`, `docs/PRIVACY_POLICY_DRAFT.md`, `docs/ACCOUNT_SHARING_POLICY.md`, `OWNER_QUEUE.md`.

## Next

1. Owner executes `OWNER_QUEUE.md` items in order: live provider spike, device tests, EAS build, security configuration, legal/store steps, appeal contact, key rotation and the email/notification decision (item 10).
2. Agent updates evidence and docs when the owner returns results. No automatic publication, payment or real-user data is enabled.

## Blocked (owner-queued, not blocking RC delivery)

- No Android SDK/emulator/Mac: background audio, lock-screen controls, offline playback, interruptions and visual RTL remain UNVERIFIED.
- No TTS/LLM keys: provider quality, alignment, latency, cost, DPA/no-training terms remain UNVERIFIED.
- No Expo/EAS account: no installable cloud binary was produced.
- No store/legal authority: nothing was published; privacy and store drafts require owner review.

## Heartbeat — 2026-11-20 17:45 local

Applied all verifier/security fixes; added regression tests, encrypted backup lifecycle scripts, store/privacy/runbook docs and CI audit/secret scan. Regenerated every evidence log from the final source. `npm run typecheck`, `npm test`, `npm run build`, both Expo exports, `npm run licenses`, `npm run audit` and `npm run secret-scan` all exited 0. Independent verifier re-check requested; local commit and RC tag follow after sign-off.

## Heartbeat — 2026-11-20 18:00 local

Independent verifier returned PASS with four pre-tag conditions. Implemented spend-denial audit events plus worker-side cap recheck (new API regression tests), removed the non-deterministic licence timestamp, and corrected the tag claim in `HANDOFF.md`. Final source now has 87 passing tests. Regenerated evidence, signed all gates and created the local annotated `v0.1.0-rc1` tag at `aafd8d2f09bc1e18fa7cccb9a8cd81c03a59bf92`.

## Heartbeat — 2026-11-20 18:15 local (final)

Verifier re-checked the tagged state and appended a final closure addendum: **PASS**, no blockers. All 8 commands passed at the tag (87 tests, fresh bundle hashes, deterministic licence generation, audit 0 high/critical, secret scan 0/0). Device, live-provider, EAS/store/legal and external-alert items remain explicitly UNVERIFIED and owner-only in `OWNER_QUEUE.md`. RC delivery is complete; no further work without owner results.

## Heartbeat — 2026-11-23 local

Mapped the owner's 14-item image checklist to code/docs and created `docs/CHECKLIST_MAPPING.md` with status, residual gap, owner/agent responsibility and A/B/C importance. No code changed and the RC tag remains `v0.1.0-rc1`; gates were not reopened. The mapping exposed no explicit owner step for email delivery or user notifications, so `OWNER_QUEUE.md` item 10 was added. Importance key: A = release blocker, B = before real use, C = conditional/later. Note: `git status` shows pre-existing uncommitted code/config changes in the working tree (dotenv/vite/mobile web deps and related files); they were not touched by this mapping and are not part of the tagged RC evidence.

## Heartbeat — 2026-11-23 local (operational readiness)

Added an operational-readiness score to `docs/CHECKLIST_MAPPING.md`: ≈36% today (≈39% excluding conditional payments), ≈75–81% after the production-security bundle, ≈82–88% after device testing, ≈86–92% after final privacy/appeal, ≈89–96% after email/notifications, 100% if payments are activated. Decided priority: production runway first. Created `docs/PRODUCTION_DEPLOY_RUNBOOK.md` (prepared only, not executed) with exact VPS/systemd/Caddy/TLS/backup/audit steps, and linked it from `OWNER_QUEUE.md` item 7. No code changed; RC tag and gates unchanged.

## Last evidence

- `docs/evidence/test.log`: core 49 / API 33 / mobile 5 passing.
- `docs/evidence/secret-scan.log`: 0 production matches, 0 unexpected `.env` files.
- `docs/evidence/audit.log`: 0 high/critical advisories; 3 moderate advisories accepted as R-11/A-15.
- `docs/evidence/backup-restore.log`: encrypted backup, dry-run guard, restore, user purge and retention prune succeed.
- `docs/evidence/verifier-final-report.md`: PASS at tagged commit; final closure addendum confirms all pre-tag conditions closed.
