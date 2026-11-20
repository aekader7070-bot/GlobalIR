# GIR — Assumptions Log

All defaults from charter Phase 0 unless contradicted by evidence. Each has a revisit trigger.

| # | Assumption | Value | Basis | Revisit trigger |
|---|------------|-------|-------|-----------------|
| A-01 | Team | One founder + AI agents | Charter default | N/A |
| A-02 | First markets | Maghreb/MENA (Arabic + French) then global | Charter default | Evidence shows different demand |
| A-03 | Content languages | Arabic, French, English | Charter MUST #8 | User research |
| A-04 | API budget | USD 100/month | Charter default | Actual provider invoices |
| A-05 | First release | 12 weeks | Charter default | Slippage in gates |
| A-06 | Free-user COGS cap | USD 0.30/month | Charter default | Observed TTS/LLM cost per audio hour |
| A-07 | TTS cost | $0.20 / 1k chars (ElevenLabs) | Config assumption, UNVERIFIED without keys | Live TTS spike (queued) |
| A-08 | LLM cost | $0.002 / 1k tokens (OpenAI-compatible) | Config assumption, UNVERIFIED without keys | Live LLM spike (queued) |
| A-09 | On-device TTS quality | Acceptable fallback for Arabic/French/English | `expo-speech` platform voices | Device testing (queued) |
| A-10 | SQLite single instance | Sufficient for MVP | Charter "no microservices" | Concurrency/load test failure |
| A-11 | JWT_SECRET | Ephemeral in dev, required in prod | `.env.example` comment | Production deployment |
| A-12 | Background audio | `expo-audio` config plugin + `shouldPlayInBackground` + `setActiveForLockScreen` works on iOS/Android | Expo docs (SDK 58) | Owner device test (queued) |
| A-13 | Offline downloads | No expiry while subscribed | Charter MUST #3 | Legal/policy review |
| A-14 | Backup retention | 7 days default; owner may override | Owner queue / `.env.example` | Privacy review or backup cost change |
| A-15 | Dependency audit | 3 moderate advisories (`minimatch` via `@expo/fingerprint`) accepted for RC; high threshold blocks CI | `docs/evidence/audit.log`; forcing a fix downgrades Expo to 52 (breaking) | Patch release of Expo SDK 58 or a high-severity advisory |
| A-16 | Production transport | HTTPS-only public base URL; HTTP only for private development hosts | `.env.example` / mobile URL validation | Production deployment |
