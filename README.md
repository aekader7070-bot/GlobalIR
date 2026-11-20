# Global Intelligent Reader (GIR)

Arabic-first mobile reader that turns PDF, EPUB, TXT, pasted text and web articles into
synchronized audio, with per-minute usage metering and cited AI summaries.

## Repository layout

```
apps/api            Node 24 HTTP API, SQLite, import parsers, TTS/LLM jobs
apps/mobile         Expo / React Native app (Arabic-first, RTL)
packages/core       Pure domain logic shared by API and app
docs/               State, decisions, evidence, gates, handoff
OWNER_QUEUE.md      Actions only the owner can perform
```

## Local development

Requirements: Node >= 22.5 (24 recommended), npm 10+.

```bash
npm install
npm run build
npm test
npm run dev:api
```

The API listens on `http://localhost:8787` by default. Copy `.env.example` to `.env` for
local configuration. No provider key is required to boot; generation endpoints return
`503 CONFIG_REQUIRED` until one is configured and consent has been granted.

Mobile:

```bash
npm run build -w @gir/core
npm run start:mobile
```

Device builds (background audio, lock-screen controls) require a development build or
EAS build; see `OWNER_QUEUE.md`.

## Status

This repository is a release candidate in progress. `docs/STATE.md` is the source of
truth for what is verified. Claims without evidence in `docs/evidence/` are UNVERIFIED.
