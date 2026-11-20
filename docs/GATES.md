# GIR — Self-Gate Sign-offs

Per charter section 5, each phase ends with a SELF-GATE: objective exit criteria met AND sign-off by an independent VERIFIER that did not do the work.

| Gate | Objective exit criteria | Status | Verifier sign-off |
|---|---|---|---|
| Phase 0 — bootstrap | Repo structure, state files, CI skeleton, `.gitignore`, licence inventory | Met; licence inventory and CI evidence regenerated at RC | Pending final re-check |
| Phase 1 — evidence & spikes | Evidence doc, stack spike, TTS spike or UNVERIFIED queue | Met with explicit UNVERIFIED provider/device rows | Pending final re-check |
| Phase 2 — spec & architecture | Decisions, assumptions, API/data/security/privacy documentation | Met via `DECISIONS.md`, `ASSUMPTIONS.md`, `RUNBOOKS.md`, privacy/security drafts | Pending final re-check |
| Phase 3 — slices 1–8 | Acceptance tests, implementation, test runs, verifier review, fixes, heartbeats | Met; 85 tests and slice evidence in `STATE.md` / `test.log` | Pending final re-check |
| Phase 4 — hardening | Security review, audit, RTL suite, backups, quota/cost tests | Code-level criteria met; device/live-provider items remain owner-only UNVERIFIED | Pending final re-check |
| Phase 5 — RC | Reproducible build, tag, `HANDOFF.md`, runbooks, store/privacy drafts, final owner queue | Build/exports/docs complete; local commit and tag follow verifier re-check | Pending final re-check |

The pre-fix verifier verdict was **FAIL** (`docs/evidence/verifier-report.md`). All findings were remediated; the final verifier report will be saved to `docs/evidence/verifier-final-report.md` and these rows updated before the RC tag is moved.
