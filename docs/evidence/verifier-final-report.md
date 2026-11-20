# GIR — Independent Verifier Final Report (RC re-check)

Verifier: independent sub-agent; no feature, code, state or gate files written or modified.
Date: 2026-11-20. Inputs: prior FAIL report (`verifier-report.md`), `SECURITY_REVIEW.md` + remediation addendum, all state/risk/backlog/handoff docs, `docs/evidence/*`, source under `apps/`, `packages/`, `scripts/`, CI config, `.gitignore` and git history.
Constraints honoured: no network/provider calls, no secrets requested/printed/logged, no publish/deploy, no tag or commit created, untrusted content treated as DATA.

---

## Verdict

**PASS — RC code and local evidence.** All 12 required fixes from the pre-fix FAIL report are implemented in source with regression tests or durable evidence; all 9 acceptance commands re-run clean at the final source state; logs match fresh exports byte-for-byte at the bundle-hash level; no production mocks, skipped tests, placeholder IDs or secrets found.

**Explicitly UNVERIFIED and owner-only (never claimed done here):** physical-device audio/lock-screen/offline/interruption behaviour and visual/runtime RTL; live ElevenLabs/OpenAI-compatible quality, pronunciation, alignment, latency and cost; zero-retention/DPA/no-training terms; EAS cloud build and installable binary; store submission, legal/policy acceptance, payments and real-user data. See `OWNER_QUEUE.md` items 1–8.

PASS is conditional on the four pre-tag conditions in the final section (chiefly: no RC tag exists yet, and `HANDOFF.md:3` claims one does).

---

## 1. Acceptance commands re-run by verifier (workspace root unless noted)

| # | Command | Exit | Exact counts / output |
|---|---|---|---|
| 1 | `npm run typecheck` | 0 | `@gir/core`, `@gir/api`, `@gir/mobile` clean (`tsc --noEmit`). |
| 2 | `npm test` | 0 | core 4 files / **49** tests; api 3 files / **31** tests (`app.test.ts` 23, `parsers.test.ts` 5, `url.test.ts` 3); mobile 3 files / **5** tests. **Total 85**, 0 skipped/only. Matches expected 49/31/5. |
| 3 | `npm run build` | 0 | `tsc` builds for `@gir/core` and `@gir/api`. |
| 4 | `npm run export -w @gir/mobile` | 0 | Android: 652 modules; `index-f37c4f6d79b4551efcf718b99781ef57.hbc` (1.7 MB) + `metadata.json`. |
| 5 | `npx expo export --platform ios` (in `apps/mobile`) | 0 | iOS: 654 modules; `index-09aa4688d94c45d056ab1a3cdeca96be.hbc` (1.7 MB) + `metadata.json`. |
| 6 | `npm run licenses` | 0 | 4 workspace packages, 34 direct dependencies, 0 copyleft; UNKNOWN entries flagged for manual review. |
| 7 | `npm run audit` | 0 | 0 high/critical; **3 moderate** (`minimatch` via `@expo/fingerprint`) documented as R-11 / A-15. |
| 8 | `npm run secret-scan` | 0 | 105 files scanned; **0** unexpected `.env` files; **0** production secret matches; 3 test-fixture files (values not printed). |
| 9 | `git status --short`, `git log -1`, `git tag -l` | 0 | Tree **clean**; initial commit `d8aaea24d40b490d8ce1544480f32e4a6e4049a0` ("chore: package local GIR release candidate (v0.1.0-rc1 candidate)", 2026-11-20 17:47 +0100). **`git tag -l` is empty — no RC tag exists.** |

Note: command 6 rewrites a timestamp in the tracked `docs/evidence/license-inventory.md`. The verifier restored that file to its committed state (`git restore`) so the tree is clean again; this is a verification side effect, not a source change. See LOW finding L-3.

## 2. Evidence freshness and hygiene

- `docs/evidence/mobile-export.log:11` hash `f37c4f6d…` **equals** the fresh Android bundle; `mobile-export-ios.log:7` hash `09aa4688…` **equals** the fresh iOS bundle. The prior report's stale-hash finding is closed.
- `docs/evidence/test.log:18,66,82` records 49 / 31 / 5, matching the fresh run exactly. Timestamps alone would be misleading (logs predate the packaging commit by ~3 min); hash/count equality is the decisive proof that logs reflect current source.
- Checkmarks render correctly (`test.log:12` etc.); no mojibake/CP1252 artefacts remain.
- `audit.log:20` records 3 moderate; `secret-scan.log:6-7` records 0/0; `backup-restore.log:5-30` records encrypted archive creation, dry-run guards (`guard_exit=1`, `purge_guard_exit=1`, `prune_guard_exit=1`), nested restore, user purge and retention prune. All present and consistent.
- `docs/evidence/verifier-report.md` (pre-fix FAIL) retained and referenced by `HANDOFF.md:110` / `STATE.md` — do not delete.

