# GIR — Independent Verifier Report (RC candidate)

Verifier: independent sub-agent; no feature code written or modified.
Date: 2026-11-20
Scope: read-only review of `docs/STATE.md`, `docs/GATES.md`, `docs/DECISIONS.md`, `docs/ASSUMPTIONS.md`, `OWNER_QUEUE.md`, `docs/SECURITY_LOG.md`, `docs/evidence/*`, `apps/mobile/src/**`, `packages/core/src/**`, `apps/api/src/**`, `scripts/**`, `package.json`, plus supporting config/docs.
Constraints honoured: no network calls, no secrets requested/used/persisted, no source edits, no edits to `GATES.md` or `STATE.md`, no device/live-provider claims treated as verified.

---

## Verdict

**FAIL — not RC-ready.**

The build/test baseline is sound: every required command passes and there is no evidence of fake progress in production paths. However, the RC candidate is blocked by (a) unfixed HIGH/MEDIUM findings from `docs/SECURITY_REVIEW.md`, (b) incomplete MUST wiring for library collections/history/progress and RTL runtime switching, and (c) incomplete RC packaging (no commits/tag, no `HANDOFF.md`, no store/privacy drafts, all gates unsigned and stale). `docs/STATE.md` and `docs/GATES.md` also contain claims that contradict the current evidence.

---

## Evidence

### 1. Required commands (re-run by verifier, working dir = workspace root unless noted)

| Command | Result | Key counts / output |
|---|---|---|
| `npm run typecheck` | **PASS** (exit 0) | `@gir/core`, `@gir/api`, `@gir/mobile` all clean (`tsc --noEmit`). |
| `npm test` | **PASS** (exit 0) | core: 4 files / **48** tests; api: 2 files / **22** tests (`app.test.ts` 17 + `parsers.test.ts` 5); mobile: 1 file / **3** tests. Total **73** tests, 0 skipped. |
| `npm run build` | **PASS** (exit 0) | `tsc` builds for `@gir/core` and `@gir/api`. |
| `npm run export -w @gir/mobile` | **PASS** (exit 0) | Android bundle: 652 modules, 1 `.hbc` (~1.7 MB) + `metadata.json`, output `Expo export: dist`. |
| `npx expo export --platform ios` (in `apps/mobile`) | **PASS** (exit 0) | iOS bundle: 654 modules, 1 `.hbc` (~1.7 MB) + `metadata.json`. |

Fresh iOS/Android bundle hashes (`753edb8a…` / `82b61bcc…`) differ from the stored `docs/evidence/mobile-export*.log` hashes (`fcf57564…` / `f7d91f3c…`), so those logs predate the current source tree and should be regenerated for the RC.

### 2. Fake-progress hunt

- **No production mocks found.** Real providers are constructed in `apps/api/src/server.ts:22-34`; `FakeTts`/`FailingTts`/`FakeLlm` exist only under `apps/api/src/test/helpers.ts:25-71` and are injected via `createTestContext` (`helpers.ts:84-123`) used by tests.
- **No skipped/only tests** (`it.skip`, `describe.skip`, `it.only`, `xit`): 0 matches.
- **No hard-coded placeholder IDs in production paths.** Only test fixtures (`test/helpers.ts:139-193`) and a JSON shape example in the LLM prompt (`summaries.ts:43`).
- **No TODO/FIXME/stub markers** in source. No conditional React hooks found; hooks are top-level in all screens/contexts.
- **No secrets in files.** Env-only config; `.env.example` has empty values; only credential-like literals are `test-key` in test helpers (`helpers.ts:90-91`) and the HS256 test constant (`config.ts:49`). The chat-pasted credential is documented without its value in `docs/SECURITY_LOG.md:18` and `OWNER_QUEUE.md:118-157`.
- **Unused/dead code found** (low severity, listed below): `reader.ts:23-70` helpers unused in production, `storage.ts:78-81` `deleteDownloadedAudio` unused, `AuthScreen.tsx:6` unused `type` import, `SettingsScreen.tsx:12` unused `isRtl`, `scripts/backup.mjs:10` unused `statSync`.

### 3. MUST wiring checks

