# GIR — Phase 1 Evidence & Research

Access date: 2026-11-20. Every external claim lists source URL + access date, else UNVERIFIED.

## Verified (source checked)

### Expo Audio (expo-audio) SDK 58
- Source: https://docs.expo.dev/versions/latest/sdk/audio/ (accessed 2026-11-20)
- Package: `expo-audio` version 58.0.12 (confirmed in `node_modules`)
- Provides `useAudioPlayer`, `useAudioPlayerStatus`, `setAudioModeAsync`, `setActiveForLockScreen`, `updateLockScreenMetadata`, `createDownloadResumable`-adjacent file system.
- `AudioMode` supports `playsInSilentMode`, `shouldPlayInBackground`, `interruptionMode` (`doNotMix`/`doNotMixPersistent`).
- Note in docs: on Android, lock-screen controls require `setActiveForLockScreen` for sustained background playback (>3 min otherwise stops).
- Config plugin `expo-audio` supports `enableBackgroundPlayback`.
- VERIFIED via installed package types + docs page.

### expo-file-system SDK 58
- Source: https://docs.expo.dev/versions/latest/sdk/file-system/ (not fetched; package present)
- Package `expo-file-system` 58.0.14 present.
- `createDownloadResumable(uri, fileUri, options, callback, resumeData)` exists; `DownloadResumable.downloadAsync()` and `pauseAsync()` with `resumeData` exist.
- `documentDirectory`, `cacheDirectory` available.
- VERIFIED via installed package types.

## UNVERIFIED (no live access / no keys / no search)

| Claim | Assumed value | Source needed | Status |
|-------|---------------|---------------|--------|
| ElevenLabs TTS price | $0.20 / 1k chars (eleven_multilingual_v2) | elevenlabs.io pricing | UNVERIFIED |
| ElevenLabs Arabic/French/EN quality + word alignment | Good | live spike w/ test key | UNVERIFIED |
| OpenAI-compatible LLM price | $0.002 / 1k tokens (gpt-4.1-mini) | provider pricing page | UNVERIFIED |
| OpenAI-compatible Arabic summary quality | Acceptable | live spike w/ test key | UNVERIFIED |
| `expo-speech` on-device TTS Arabic voice quality | Acceptable fallback | device test | UNVERIFIED |
| Background audio + lock-screen reliability (iOS/Android) | Works per Expo docs | owner device test | UNVERIFIED |
| Offline download no-expiry while subscribed | Policy decision | legal review | UNVERIFIED |
| Apple/Google consent rules for sharing personal data with third-party AI | Described, not legal advice | current store guidelines | UNVERIFIED |
| GDPR / EU AI Act transparency for AI-generated audio | Described, not legal advice | regulatory text | UNVERIFIED |

## Stack spike (mobile framework)
Two frameworks shortlisted: Expo (React Native) vs Flutter. Both untested in this sandbox (no Mac, no Android SDK/emulator). Expo selected by default per D-01 because cloud builds (EAS) don't require owning a Mac and ecosystem maturity. This is UNVERIFIED until a cloud/EAS build succeeds.

## Next steps for evidence
- Run live TTS/LLS spike with test keys (queued in OWNER_QUEUE.md).
- Owner device test: background audio, lock-screen controls, offline playback, RTL UI (queued).
- Confirm current Apple/Google AI-transparency and consent rules (owner, not legal advice).