---

## 3. The 12 required fixes — implementation and evidence

| # | Required fix | Implemented? | Evidence (file:line) | Residual risk |
|---|---|---|---|---|
| 1 | Local cache purge on logout/delete | **Yes** | `apps/mobile/src/lib/storage.ts:84-102` (`clearLocalUserData`, `clearExportFiles`); `apps/mobile/src/auth.tsx:6,85-94` (`clearSession`), `:112,228,255,262` (401, logout, URL change, delete); test `storage.test.ts:46-61`. | Device-level confirmation of actual file removal is owner-queued (`OWNER_QUEUE.md:61-62`); storage errors are swallowed by design. |
| 2 | Socket-peer IP + `TRUSTED_PROXIES` + extended limits | **Yes** | `apps/api/src/app.ts:128-146` (`peerIp`/`clientIp`, headers only from configured proxies); `config.ts:106-109`; limits at `app.ts:281,307,333,368,389,419,438,454,467,491,539,547,589,637,652,687`; test `app.test.ts:393-409`. | In-memory single-instance limiter resets on restart; owner must set `TRUSTED_PROXIES` only for a known proxy (`OWNER_QUEUE.md:173`). |
| 3 | Old-host logout before URL change + HTTPS validation | **Yes** | `apps/mobile/src/auth.tsx:58-68` (HTTPS always; HTTP only private/loopback dev hosts), `:243-258` (`setApiBaseUrl` old host → `api.logout()` → switch); `SettingsScreen.tsx:31`. | Client-side check only; production TLS remains owner-configured. |
| 4 | Consent scopes: version enum, endpoint enforcement, worker recheck, audit metadata | **Yes** | `apps/api/src/consent.ts:2-6` (`CONSENT_VERSION`, `CONSENT_SCOPES`); `app.ts:67` (zod enum), `:154-159` (`assertConsent`), `:398-405` (grant), `:587` (TTS), `:635` (LLM), `:156,404,619` audit, `:374-375,392-393` (me/consent); `store.ts:174-183` (scope-aware); `jobs.ts:130-133` (worker recheck); `summaries.ts:141`, `jobs.ts:202` (audit scope); test `app.test.ts:415`. | Mobile caches consent in AsyncStorage but server is authoritative. |
| 5 | USD caps before LLM/TTS + LLM breaker | **Partial** (core yes, alerting no) | `config.ts:101-104`; `billing.ts:6-23` (`assertSpendCap`, fail-closed 402/503); invoked `app.ts:604` (TTS at queue time) and `summaries.ts:103-107` (LLM before call); LLM breaker `summaries.ts:82,110-116`, `server.ts:33,35`; test `app.test.ts:463-480`. | **No worker-side cap recheck at TTS execution**, and **no spend-denial audit/anomaly alert** despite required-fix wording and `SECURITY_LOG.md:15` claiming "spending denials" audit events. Must be implemented or formally accepted in `RISKS.md` before tagging. |
| 6 | Refresh-family revocation + audit | **Yes** | `apps/api/src/store.ts:145-151,157-162`; `app.ts:337-342` (reuse → `auth.refresh_reuse` audit, family revocation, token-version bump), `:350,362`; test `app.test.ts:486`. | Family-wide invalidation is intentional; no persistence issue across restart (DB-backed). |
| 7 | Encrypted backups + gitignore + retention + purge + restoration | **Yes** | `scripts/backup.mjs:5,21` (AES-256-GCM `.girbackup`); `scripts/restore.mjs`, `prune-backups.mjs:7,25`, `purge-user-from-backups.mjs`; `.gitignore:17` (`backups/`); `docs/evidence/backup-restore.log:5-30`. | Key is owner-managed; loss makes archives unreadable (R-12). Restore proven only with a local test key, not a real secret manager. |
| 8 | NAT64 + redirect-to-private integration test | **Yes** | `packages/core/src/security/ssrf.ts:123-152` (NAT64 `64:ff9b::/96`, `64:ff9b:1::/48`, Teredo/6to4/mapped blocks); `ssrf.test.ts:45-49`; `apps/api/src/import/url.test.ts:26-59` (private + metadata redirect rejected before hop 2; public redirect followed). | Implementation blocks whole translation prefixes (stricter than decoding embedded IPv4) — acceptable. No live DNS/egress test; egress proxy still recommended (R-06). |
| 9 | Mobile collections/history/progress + listen-from-here resume | **Yes** | `LibraryScreen.tsx:24,38-45,47-70,113-128,144,184-211`; `api.ts` collection methods; `DocumentScreen.tsx:91-104,333-362` (resume card → player with `sentenceId`); `PlayerScreen.tsx:20,55,94-98`; `reader.ts:42-56`. | Saved `sentenceId` is passed to any opened chapter; if it belongs to another chapter the seek is a no-op (LOW). No dedicated mobile UI unit test; device verification pending. |
| 10 | RTL runtime behaviour documented + owner checklist | **Documented / partial** | `apps/mobile/src/i18n.tsx:499-500` (`allowRTL`/`forceRTL`, no reload — native applies on next launch); `OWNER_QUEUE.md:58-60` (one-restart check); `HANDOFF.md:139` (UNVERIFIED); `SettingsScreen.tsx:61` (mirrored layout). | Runtime language switch needs one restart; explicitly documented and owner-queued, not claimed verified. `OWNER_QUEUE.md:60` points to `STATE.md` for the note, but the note is in `HANDOFF.md:139` (LOW doc nit). |
| 11 | Export cleanup + on-device speech cancel state + dead code | **Yes** | `AccountScreen.tsx:19-31` (`finally` → `clearExportFiles`); `storage.ts:93-102`; `DocumentScreen.tsx:108-136` (`speechActive.current = false` on cancel at `:122-123`); dead code removed (`storage.ts` no `deleteDownloadedAudio`; `backup.mjs` no `statSync`; `AuthScreen.tsx` no unused type import; `SettingsScreen.tsx:61` uses `isRtl`; `reader.ts:42,47` now used by `PlayerScreen.tsx:20,55,97`). | Cleanup depends on the OS share sheet resolving; not device-verified. |
| 12 | Evidence/docs/commit packaging | **Partial** | Logs regenerated and hash-verified (§2); `HANDOFF.md`, `RUNBOOKS.md`, `STORE_LISTINGS.md`, `PRIVACY_POLICY_DRAFT.md`, `ACCOUNT_SHARING_POLICY.md`, `OWNER_QUEUE.md` present; initial commit `d8aaea24` exists. | **No tag exists** (`git tag -l` empty) while `HANDOFF.md:3` claims `v0.1.0-rc1` local tag. `GATES.md` rows still "Pending final re-check" (expected; must be updated by parent). Tag creation is explicitly forbidden to this verifier. |

