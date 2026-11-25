# GIR — Owner Queue

Actions only the owner (you) can perform. Per charter section 4, these are
irreversible or involve your money, identity, or legal exposure. I prepare each
completely here; you execute when ready. Everything else is already done or in
progress by me.

Format per item: what / why / exact steps & commands / expected result / risk if wrong.

**Recommended execution order by operational impact (2026-11-23):** 7 → 3 → 2 → 4 + 8 → 10 + 9 → 1 (before store release) → 5 (conditional). The numbered list below is the original checklist; follow this order if the immediate goal is production readiness rather than provider-quality research.

---

## 1. Run live TTS/LLM provider spike (quality, cost, alignment)

**Why:** No provider API keys exist in this environment, so ElevenLabs/OpenAI
quality, cost per audio hour, and word alignment are UNVERIFIED (docs/01_evidence.md).
The app is built provider-independent and falls back to on-device TTS when no key
is configured, so the RC works without this — but you should verify before
publishing.

**Exact steps:**
1. Obtain test keys from ElevenLabs and your OpenAI-compatible provider (do not
   commit them; set `ELEVENLABS_API_KEY`, `LLM_API_KEY` in `.env` only).
2. Point the API at the provider sandbox/test endpoints.
3. Run 20 sample documents (Arabic, French, English, mixed, technical) through
   `/v1/tts/estimate` + `/v1/tts/jobs` and measure:
   - pronunciation errors (Arabic esp. diacritics, Maghrebi names)
   - ASR round-trip error if you have an ASR tool
   - latency p50/p95
   - cost per audio hour
   - alignment presence/accuracy (`with-timestamps`)
4. Record results in docs/evidence/ and update docs/01_evidence.md (UNVERIFIED -> VERIFIED).
5. If quality/cost unacceptable, swap provider behind `TtsProvider`/`LlmProvider`
   interfaces (two-way decision D-02/D-08).

**Expected result:** Verified cost/quality numbers or a documented provider swap.

**Risk if wrong:** Published app with poor Arabic TTS or runaway cost.

---

## 2. Device testing: background audio, lock-screen controls, offline playback, RTL UI

**Why:** No Android SDK/emulator/Mac in this sandbox, so device behaviour cannot be
proved here. expo-audio SDK 58 is wired (docs/DECISIONS.md D-10) but must be
validated on real devices.

**Exact steps (manual):**
1. Build a dev client (`npx expo install --check` then `npx expo prebuild` if you
   have the tooling, or use Expo Go).
2. Install on a physical Android + iOS device.
3. Verify:
   - Audio continues playing with screen off / app in background (>3 min).
   - Lock-screen play/pause/skip controls appear and work.
   - Downloaded chapter audio plays with airplane mode on.
   - Download is resumable (pause/resume) and does not expire.
   - Arabic UI is RTL, mixed AR/FR/EN sentences render correctly.
   - Per-sentence language override works.
   - Changing language to Arabic from Settings applies immediately; if native
     controls remain LTR, restart once and record it (documented one-restart
     behaviour in `docs/HANDOFF.md` §7).
   - Sign out, then inspect app storage: cached documents, downloaded MP3s and
     resume state are gone. Repeat after account deletion.
4. Record results/screenshots in docs/evidence/.

**Expected result:** Signed-off device test notes or a list of fixes.

**Risk if wrong:** Background audio/lock-screen broken at release.

---

## 3. Cloud APK/AAB build via EAS (Expo account required)

**Why:** Creating an Expo/EAS account and triggering a cloud build is an
account-creation / spending-adjacent action (charter section 4e).

**Exact steps:**
1. Create Expo account at expo.dev (you).
2. `npx expo login` in this repo, then `npx eas build --platform android`
   (or `npx eas build --platform all`).
3. Download the `.apk`/`.aab`; install on a test device.
4. Record build artifacts and commands in docs/evidence/.

**Expected result:** Installable RC binary.

