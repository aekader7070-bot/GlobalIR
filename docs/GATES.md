# GIR — Self-Gate Sign-offs

Per charter section 5, each phase ends with a SELF-GATE: objective exit criteria met AND sign-off by an independent VERIFIER that did not do the work.

| Gate | Objective exit criteria | Status | Verifier sign-off |
|---|---|---|---|
| Phase 0 — bootstrap | Repo structure, state files, CI skeleton, `.gitignore`, licence inventory | Met; licence inventory and CI evidence regenerated at RC | **SIGNED** — `docs/evidence/verifier-final-report.md` §5 |
| Phase 1 — evidence & spikes | Evidence doc, stack spike, TTS spike or UNVERIFIED queue | Met with explicit UNVERIFIED provider/device rows | **SIGNED with UNVERIFIED** — verifier final report §5; owner queue items 1–2 |
| Phase 2 — spec & architecture | Decisions, assumptions, API/data/security/privacy documentation | Met via `DECISIONS.md`, `ASSUMPTIONS.md`, `RUNBOOKS.md`, privacy/security drafts | **SIGNED** — verifier final report §5 |
| Phase 3 — slices 1–8 | Acceptance tests, implementation, test runs, verifier review, fixes, heartbeats | Met; 87 tests and slice evidence in `STATE.md` / `test.log` | **SIGNED** — verifier final report §5 |
| Phase 4 — hardening | Security review, audit, RTL suite, backups, quota/cost tests | Code-level criteria met; device/live-provider items remain owner-only UNVERIFIED | **SIGNED with residual R-14** — verifier final report §5 |
| Phase 5 — RC | Reproducible build, tag, `HANDOFF.md`, runbooks, store/privacy drafts, final owner queue | Build/exports/docs/commit complete; tag created after these sign-offs | **SIGNED after pre-tag conditions closed** — verifier final report §5 |

The pre-fix verifier verdict was **FAIL** (`docs/evidence/verifier-report.md`). All findings were remediated and re-verified: the independent final report is `docs/evidence/verifier-final-report.md` (PASS), including a final closure addendum at the tagged commit. Its four pre-tag conditions were closed by fixing the `HANDOFF.md` tag claim, implementing audited spend denials with worker-side cap recheck, signing these gates, and creating the local `v0.1.0-rc1` tag at `aafd8d2f09bc1e18fa7cccb9a8cd81c03a59bf92`. No publication, deployment, real keys or real user data were involved.
