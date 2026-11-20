# GIR — Backlog

Order per charter Phase 3 slices. RC status: all MVP slices implemented; remaining items are owner-only or explicitly UNVERIFIED.

## Done (RC)

- [x] Skeleton + auth + CI: workspaces, scrypt/JWT/refresh rotation, typecheck/test/license/audit/secret-scan CI.
- [x] Import + parsing: PDF, EPUB, TXT, pasted text, SSRF-safe URL import with DNS pinning and redirect revalidation.
- [x] TTS + player: queued jobs, alignment, byte-range audio, background/lock-screen config, speed/skip/sleep timer, highlight sync.
- [x] Offline: resumable per-chapter downloads and local playback helpers.
- [x] Metering + quotas + consent: pre-generation estimate, visible remaining minutes, USD caps, scoped consent and worker recheck.
- [x] Library: collections, search, history filter, progress badges, chapter/sentence resume.
- [x] AI summaries: source-cited passages, FACT vs interpretation labels, coverage disclosure.
- [x] Account deletion/export: server export/deletion, local cache purge, encrypted backup purge script.
- [x] Hardening: security review, verifier re-check, Arabic/RTL suite, encrypted backup/restore/prune tests, dependency audit and secret scan.

## Owner-only / UNVERIFIED (see OWNER_QUEUE.md)

- [ ] Live TTS/LLM provider spike: quality, cost, alignment, DPA/no-training evidence.
- [ ] Physical-device tests: background audio, lock-screen controls, offline playback, interruptions, visual RTL/bidi, one-restart native RTL, cache purge after logout/delete.
- [ ] EAS cloud build and installable RC binary.
- [ ] Store listing submission, privacy declarations, legal acceptance, appeal contact and production secrets.
- [ ] Payments/subscriptions, if ever enabled.

## Later (explicitly out of MVP scope)

- OCR for scans, team/enterprise, education integrations, knowledge maps, recommendations, voice cloning, audiobook catalog, extra UI languages.
