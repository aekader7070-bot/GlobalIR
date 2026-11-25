# GIR — Release Candidate Handoff

**Version:** 0.1.0-RC1 (annotated local tag `v0.1.0-rc1` at commit `aafd8d2f09bc1e18fa7cccb9a8cd81c03a59bf92`)  
**Date:** 2026-11-20  
**Status:** Source RC accepted by independent verifier (`docs/evidence/verifier-final-report.md`, final closure addendum: PASS). **Not published, not deployed, no real keys, no real user data.**

---

## 1. One-page status summary

GIR MVP is implemented as a TypeScript monorepo with a provider-independent core, a Hono/Node API with SQLite persistence and background TTS jobs, and an Expo/React Native Arabic-first mobile app. All eleven MVP MUST areas have a code path: imports, TTS with alignment, offline downloads, quota/metering, library, cited AI summaries, accounts/consent/deletion/export, Arabic-first RTL behaviour, swappable providers with circuit breakers, backend jobs/rate limits/audit/backups, and automated tests/CI/security work.

Automated evidence at RC: **87 tests pass** (core 49, API 33, mobile 5), plus typecheck, TypeScript build, Android and iOS Expo bundle exports, license inventory, dependency audit, secret-pattern scan, and encrypted backup/restore/purge simulation. Independent security and verifier reviews were performed; the fixes from both are implemented and re-tested.

What remains is owner-only or environment-bound: live provider keys/spike, physical-device audio/RTL tests, EAS cloud build, store/legal steps, production secrets/proxy/backup configuration and an appeal contact. These are prepared in `OWNER_QUEUE.md`. No claim of live provider quality, device behaviour or legal compliance is made.

---

## 2. What was built

### Mobile (`apps/mobile`)
- Expo SDK 58 / React Native 0.88 / TypeScript; typed navigation with auth/consent root remount.
- Screens: auth, consent, library, import, document reader, player, account, settings.
- Auth: scrypt-backed API tokens in SecureStore, refresh rotation, consent gate, server URL configuration with HTTPS warning and old-server logout before host switch.
- Player: `expo-audio` background mode, lock-screen metadata, speed/skip/sleep timer, progress sync and word/sentence highlight sync from alignment data.
- Offline: resumable `expo-file-system` downloads; local MP3 playback; cache purge on logout/account deletion.
- Library: search, collections, history filter, progress badge and “listen from here” resume.
- Arabic-first: ar/fr/en strings, RTL mirroring, mixed-language rendering, per-sentence language override, on-device `expo-speech` fallback on any generation failure.
- Account: export with raw-text JSON parsing and cache cleanup, deletion, consent withdrawal, sharing warning, USD/quota display.

### Backend (`apps/api`)
- Hono API with Zod validation, CORS allowlist, body limits, per-IP/per-user rate limits, audit log, request IDs and no-store headers.
- Auth: scrypt, HS256 JWT access tokens with version checks, rotating refresh tokens with reuse detection and full token-family revocation.
- Import: PDF (Arabic extraction fixes), EPUB, TXT, pasted text and URL articles with SSRF protection, DNS pinning and redirect revalidation.
- TTS: queued jobs, ElevenLabs adapter with word timestamps, alignment conversion, per-chapter audio storage, byte-range streaming, sentence-level fallback, circuit breaker and worker consent recheck.
- Summaries: OpenAI-compatible adapter, prompt-injection isolation, valid-citation filtering, FACT vs AI-interpretation labels, coverage disclosure and circuit breaker.
- Metering: estimate before generation, quota reservations, usage ledger, USD caps (user and global) checked before outbound provider calls, speed-independent quota.
- Backups: encrypted AES-256-GCM archives, consistent SQLite snapshots, retention pruning, nested audio restore and account-deletion purge script.
- Release packaging: runbooks, AR/FR/EN store listings, privacy-policy draft, account-sharing policy and fail-closed CI audit/secret scan.

### Core (`packages/core`)
Normalisation/Arabic presentation-form cleanup, language detection, segmentation, quota/cost estimation, SSRF validation, citation validation.

---

## 3. Architecture summary

```
Mobile (Expo/RN) ──HTTPS──> Hono API ──> Store (SQLite WAL) ──> audio files
      │                         │              │
      │                         ├─> TtsProvider (ElevenLabs | disabled)
      │                         ├─> LlmProvider (OpenAI-compatible | disabled)
      │                         └─> JobRunner + CircuitBreaker + metering
      └─> on-device expo-speech fallback (no provider key, no quota)
```

- One API instance; in-process worker; in-memory rate limiter. No microservices.
- Provider choice is made per document/voice profile, never per paragraph, so the voice stays constant.
- Secrets exist only in server environment variables. The mobile bundle contains no provider keys.
- Audio assets are stored under `data/audio/<userId>/<documentId>/<chapterId>.mp3`; access is ownership-checked and path-relative validated.

---

## 4. How to run and test

Prerequisites: Node 24 (Node >=22.5 works for most scripts), npm, no external services required for tests.

```powershell
npm ci
npm run typecheck
npm test
npm run build
npm run export -w @gir/mobile
cd apps/mobile; npx expo export --platform ios; cd ../..
npm run licenses
```

Start the API locally:

```powershell
copy .env.example .env
# set JWT_SECRET if you want a stable dev secret; leave provider keys empty for on-device fallback
npm run dev:api
```

Start the mobile app:

```powershell
npm run start:mobile
```

On a physical device, set the server URL in Settings to a reachable HTTPS endpoint (plain HTTP only for trusted local development). Full manual checks are in `OWNER_QUEUE.md` item 2.

