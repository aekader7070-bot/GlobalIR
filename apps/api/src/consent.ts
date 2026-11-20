/** Consent version and scopes shared by HTTP routes and the async job worker. */
export const CONSENT_VERSION = "2026-11-01";

export const CONSENT_SCOPES = ["third_party_tts", "third_party_llm"] as const;

export type ConsentScope = (typeof CONSENT_SCOPES)[number];