---

## 4. Fake-progress hunt

- **No production mocks/fakes.** `FakeTts` / `FailingTts` / `FakeLlm` exist only in `apps/api/src/test/helpers.ts:25-47`, injected via `createTestContext`; real providers are constructed in `apps/api/src/server.ts:22-35`.
- **No skipped/only tests**: `skip(`, `.only(`, `xit(`, `xdescribe(` → 0 matches in `apps/` and `packages/`.
- **No placeholder IDs / key literals in production**: `doc-1`, `chapter-1`, `asset-1`, `user-1`, `sk-…`, `AIza…` → 0 matches under `apps/`. `.env.example:7,15,24,42` are empty.
- **No hard-coded data posing as live**: metering/alignment/citations derive from provider responses and config; UNVERIFIED provider claims are consistently labelled in `01_evidence.md`, `RISKS.md` and `OWNER_QUEUE.md`.
- **Secret scan**: 0 production matches, 0 unexpected `.env` files; values never printed.

Findings (severity):

- **M-1 (MEDIUM, doc accuracy / pre-tag blocker):** `docs/HANDOFF.md:3` states "local tag `v0.1.0-rc1`" but no tag exists. Correct to "tag to be created at `d8aaea24` after final gate sign-off" before tagging.
- **M-2 (MEDIUM, residual security control):** Spend-cap denials emit no audit event and there is no anomaly alert; `SECURITY_LOG.md:15` claims "spending denials" audit events that do not exist. Implement a denial audit/alert hook or downgrade the claim and accept the residual in `RISKS.md`.
- **L-1 (LOW):** `openPlayer` (`DocumentScreen.tsx:97`) forwards a saved `sentenceId` regardless of target chapter.
- **L-2 (LOW):** `OWNER_QUEUE.md:60` cross-references `STATE.md` for one-restart RTL behaviour; the note is in `HANDOFF.md:139`.
- **L-3 (LOW, reproducibility):** `npm run licenses` rewrites a timestamp in tracked `docs/evidence/license-inventory.md`; re-running dirties a clean tree. Restored by verifier; consider deterministic generation or excluding the generated file.