| Check | Result | Evidence |
|---|---|---|
| Navigation params replace placeholders | **PASS** | `DocumentScreen.tsx:39,90-102` passes real `documentId`/`chapterId`/`assetId`/titles; `PlayerScreen.tsx:31-34` reads them. No placeholder IDs. |
| Consent before third-party calls | **PARTIAL** | Mobile routes to consent (`App.tsx:25`) and checks before estimate/job/summary (`DocumentScreen.tsx:143-146,211-215`); server enforces `assertConsent` (`app.ts:542,589`). Scope check is version-only (`store.ts:163-170`) — see Finding 4. |
| Estimate before TTS job | **PASS** | `DocumentScreen.tsx:149-167` calls `api.estimate`, shows confirmation, then `api.createJob`; server route `app.ts:516-538`. |
| Quota unchanged by playback speed | **PASS (code-level)** | `estimateGeneration` has `speedIndependent: true` (`quota.ts:22-38`); `checkQuota` has no speed input (`quota.ts:61-69`); `jobSchema` (`app.ts:89-93`) has no speed field; player only calls local `setPlaybackRate` (`PlayerScreen.tsx:146-152`). No live-provider test. |
| Offline download helpers used by player | **PASS (code-level)** | `PlayerScreen.tsx:19,42-48,71-78,112-127` uses `downloadChapterAudio`, `isAudioDownloaded`, `localAudioUri`; `storage.ts:42-76` uses `createDownloadResumable` with saved resume data. |
| RTL forced via I18nManager | **PARTIAL** | `i18n.tsx:452-456` calls `allowRTL`/`forceRTL`, but no reload after a runtime language switch — see Finding 10. |
| Account export/deletion wired | **PASS (server + UI)** | `AccountScreen.tsx:19-41`; `api.ts:379-384`; `app.ts:638-657`; test `app.test.ts:342-377`. Local cache purge missing — see Finding 1. |
| AI summary FACT/interpretation + citations surfaced | **PASS** | `DocumentScreen.tsx:297-325` renders labelled claims and passage citations; validation in `citations.ts`; test `app.test.ts:303-329`. |
| Library search/progress | **PARTIAL** | Search wired (`LibraryScreen.tsx:31-64`, `store.ts:250-267`); progress is *written* (`PlayerScreen.tsx:97-110`) but never read/displayed/resumed — see Finding 9. |
| URL SSRF guard | **PARTIAL** | Core validation + DNS pinning + redirect revalidation exist (`ssrf.ts`, `url.ts:19-31,63-129`), 23 unit tests; NAT64 gap and untested live redirect path — Findings 7-8. |
| Collections / history | **FAIL** | Backend routes exist (`app.ts:612-634`) but no mobile API methods, routes or UI; no history view. See Finding 9. |

### 4. STATE/GATES claim comparison

- `docs/STATE.md:16` says API "17 tests passing"; current evidence is **22** (`docs/evidence/test.log:50`, fresh run). Under-claim, stale.
- `docs/STATE.md:23-25` says "write remaining mobile screens" is next; all eight screens now exist under `apps/mobile/src/screens/` and both platform exports pass. Stale.
- `docs/GATES.md:7` says CI and license inventory "pending"; both exist (`.github/workflows/ci.yml`, `docs/evidence/license-inventory.md`). Stale.
- `docs/GATES.md:12` says Phase 1 "Not started"; `docs/01_evidence.md` exists. Stale.
- `docs/GATES.md:22` says mobile slice "in progress" despite completed screens and passing exports. Stale.
- `docs/GATES.md:27` says Phase 4 "Not started" despite `docs/SECURITY_REVIEW.md`. Stale.
- All six gate sign-offs remain `_pending_` (`GATES.md:8,13,18,23,28,33`). No inflated security or RC claims were found; the documentation problem is staleness/under-reporting, not exaggeration.
- `git status --short` shows an initialized repository with **no commits** (all files untracked); an RC tag cannot exist yet.

---

## Findings

Severity: HIGH = blocks RC test/release; MEDIUM = fix or formally accept before RC; LOW = hygiene.

1. **HIGH — Local documents and downloaded audio survive logout and account deletion.** `apps/mobile/src/auth.tsx:63-70` (`clearSession`), `:201-204` (`logout`), `:232-235` (`deleteAccount`) clear only session/profile/consent. `apps/mobile/src/lib/storage.ts:5-10,12-24,31-38,78-81` shows `gir.doc.*`, `gir/audio/*.mp3`, `gir.resume.*` remain; `deleteDownloadedAudio` is never called. Contradicts privacy text at `i18n.tsx:118,266,398` and the charter deletion requirement. Confirms `SECURITY_REVIEW.md:60,79`.