Encrypted backup operations (key from secret manager, never a repo file):

```powershell
$env:GIR_BACKUP_KEY = "<base64 of 32 random bytes>"
npm run backup
npm run restore -- backups/<archive>.girbackup ./data --confirm
npm run backup:prune -- ./backups 7 --confirm
npm run backup:purge-user -- <archive>.girbackup <userId> --confirm
```

---

## 5. Evidence

| Evidence | Path |
|---|---|
| Independent verifier report (pre-fix FAIL; fixes recorded below) | `docs/evidence/verifier-report.md` |
| Independent security review | `docs/SECURITY_REVIEW.md` |
| Typecheck | `docs/evidence/typecheck.log` |
| Tests | `docs/evidence/test.log` |
| TypeScript build | `docs/evidence/build.log` |
| Android / iOS bundle exports | `docs/evidence/mobile-export.log`, `docs/evidence/mobile-export-ios.log` |
| Licence inventory | `docs/evidence/license-inventory.md`, `docs/evidence/licenses.log` |
| Encrypted backup/restore/purge | `docs/evidence/backup-restore.log` |
| Secret-pattern scan | `docs/evidence/secret-scan.log` |
| Dependency audit | `docs/evidence/audit.log` |
| Independent verifier re-check + final closure addendum (PASS) | `docs/evidence/verifier-final-report.md` |

---

## 6. Decisions deserving owner review

- **D-02 provider choice:** ElevenLabs + OpenAI-compatible adapters are wiring, not a quality verdict. Review after the live spike.
- **D-05 quotas/costs:** free 60 min/month, pro 1200, max 45 min/job, $0.20/1k chars and $0.002/1k tokens are configuration assumptions, not measured prices.
- **D-09 single instance:** SQLite + in-process queue is an MVP choice. Revisit if concurrency/load tests fail or horizontal scaling is needed.
- **Backup encryption:** RC requires `GIR_BACKUP_KEY`; archives are unreadable without it. The key is owner-managed and outside the repository.
- **Account sharing:** WARN + APPEAL only, no automatic suspension. The appeal channel must be appointed by the owner.

Full log: `docs/DECISIONS.md`. Assumptions: `docs/ASSUMPTIONS.md`.

---

## 7. Known limits and explicitly UNVERIFIED items

- **No installable binary was produced.** EAS/Expo account and cloud build are owner-only. Bundle exports prove source compilation, not device execution.
- **Real-device behaviour is UNVERIFIED:** background audio, lock-screen controls, offline MP3 playback, interruption handling, visual RTL/bidi rendering, runtime RTL restart behaviour.
- **Live provider behaviour is UNVERIFIED:** Arabic pronunciation, word alignment, latency p50/p95, actual cost per audio hour, zero-retention/no-training terms, DPA evidence.
- **Parser sandboxing/malware scanning is not implemented** in-process. Size/page limits and magic-byte checks exist; production should use a resource-limited parser worker/service.
- **In-memory rate limits and circuit breakers reset on restart** and are single-instance only.
- **Legal/policy claims in `docs/01_evidence.md` are UNVERIFIED** without source URLs/access dates; the privacy draft is not legal advice.
- **Accessibility pass is code-level only** (labels, contrast-aware palette, mirrored layouts, dynamic-type-friendly sizes); no screen-reader/device audit was possible here.
- **Load test of the job queue is not performed** with real providers; the queue is deterministic in tests only.
- **NAT64 SSRF prefixes are now blocked, but an egress proxy allowlist is still recommended for production.**
- **Dependency audit:** `npm audit --omit=dev --audit-level=high` exits 0, but three moderate transitive `minimatch` advisories remain via `@expo/fingerprint`; forcing a fix would downgrade Expo to SDK 52. Recorded as R-11/A-15 and left for a patch release.
- **External cost alerting:** spend-cap denials emit `billing.spend_denied` audit events and fail closed at queue, LLM call and TTS worker time, but no external alert is sent; the operator must monitor the audit log (R-14).
- **Owner's 14-item checklist:** mapped in `docs/CHECKLIST_MAPPING.md` to code/docs, status, residual gap, responsibility and importance. No code changed; email sending and user push notifications are not implemented and are now queued in `OWNER_QUEUE.md` item 10.

---

## 8. Observed costs

No provider calls were made; provider spend observed is **$0.00**. Configuration caps are global $100/month, free user $0.30/month, pro user $30/month, checked before TTS/LLM calls. Licences scanned: see `docs/evidence/license-inventory.md`. No paid accounts or subscriptions were enabled.

---

## 9. Next 30 days (owner-driven)

1. Rotate any credential pasted into chat; set production secrets in env/secret manager only.
2. Run the live TTS/LLM spike and record source URLs, access dates, quality notes and measured costs.
3. Device-test audio, offline, RTL and cache purge; fix any platform-specific regressions.
4. EAS build, installable RC binary, internal store distribution if desired.
5. Appoint an appeal contact, finalise privacy policy and data-safety declarations with legal review.
6. Configure audit-log alerting for `billing.spend_denied` (R-14) and monitor provider spend against the $100/month budget.
7. Decide whether to keep SQLite single-instance or move to managed Postgres/Redis before scaling.
8. Decide email/notification scope and provider (`OWNER_QUEUE.md` item 10) if verification, recovery, appeal mail or push alerts are required.
9. Execute the prepared production runway in `docs/PRODUCTION_DEPLOY_RUNBOOK.md` (owner-only, not executed here); it is the highest-impact step for operational readiness.

I stop here and wait for the owner, per charter section 11.