**Risk if wrong:** Build configuration errors (e.g., `expo-audio` config plugin,
`UIBackgroundModes` audio, Android foreground service permissions).

---

## 4. Store publishing / privacy declarations / legal acceptance

**Why:** Publishing to app stores and accepting legal terms is irreversible and
involves your identity (charter section 4a, 4c).

**Exact steps (prepare only; do not execute until you're ready):**
- Review drafts in `docs/STORE_LISTINGS.md` (AR/FR/EN) and
  `docs/PRIVACY_POLICY_DRAFT.md`; replace every `{OWNER_...}` placeholder.
- Confirm the deletion timetable (immediate server deletion, 24 h backup purge,
  7-day default retention) and provider no-training/zero-retention evidence.
- Age rating, content rating, data-safety forms (Google Play Data Safety,
  App Store privacy manifest).
- Do NOT enable real payments/subscriptions until you decide pricing (charter 4b).

**Expected result:** Drafts ready for your review; nothing published.

**Risk if wrong:** Store rejection or legal exposure.

---

## 5. Spending real money / activating payments/subscriptions

**Why:** Charter section 4b. The free COGS cap is $0.30/month (assumption A-06).

**Exact steps:** None prepared yet. When you decide to monetize, I will prepare
a ready-to-run checklist: provider billing setup, pricing tiers, receipt
handling, invoice monitoring against the $100/month API budget.

**Expected result:** None yet.

**Risk if wrong:** Unexpected bills.

---

## 6. Connect OmniRoute / OpenRouter-style gateway to OpenCode Desktop (owner-only)

**Why:** You asked whether OpenCode Desktop is connected to OmniRoute. It is not:
`C:\Users\Aek\.config\opencode\opencode.jsonc` contains only `$schema`, and no
`OMNI*` environment variable or OmniRoute provider was found. A credential-like
string was pasted in chat; per charter section 3 it was not persisted or used.
If it is a real key, rotate it before using it anywhere.

**Exact steps (perform locally, never paste the key into project files or chat):**
1. Set the key in your own shell environment, e.g. PowerShell:
   `setx OMNIROUTE_API_KEY "<your-key>"` (or use your OS secret manager).
   Do **not** put the literal value in `opencode.jsonc`, `.env`, or any repo file.
2. Configure OpenCode Desktop as an OpenAI-compatible custom provider using a
   placeholder reference, not the secret:
   ```jsonc
   {
     "$schema": "https://opencode.ai/config.json",
     "model": "omniroute/default",
     "providers": {
       "omniroute": {
         "name": "OmniRoute",
         "env": ["OMNIROUTE_API_KEY"],
         "package": "@opencode/ai/providers/openai-compatible",
         "settings": { "baseURL": "https://<omniroute-endpoint>/v1" },
         "models": { "default": { "name": "OmniRoute default" } }
       }
     }
   }
   ```
   Replace `<omniroute-endpoint>` with the endpoint OmniRoute gives you. If the
   service is actually OpenRouter, use its native provider instead: set
   `OPENROUTER_API_KEY` and select `openrouter/...` models in `/models`.
3. Restart OpenCode Desktop, run `/models`, and confirm the `omniroute/...` or
   `openrouter/...` model appears. Select it.
4. Record only the non-secret result (provider name + model ID) in docs/evidence/.

**Expected result:** Desktop can select and use the gateway model.

**Risk if wrong:** A leaked key (if committed/logged) or requests sent to the wrong
endpoint. Never allow this key into the GIR mobile app or backend.

---

## 7. Set production security configuration before any real deployment

**Why:** These values are owner/identity/budget decisions and cannot be chosen in the sandbox. Defaults are safe locally but not production-ready. A prepared, not-yet-executed deployment runbook with exact commands is in `docs/PRODUCTION_DEPLOY_RUNBOOK.md`.

**Exact steps:**
1. Generate a persistent random `JWT_SECRET` (at least 32 characters) and store it in your secret manager; set it in the production environment only.
2. Deploy behind TLS and set `PUBLIC_BASE_URL` to the HTTPS URL. Leave `TRUSTED_PROXIES` empty unless the API is behind a known reverse proxy; if it is, set only that proxy's socket peer IP.
3. Generate `GIR_BACKUP_KEY` as base64 of 32 random bytes and keep it outside git; set `BACKUP_RETENTION_DAYS` (default 7) and approve that window in the privacy policy.
4. Keep provider keys server-side only. Never add `EXPO_PUBLIC_*` secret keys.
5. Record non-secret configuration values (names of variables, not values) in `docs/evidence/production-config.md`.

**Expected result:** Production starts with fail-closed secrets and no spoofable rate-limit headers.

**Risk if wrong:** Session forgery, bypassed abuse limits, unreadable backups or leaked keys.

---

## 8. Appoint an appeal contact and publish the account-sharing policy

**Why:** Charter section 9 requires account sharing to be handled by WARN + APPEAL, never silent suspension. Only the owner can publish a real contact channel.

**Exact steps:**
1. Appoint `{OWNER_APPEAL_CONTACT}` (a monitored support address or form) and add it to `docs/PRIVACY_POLICY_DRAFT.md` and the store support URL.
2. Publish `docs/ACCOUNT_SHARING_POLICY.md` (or a linked summary) before release.
3. Verify that a user can appeal a `security.possible_sharing` warning and receive a human response; no automated suspension exists in code.

**Expected result:** A user has a documented, human appeal route.

**Risk if wrong:** A warning could be mistaken for a ban, or a false positive could have no remedy.

---

## 9. Monitor spend-denial audit events after deployment

**Why:** Caps fail closed before provider calls and emit `billing.spend_denied`, but no external alert is sent (R-14).

**Exact steps:**
1. In your log/observability tooling, alert on `action = "billing.spend_denied"` in the `audit_log` table, grouped by `code` (`USER_SPEND_CAP` / `GLOBAL_SPEND_CAP`) and `scope`.
2. Set a threshold appropriate to your budget (for example, more than five denials in one hour) and route it to a monitored channel you control.
3. Confirm that no alert content includes document text or secret values; the event contains only scope, cap, spent and estimated cost.

**Expected result:** Cost anomalies are surfaced to a human without exposing document content.

**Risk if wrong:** A systemic cost issue stops generation silently until users complain.

---

## 10. Choose email delivery and user-notification channels (if required beyond RC)

**Why:** Your 14-point checklist includes `الإيميلات` and `التنبيهات`. GIR RC has no outbound email and no user push notifications. Email is only an account identifier in `docs/PRIVACY_POLICY_DRAFT.md`; `POST_NOTIFICATIONS` in `apps/mobile/app.json` is for the Android foreground audio service, not user alerts. Cost denials emit only the `billing.spend_denied` audit event (R-14).

**Exact steps:**
1. Decide which emails you need: signup verification, password reset, support/appeal contact, backup/restore notices, cost alerts.
2. Create an email-provider account and a monitored support/appeal mailbox (owner only). Put credentials in your secret manager, never in a committed `.env` or in the mobile bundle.
3. Choose a notification channel: email only for MVP, or APNs/FCM if you want push. I can add a provider interface once credentials exist.
4. Give me the provider names and non-secret configuration; I will wire the API hooks and record evidence.
5. Keep cost alerts content-free of document text; continue using item 9 for `billing.spend_denied` monitoring.

**Expected result:** A real owner-controlled email/notification channel and a documented scope; no messages are sent from this sandbox.

**Risk if wrong:** No account recovery/appeal route, or accidental leakage of document text/keys into messages.

---

## How to mark complete

When you complete an item, tell me and I will:
- Record evidence under docs/evidence/,
- Update docs/STATE.md and docs/01_evidence.md,
- Move the item out of this queue.

Do not ask me questions during the build — decide and log. I stop only at the RC.