No HIGH finding remains. `docs/STATE.md`, `docs/GATES.md`, `docs/BACKLOG.md`, `docs/CHANGELOG.md`, `docs/SECURITY_REVIEW.md` remediation addendum, `STORE_LISTINGS.md` and `PRIVACY_POLICY_DRAFT.md` are consistent with the code; device/live-provider/legal/store items remain UNVERIFIED and owner-queued throughout — no inflated "done" claims found beyond M-1/M-2.

---

## 5. Phase gate recommendations

| Phase | Recommendation | Basis / condition |
|---|---|---|
| 0 — Bootstrap | **SIGN** | Repo/CI/gitignore/licence inventory present; evidence regenerated. |
| 1 — Evidence & spikes | **SIGN with UNVERIFIED** | `01_evidence.md` + D-01; live TTS/device spikes correctly owner-queued (items 1–2). |
| 2 — Spec & architecture | **SIGN** | Decisions, assumptions, API/data/security/privacy docs, runbooks, drafts present; no legal claims of compliance. |
| 3 — Slices 1–8 | **SIGN** | 85 tests, all MUST code paths wired, collections/history/progress/resume verified in source. |
| 4 — Hardening | **SIGN with residual** | Security review + addendum, audit, secret scan, NAT64/redirect tests, encrypted backup/restore. Residuals: M-2 alerting, device/live/load/accessibility items owner-only. |
| 5 — RC | **SIGN after 4 pre-tag conditions** | Build/exports/docs/commit complete; tag step outstanding. |

### Conditions before tagging `v0.1.0-rc1` (do not tag yet)

1. Fix `HANDOFF.md:3` tag claim (M-1).
2. Implement a spend-denial audit event / anomaly alert, or formally downgrade `SECURITY_LOG.md:15` and record acceptance in `RISKS.md` (M-2).
3. Update all six `docs/GATES.md` sign-off cells from "Pending final re-check" to signed, referencing this report.
4. Create the tag `v0.1.0-rc1` at commit `d8aaea24d40b490d8ce1544480f32e4a6e4049a0` (or a new commit containing only items 1–3); do not publish, deploy or use real keys.

No feature file was modified by this verifier. This report is the only file written; the license-inventory timestamp side effect was restored to HEAD.

---

## Final closure addendum — 2026-11-20 (tagged RC)

Scope: re-verification of the four pre-tag conditions at commit `aafd8d2f09bc1e18fa7cccb9a8cd81c03a59bf92` with annotated tag `v0.1.0-rc1`. Only this addendum was appended to this report; no feature/code/state/gate file was modified, no tag moved, no commit created.

### A. Commands re-run at the tagged state

| Command | Exit | Counts / output |
|---|---|---|
| `npm run typecheck` | 0 | core / api / mobile clean (`tsc --noEmit`). |
| `npm test` | 0 | core 4 files / **49**; api 3 files / **33** (`app.test.ts` 25, `parsers.test.ts` 5, `url.test.ts` 3); mobile 3 files / **5**. **Total 87**, 0 skipped/only — matches expectation. |
| `npm run build` | 0 | `tsc` build for core + api. |
| `npm run export -w @gir/mobile` | 0 | Android 652 modules, `index-1335a3cabcaf4ae5e85956a0b9ceb770.hbc` (1.7 MB). |
| `npx expo export --platform ios` (apps/mobile) | 0 | iOS 654 modules, `index-e888238be8e1b914573a5308a7137603.hbc` (1.7 MB). |
| `npm run licenses` (twice) | 0 both | 4 workspace / 34 direct deps, 0 copyleft. `git status --short` empty before and after both runs — **L-3 closed**; generator is timestamp-free (`scripts/licenses.mjs:102,142`). |
| `npm run audit` | 0 | 3 moderate (`minimatch` via `@expo/fingerprint`), 0 high/critical. |
| `npm run secret-scan` | 0 | 105 files, 0 unexpected `.env` files, 0 production matches, 3 test-fixture files (values not printed). |