2. **HIGH — Auth/import rate limits are spoofable.** `apps/api/src/app.ts:127-135` trusts `x-real-ip`/`x-forwarded-for`; used for register/login/refresh/import limits at `:269,295,309,378,397,413`. No trusted-proxy setting exists. Confirms `SECURITY_REVIEW.md:65,80`.

3. **MEDIUM — Old refresh token can be sent to a newly configured server.** `apps/mobile/src/auth.tsx:218-230` calls `setApiBaseUrl(cleaned)` at `:225` **before** `api.logout()` at `:226`; `isValidServerUrl` (`:45-47`) allows plain HTTP and arbitrary hosts. Confirms `SECURITY_REVIEW.md:62,81`.

4. **MEDIUM — Consent scopes not enforced.** Store checks version only (`apps/api/src/store.ts:163-170`); schema accepts arbitrary scope strings (`app.ts:64-67,357-365`); both TTS and LLM endpoints pass with version-only consent (`app.ts:542,589`). Confirms `SECURITY_REVIEW.md:49,82`.

5. **MEDIUM — No hard USD spending cap.** Quotas are minute-based (`config.ts:90-94`); `store.recordLlmUsage` (`:663-671`) and `completeJob` (`:579-625`) only record costs; no cap is checked before TTS/LLM calls. Confirms `SECURITY_REVIEW.md:69,82`.

6. **MEDIUM — LLM calls have no circuit breaker.** `apps/api/src/summaries.ts:97` calls `llm.completeJson` directly; the breaker is used only for TTS in `jobs.ts:130-158`. Confirms `SECURITY_REVIEW.md:67`.

7. **MEDIUM — Backup hygiene incomplete.** `scripts/backup.mjs:13-16,53-62` writes unencrypted DB + audio to `./backups`; `.gitignore:12-23` does **not** ignore `backups/`. No retention or deletion propagation to backups. Confirms `SECURITY_REVIEW.md:57-58,83`.

8. **MEDIUM — NAT64 SSRF gap.** `packages/core/src/security/ssrf.ts:123-148` blocks mappable/Teredo/6to4 IPv6 but not `64:ff9b::/96` or `64:ff9b:1::/48` embedding private IPv4. Confirms `SECURITY_REVIEW.md:42`.

9. **MEDIUM — Library MUST #5 incomplete.** No collections or history anywhere in `apps/mobile/src/**` (0 matches). Progress is written by `PlayerScreen.tsx:97-110` but never rendered or resumed: `LibraryScreen.tsx:66-81` shows only chapter count/language; `i18n.tsx:137,277,417` defines unused `listenFrom`; `reader.ts:42-56` (`sentenceStart`, `nearestSentenceAtTime`) is unused in production. Backend collections (`app.ts:612-634`) are unreachable from the app.

10. **MEDIUM — Runtime RTL switch likely requires a reload.** `apps/mobile/src/i18n.tsx:452-456` calls `I18nManager.forceRTL` from an effect but never reloads the app; React Native applies `forceRTL` on next reload. A first launch with default `ar` may render LTR until restart. Requires device confirmation; `OWNER_QUEUE.md` item 2 covers it but does not mention language switching.

11. **MEDIUM — Real URL-import SSRF path is not integration-tested.** `apps/api/src/test/helpers.ts:109-121` injects a fake fetcher; `app.test.ts:106-119` only checks persistence. The actual pinned-DNS/redirect logic at `apps/api/src/import/url.ts:19-31,63-129` is untested. Confirms `SECURITY_REVIEW.md:43`.

12. **LOW — Exported JSON lingers in app cache.** `AccountScreen.tsx:19-28` + `storage.ts:83-87` write the full export to `cacheDirectory` and never delete after sharing. Confirms `SECURITY_REVIEW.md:61`.

13. **LOW — On-device speech cancel leaves state stuck.** `DocumentScreen.tsx:104-135`: the cancel handler at `:116` calls `Speech.stop()` but does not reset `speechActive.current`; the next tap stops again instead of reading.

