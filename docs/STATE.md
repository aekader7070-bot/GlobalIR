# GIR — State File (source of truth)

Updated at each slice heartbeat. Claims without evidence under `docs/evidence/` are UNVERIFIED.

## Current phase

Phase 5 — Release Candidate. Source RC is complete; the independent verifier re-check and local `v0.1.0-rc1` tag are being finalised. No publication, deployment or real-user testing was performed.

## Slice in progress

None. All eight Phase 3 slices are complete. Owner-only and environment-bound items remain parked in `OWNER_QUEUE.md`.

## Done (with evidence)

- Phase 0 bootstrap: workspaces, tsconfig, `.gitignore`, CI, state files, licence inventory. Evidence: `docs/evidence/license-inventory.md`, `.github/workflows/ci.yml`.
- Phase 1 evidence/spikes: `docs/01_evidence.md`; Expo SDK 58 package/type verification; stack choice in D-01; live provider quality and device behaviour explicitly UNVERIFIED and owner-queued.
- Phase 2 spec/architecture: decisions, assumptions, privacy/security matrix, runbooks, account-sharing policy, store drafts and privacy draft.
- Phase 3 slices: auth/CI, import/parsing, TTS/player, offline, metering/consent, library, cited summaries, account export/deletion, hardening.
- Security remediation: scoped consent, worker recheck, USD caps, LLM breaker, trusted-proxy IP handling, refresh-family revocation, mobile cache purge, encrypted backups, NAT64 SSRF fix and redirect harness. Evidence: `docs/SECURITY_REVIEW.md`, `docs/evidence/test.log`, `docs/evidence/backup-restore.log`.
- Quality gates at final source: typecheck, 85 tests (core 49 / API 31 / mobile 5), build, Android + iOS bundle exports, licences, dependency audit and secret scan. Evidence: `docs/evidence/{typecheck,test,build,mobile-export,mobile-export-ios,licenses,audit,secret-scan}.log`.
- Documentation: `docs/HANDOFF.md`, `docs/RUNBOOKS.md`, `docs/STORE_LISTINGS.md`, `docs/PRIVACY_POLICY_DRAFT.md`, `docs/ACCOUNT_SHARING_POLICY.md`, `OWNER_QUEUE.md`.

## Next

1. Owner executes `OWNER_QUEUE.md` items in order: live provider spike, device tests, EAS build, security configuration, legal/store steps, appeal contact and key rotation.
2. Agent updates evidence and docs when the owner returns results. No automatic publication, payment or real-user data is enabled.

## Blocked (owner-queued, not blocking RC delivery)

- No Android SDK/emulator/Mac: background audio, lock-screen controls, offline playback, interruptions and visual RTL remain UNVERIFIED.
- No TTS/LLM keys: provider quality, alignment, latency, cost, DPA/no-training terms remain UNVERIFIED.
- No Expo/EAS account: no installable cloud binary was produced.
- No store/legal authority: nothing was published; privacy and store drafts require owner review.

## Heartbeat — 2026-11-20 17:45 local

Applied all verifier/security fixes; added regression tests, encrypted backup lifecycle scripts, store/privacy/runbook docs and CI audit/secret scan. Regenerated every evidence log from the final source. `npm run typecheck`, `npm test`, `npm run build`, both Expo exports, `npm run licenses`, `npm run audit` and `npm run secret-scan` all exited 0. Independent verifier re-check requested; local commit and RC tag follow after sign-off.

## Last evidence

- `docs/evidence/test.log`: core 49 / API 31 / mobile 5 passing.
- `docs/evidence/secret-scan.log`: 0 production matches, 0 unexpected `.env` files.
- `docs/evidence/audit.log`: 0 high/critical advisories; 3 moderate advisories accepted as R-11/A-15.
- `docs/evidence/backup-restore.log`: encrypted backup, dry-run guard, restore, user purge and retention prune succeed.