Evidence freshness: `docs/evidence/mobile-export.log:11` and `mobile-export-ios.log:7` carry the new hashes above; `test.log:18,47,63` records 49 / 33 / 5. Logs match the tagged source.

Git: `git log -1` = `aafd8d2f09bc1e18fa7cccb9a8cd81c03a59bf92` ("fix: close verifier pre-tag conditions and sign RC gates"); `git cat-file -t v0.1.0-rc1` = `tag` (annotated); `git rev-list -n 1 v0.1.0-rc1` = the same commit. Tree was clean before this addendum.

### B. Condition closure

| Condition | Closed? | Evidence / note |
|---|---|---|
| **M-1** false tag claim | **Yes** | `docs/HANDOFF.md:3` now reads "local tag `v0.1.0-rc1`, applied after final gate sign-off" — no false claim. Tag exists and points at the required commit (§A). |
| **M-2** spend-denial audit + worker recheck | **Yes** | `apps/api/src/billing.ts:5-10,12-43,45-62` — `assertSpendCapAudited` calls `assertSpendCap` with a callback emitting `billing.spend_denied` (`billing.ts:53-60`) with scope, cap, spent and estimate; AppError codes `USER_SPEND_CAP` (402) / `GLOBAL_SPEND_CAP` (503) unchanged. Call sites: `app.ts:604` (queue time), `summaries.ts:106` (before LLM call), `jobs.ts:143-150` (worker recheck before any provider call). Non-retryable preserved: `jobs.ts:214-225` maps `AppError` to its `code` and sets `!retryable` for permanent failure. Regression tests: `app.test.ts:463-493` (queue-time denial + audit), `:495-532` (worker denial, `tts.calls` empty, errorCode `USER_SPEND_CAP`), `:534-557` (LLM denial, `llm.calls` empty, scope `third_party_llm`). Docs consistent: `SECURITY_LOG.md:15`, `SECURITY_REVIEW.md:128,138`, `RISKS.md:18` (R-14), `HANDOFF.md:148,165`, `OWNER_QUEUE.md:199-210` — all state audit-only, **no external alerting claimed**. |
| **L-1** cross-chapter sentence resume | **Yes** | `apps/mobile/src/screens/DocumentScreen.tsx:91-105` — `sentenceId` passed only when `document.progress.chapterId === chapter.id`; dependency list updated at `:104`. |
| **L-2** owner cross-reference | **Yes** | `OWNER_QUEUE.md:58-60` now points to `docs/HANDOFF.md` §7, where the one-restart RTL note lives (`HANDOFF.md:139`). |
| **L-3** deterministic licence inventory | **Yes** | `scripts/licenses.mjs:102,142` emits a fixed header and writes the file; two consecutive `npm run licenses` runs left `git status --short` empty. |
| **Gates signed** | **Yes** | `docs/GATES.md:7-12` — all six rows `SIGNED` (Phase 1 "with UNVERIFIED", Phase 4 "with residual R-14", Phase 5 "after pre-tag conditions closed"), each referencing `docs/evidence/verifier-final-report.md` §5; `:14` records closure of all four conditions. |

### C. Re-check of fake progress and honesty

- No skipped/only tests or TODO/FIXME markers in `apps/` or `packages/` (0 matches). `FakeTts`/`FailingTts`/`FakeLlm` remain confined to `apps/api/src/test/helpers.ts:25-47`; real providers are constructed in `server.ts:22-35`.
- No new secrets or placeholder IDs; secret scan 0/0; `.env.example` values remain empty. No external alerting is claimed anywhere — R-14 explicitly assigns monitoring to the operator.
- `docs/HANDOFF.md:5,15,136-143` and `OWNER_QUEUE.md` items 1–4, 7–9 keep device, live-provider, EAS build, store, legal and appeal items UNVERIFIED and owner-only.

### D. FINAL VERDICT

**PASS — the tagged RC `v0.1.0-rc1` at `aafd8d2f09bc1e18fa7cccb9a8cd81c03a59bf92` is accepted for code and local evidence.** All four pre-tag conditions are closed, all six gates are signed, all eight commands pass, and no blocker was found.

Explicitly still **UNVERIFIED and owner-only** (not part of this PASS): physical-device audio/lock-screen/offline/interruption behaviour and visual/runtime RTL; live provider quality, alignment, latency and cost; DPA/no-training/zero-retention terms; EAS installable binary; store submission, legal acceptance, payments, external cost-alert delivery (R-14) and real-user data. Nothing was published, deployed or funded.