14. **LOW — Dead/unused code and imports.** `reader.ts:23-70`, `storage.ts:78-81`, `AuthScreen.tsx:6` (`type`), `SettingsScreen.tsx:12` (`isRtl`), `scripts/backup.mjs:10` (`statSync`). No broken wiring hidden, but unfinished resume/cache-clear intent is visible.

15. **LOW — Evidence hygiene.** `docs/evidence/mobile-export*.log` bundle hashes predate current source; `docs/evidence/*.log` contain mojibake checkmarks (UTF-8 decoded as CP1252), e.g. `test.log:12`. Regenerate at RC.

16. **MEDIUM — RC packaging incomplete.** No git commits/tag (`git status --short` all untracked), no `docs/HANDOFF.md`, no runbooks/store listings/privacy draft; `docs/BACKLOG.md:29-35` items unchecked; all `docs/GATES.md` sign-offs pending; `docs/STATE.md`/`GATES.md` stale (see claim comparison).

---

## Unverified items

- Real-device background audio, lock-screen controls, offline MP3 playback, resumable download behaviour, calls/Bluetooth/battery-saver interruptions, and visual RTL/bidi rendering. No emulator/device used.
- Live ElevenLabs/OpenAI-compatible quality, pronunciation (Arabic diacritics/Maghrebbi names), word alignment, latency p50/p95, cost per audio hour, zero-retention/no-training terms. No keys or network calls.
- `expo-speech` on-device voice quality and the runtime `forceRTL` behaviour.
- Store review, legal/policy claims (Apple/Google AI transparency, GDPR, EU AI Act, first-market data-protection law), copyright/upload rights. `docs/01_evidence.md` correctly marks these UNVERIFIED.
- Reproduction of `docs/SECURITY_REVIEW.md` recommendations: family-wide token revocation audit, parser sandboxing/malware scanning, account-sharing WARN + APPEAL workflow, load test, backup/restore test, dependency audit/SAST, accessibility pass, real Arabic PDF regression corpus.
- EAS/cloud build and installable binary; production key management; public deployment (all owner-only and untouched).

---

## Required fixes before RC sign-off

1. Implement and test `clearLocalUserData()` (AsyncStorage `gir.doc.*`/`gir.resume.*` + `gir/audio/` directory) and call it from logout and account deletion; add a device test step to `OWNER_QUEUE.md` item 2. **(Finding 1)**
2. Replace header-derived client IP with socket peer address by default and add explicit trusted-proxy configuration; extend limits to read/audio/consent routes. **(Finding 2)**
3. Log out against the old API base URL before switching `setApiBaseUrl`; prefer HTTPS for non-loopback hosts. **(Finding 3)**
4. Restrict accepted consent scopes to `CONSENT_SCOPES`, require the relevant scope per endpoint, and audit the scope used on each outbound call. **(Findings 4, `SECURITY_REVIEW.md:49`)**
5. Add a configurable per-user and global USD cap checked before TTS/LLM calls; fail closed on breach; add anomaly alerting. **(Finding 5)**
6. Wrap LLM calls in the existing circuit breaker. **(Finding 6)**
7. Add `backups/` to `.gitignore`; encrypt backups; define retention and deletion propagation; document the schedule. **(Finding 7)**
8. Add NAT64 prefix checks with embedded-IPv4 decoding plus regression tests; add a redirect-to-private-IP integration harness for `importArticleFromUrl`. **(Findings 8, 11)**
9. Surface collections, history and saved reading progress in the mobile app (including a "listen from here" action using the existing `reader.ts` helpers), or formally log a charter scope change; do not leave the strings/helpers orphaned. **(Finding 9)**
10. Handle RTL correctly on language change (reload or documented one-restart behaviour) and add it to the owner device checklist. **(Finding 10)**
11. Clean minor bugs/dead code and delete the export file after sharing. **(Findings 12-14)**
12. Regenerate all evidence logs at final source state; update `STATE.md`, `GATES.md`, `BACKLOG.md`, `CHANGELOG.md`; write `docs/HANDOFF.md`, runbooks, AR/FR/EN store listings and privacy draft; make an initial commit and tag the RC before any owner release step. **(Findings 15-16)**

No feature files were modified by this verifier. This report is the only file written.
