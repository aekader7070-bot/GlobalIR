# GIR — Runbooks

These are preparation documents for the owner/operator. No production deployment was performed in the workspace.

## 1. Start and health-check the API

```powershell
npm ci
copy .env.example .env
# edit .env: JWT_SECRET, PUBLIC_BASE_URL, CORS_ORIGINS, provider keys, TRUSTED_PROXIES, budgets, GIR_BACKUP_KEY
npm run dev:api
Invoke-RestMethod http://127.0.0.1:8787/health
```

Expected: `ok: true`, provider fields `configured` or `disabled` (disabled is safe without keys).

## 2. Encrypted backup

```powershell
$env:GIR_BACKUP_KEY = "<base64:32bytes from secret manager>"
npm run backup
```

Expected: one `.girbackup` file under `backups/`. Console reports the number of files and whether the SQLite snapshot was consistent. The archive contains no plaintext and cannot be opened without the key.

## 3. Restore

```powershell
npm run restore -- backups/<archive>.girbackup ./data
# review the dry-run output, then:
npm run restore -- backups/<archive>.girbackup ./data --confirm
```

Expected: nested `audio/<userId>/<documentId>/<chapterId>.mp3` paths are restored. Only archived files are written; unrelated files in `data/` are left in place.

## 4. Backup retention

```powershell
npm run backup:prune -- ./backups 7
npm run backup:prune -- ./backups 7 --confirm
```

Default retention: 7 days (`BACKUP_RETENTION_DAYS`). Owner must approve longer retention in the privacy policy.

## 5. Account deletion propagation into backups

After the API deletes an account, purge every retained archive:

```powershell
npm run backup:purge-user -- backups/<archive>.girbackup <userId>
npm run backup:purge-user -- backups/<archive>.girbackup <userId> --confirm
```

Expected: audit row remains, user row and audio entries are removed from the archive, and the archive is re-encrypted. The schedule for MVP is: immediate server deletion, archive purge within 24 hours, retention prune every 7 days. The owner must include this in the final privacy policy.

## 6. Missing key or corrupt archive

- Missing `GIR_BACKUP_KEY`: script fails closed and prints only a configuration message; no unencrypted fallback is written.
- Wrong key or modified archive: AES-GCM authentication fails. Do not delete the archive; ask the operator to locate the correct key.
- Restore refusal: `--confirm` is mandatory. Dry-run never writes.

## 7. Security events

- `auth.refresh_reuse` audit row: revoke all sessions, bump token version, ask the user to sign in again; investigate the source IP hash.
- `security.possible_sharing`: follow `docs/ACCOUNT_SHARING_POLICY.md`. Do not suspend automatically.
- Provider circuit open: check provider status and keys, then let the 30 s cooldown probe recover. Do not disable the breaker.
- `USER_SPEND_CAP` / `GLOBAL_SPEND_CAP`: stop generation, review usage ledger, and raise caps only with owner approval and a budget decision.

## 8. Production configuration checklist (owner)

- Persistent random `JWT_SECRET` (at least 32 chars) in secret manager.
- TLS-only public base URL; `TRUSTED_PROXIES` set only if behind a known reverse proxy.
- Provider keys server-side only; no `EXPO_PUBLIC_*` secret keys.
- Persistent `GIR_BACKUP_KEY`; backup retention and deletion schedule approved.
- Human appeal contact appointed and published.
- No store publication, payments or real-user data until owner authorises.
