# GIR — Account-Sharing Policy (WARN + APPEAL)

This is a product/security policy for the MVP. It deliberately contains **no automatic suspension**: the charter requires WARN + APPEAL, never silent termination.

## Signals

A warning is raised when a user has **three or more active refresh tokens** at login time, or when the operator observes repeated concurrent use from clearly distinct networks. Signals are advisory only.

## Automated behaviour

- `POST /v1/auth/login` emits an audit event `security.possible_sharing` with the active-session count and a hashed client IP. No account is disabled, throttled or deleted.
- `GET /v1/me` returns `security.sharingWarning`. The mobile Account screen shows a non-blocking warning card in AR/FR/EN.
- Access tokens, refresh tokens and documents remain fully usable.

## Human review (operator / owner)

1. Correlate `security.possible_sharing`, `auth.login` and `auth.refreshed` audit rows for the account. Do not treat a hashed IP as proof of identity.
2. If suspicious, **warn** the account through the owner-selected support channel. State the observed signal and ask the user to rotate their password and review active sessions. Never imply a ban.
3. Offer an **appeal**: the user may explain shared family devices, travel, or a compromised device. The appeal contact must be appointed by the owner before production (see `OWNER_QUEUE.md`).
4. A human decides, with evidence, whether to advise a password reset. The system has no automated suspension switch; any future enforcement must be a documented charter change with owner approval.

## Data minimisation

Audit metadata contains counts and hashed IPs only — never document text, passwords, tokens or raw IP addresses.

## Revisit trigger

If false-positive warnings exceed an agreed threshold, or if the owner introduces subscription plans with seat limits, revisit the threshold and document a new decision.
