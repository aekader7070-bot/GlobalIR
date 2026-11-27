import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { rm, stat, unlink } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import { Readable } from "node:stream";
import type { Lang, ParsedDocument, Sentence } from "@gir/core";
import {
  checkQuota,
  cleanExtractedText,
  detectLanguage,
  estimateGeneration,
  segmentText,
} from "@gir/core";
import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { hashIp, hashPassword, newRefreshToken, normalizeEmail, signAccessToken, tokenHash, validateEmail, validatePassword, verifyAccessToken, verifyPassword } from "./auth.js";
import { assertSpendCapAudited } from "./billing.js";
import type { Config } from "./config.js";
import type { AudioAssetRecord, JobRecord, Store, UserRecord } from "./store.js";
import { AppError, badRequest, configRequired, conflict, forbidden, notFound, unauthorized } from "./errors.js";
import { estimateForSentences, type JobRunner } from "./jobs.js";
import { LlmError } from "./providers/llm.js";
import { ProviderError } from "./providers/tts.js";
import { RateLimiter } from "./rateLimit.js";
import { SummaryService } from "./summaries.js";
import { CONSENT_SCOPES, CONSENT_VERSION, type ConsentScope } from "./consent.js";
import { parseUpload } from "./import/index.js";
import { parsePastedText } from "./import/text.js";
import { getRedisClient } from "./redis.js";

export { CONSENT_VERSION, CONSENT_SCOPES } from "./consent.js";

export interface AppDeps {
  config: Config;
  store: Store;
  runner: JobRunner;
  summaryService: SummaryService;
  ttsConfigured: boolean;
  llmConfigured: boolean;
  redis: ReturnType<typeof getRedisClient>;
  emailService?: import("./providers/email.js").EmailService;
  paymentService?: import("./services/payment.js").PaymentService;
  fetchArticle?: (url: string) => Promise<ParsedDocument>;
  kickWorker?: () => void;
}

type Env = {
  Variables: {
    user: UserRecord;
    requestId: string;
  };
};

const registerSchema = z.object({
  email: z.string().max(254),
  password: z.string().max(200),
  displayName: z.string().trim().min(1).max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().max(254),
  password: z.string().max(200),
});

const refreshSchema = z.object({ refreshToken: z.string().min(20).max(500) });

const consentSchema = z.object({
  version: z.string().max(40),
  scopes: z.array(z.enum(["third_party_tts", "third_party_llm"])).max(2).optional(),
});

const textImportSchema = z.object({
  text: z.string().min(20).max(2_000_000),
  title: z.string().trim().max(300).optional(),
});

const urlImportSchema = z.object({ url: z.string().min(8).max(2048) });

const progressSchema = z.object({
  chapterId: z.string().max(100).optional(),
  sentenceId: z.string().max(200).optional(),
  charOffset: z.number().int().min(0).max(5_000_000).optional(),
});

const languageSchema = z.object({ lang: z.enum(["ar", "fr", "en"]) });

const estimateSchema = z.object({
  documentId: z.string().max(100),
  chapterId: z.string().max(100),
});

const jobSchema = z.object({
  documentId: z.string().max(100),
  chapterId: z.string().max(100),
  force: z.boolean().optional(),
});

const collectionSchema = z.object({ name: z.string().trim().min(1).max(80) });
const collectionDocSchema = z.object({ documentId: z.string().max(100) });
const deleteSchema = z.object({ confirm: z.string().max(20) });

const checkoutSchema = z.object({ plan: z.enum(["free", "pro"]) });

async function jsonBody<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw badRequest("INVALID_JSON", "Request body must be valid JSON.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw badRequest(
      "VALIDATION",
      "Invalid request.",
      parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    );
  }
  return parsed.data;
}

function userDto(user: UserRecord) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.display_name,
    plan: user.plan,
    createdAt: user.created_at,
  };
}

function peerIp(c: Context): string {
  const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming;
  return (incoming?.socket?.remoteAddress ?? "").replace(/^::ffff:/i, "");
}

function clientIp(c: Context, config: Config): string {
  // Client-supplied IP headers are ignored unless the socket peer is an explicitly
  // configured trusted proxy. This prevents rate-limit and audit-key bypass.
  const peer = peerIp(c);
  if (peer && config.trustedProxies.includes(peer)) {
    const forwarded = c.req.header("x-forwarded-for")?.split(",").map((value) => value.trim()).find(Boolean);
    return (forwarded ?? c.req.header("x-real-ip") ?? peer).replace(/^::ffff:/i, "");
  }
  return peer || "local";
}

function idHash(c: Context, config: Config): string {
  return hashIp(clientIp(c, config), config.jwtSecret);
}

function requireUser(c: Context<Env>): UserRecord {
  const user = c.get("user");
  if (!user) throw unauthorized();
  return user;
}

function assertConsent(store: Store, userId: string, scope: ConsentScope): void {
  if (!store.hasActiveConsent(userId, CONSENT_VERSION, [scope])) {
    store.audit({ userId, action: "consent.denied", metadata: { scope } });
    throw new AppError(403, "CONSENT_REQUIRED", "Consent for this provider is required before sending document text.");
  }
}

function dominantLanguage(sentences: readonly Sentence[]): Lang {
  const scores: Record<Lang, number> = { ar: 0, fr: 0, en: 0 };
  for (const sentence of sentences) scores[sentence.lang] += Math.max(1, sentence.wordCount);
  return (Object.entries(scores).sort((a, b) => b[1] - a[1])[0]?.[0] as Lang | undefined) ?? "en";
}

async function issueTokens(store: Store, user: UserRecord, config: Config) {
  const refresh = newRefreshToken();
  store.insertRefreshToken({
    id: refresh.id,
    userId: user.id,
    tokenHash: refresh.hash,
    expiresAt: refresh.expiresAt,
  });
  return {
    accessToken: await signAccessToken(user, config.jwtSecret),
    refreshToken: refresh.token,
    expiresIn: 7 * 24 * 60 * 60,
    user: userDto(user),
  };
}

async function buildAuthUser(c: Context<Env>, store: Store, config: Config): Promise<UserRecord | null> {
  const header = c.req.header("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const payload = await verifyAccessToken(header.slice(7), config.jwtSecret);
  if (!payload) return null;
  const user = store.getUserById(payload.userId);
  if (!user || user.deleted_at || user.token_version !== payload.ver) return null;
  return user;
}

function persistDocument(store: Store, user: UserRecord, parsed: ParsedDocument): { id: string; chapters: number; sentences: number } {
  if (parsed.chapters.length === 0) throw new AppError(422, "DOCUMENT_EMPTY", "Document has no readable chapters.");
  if (parsed.chapters.length > 600) throw new AppError(422, "DOCUMENT_TOO_MANY_CHAPTERS", "Document has too many chapters.");

  let totalChars = 0;
  let totalSentences = 0;
  const chapters = [];
  for (const raw of parsed.chapters) {
    const text = cleanExtractedText(raw.text);
    totalChars += text.length;
    if (totalChars > 3_000_000) throw new AppError(413, "DOCUMENT_TOO_LARGE", "Document text exceeds the import limit.");
    if (text.length < 5) continue;
    const prefix = randomUUID();
    const sentences = segmentText(text, { idPrefix: prefix });
    totalSentences += sentences.length;
    if (totalSentences > 50_000) throw new AppError(413, "DOCUMENT_TOO_LARGE", "Document has too many sentences.");
    chapters.push({
      title: cleanExtractedText(raw.title).slice(0, 200) || `Chapter ${chapters.length + 1}`,
      text,
      sentences,
    });
  }
  if (chapters.length === 0) throw new AppError(422, "DOCUMENT_EMPTY", "Document has no readable text.");

  const id = store.createDocument({
    userId: user.id,
    title: cleanExtractedText(parsed.title).slice(0, 300) || "Document",
    ...(parsed.author ? { author: cleanExtractedText(parsed.author).slice(0, 200) } : {}),
    sourceKind: parsed.sourceKind,
    ...(parsed.sourceUrl ? { sourceUrl: parsed.sourceUrl } : {}),
    language: parsed.language,
    chapters,
  });
  return { id, chapters: chapters.length, sentences: totalSentences };
}

export function createApp(deps: AppDeps): Hono<Env> {
  const { config, store, runner, summaryService } = deps;
  const app = new Hono<Env>();
  const limiter = new RateLimiter();

  app.use("*", async (c, next) => {
    const requestId = randomUUID();
    c.set("requestId", requestId);
    c.header("x-request-id", requestId);
    c.header("x-content-type-options", "nosniff");
    c.header("referrer-policy", "no-referrer");
    c.header("x-frame-options", "DENY");
    c.header("cache-control", "no-store");
    const origin = c.req.header("origin");
    if (origin && config.corsOrigins.includes(origin)) {
      c.header("access-control-allow-origin", origin);
      c.header("vary", "origin");
      c.header("access-control-allow-headers", "authorization, content-type");
      c.header("access-control-allow-methods", "GET,POST,PATCH,DELETE,OPTIONS");
      c.header("access-control-max-age", "600");
    }
    if (c.req.method === "OPTIONS") return c.body(null, 204);
    await next();
  });

  app.use(
    "/v1/*",
    bodyLimit({
      maxSize: 30 * 1024 * 1024,
      onError: (c) => c.json({ error: { code: "BODY_TOO_LARGE", message: "Request is too large." } }, 413),
    }),
  );

  app.use("/v1/*", async (c, next) => {
    const user = await buildAuthUser(c, store, config);
    if (user) c.set("user", user);
    await next();
  });

  app.get("/health", (c) =>
    c.json({
      ok: true,
      service: "gir-api",
      version: "0.1.0",
      time: new Date().toISOString(),
      providers: { tts: deps.ttsConfigured ? "configured" : "disabled", llm: deps.llmConfigured ? "configured" : "disabled" },
    }),
  );

  // ---------- auth ----------

  app.post("/v1/auth/register", async (c) => {
    limiter.consume(`register:${clientIp(c, config)}`, 5, 60 * 60 * 1000);
    const body = await jsonBody(c, registerSchema);
    const email = normalizeEmail(body.email);
    if (!validateEmail(email)) throw badRequest("EMAIL_INVALID", "Enter a valid email address.");
    const passwordError = validatePassword(body.password);
    if (passwordError) throw badRequest("PASSWORD_WEAK", passwordError);
    if (store.getUserByEmail(email)) throw conflict("EMAIL_TAKEN", "An account with this email already exists.");

    let user: UserRecord;
    try {
      user = store.createUser({
        email,
        passwordHash: await hashPassword(body.password),
        displayName: body.displayName ?? email.split("@")[0] ?? "Reader",
      });
    } catch (error) {
      if (error instanceof Error && /UNIQUE/i.test(error.message)) {
        throw conflict("EMAIL_TAKEN", "An account with this email already exists.");
      }
      throw error;
    }
    store.audit({ userId: user.id, action: "auth.register", resourceType: "user", resourceId: user.id, ipHash: idHash(c, config) });
    return c.json(await issueTokens(store, user, config), 201);
  });

  app.post("/v1/auth/login", async (c) => {
    limiter.consume(`login:${clientIp(c, config)}`, 20, 60 * 1000);
    const body = await jsonBody(c, loginSchema);
    const email = normalizeEmail(body.email);
    const user = store.getUserByEmail(email);
    const valid = user ? await verifyPassword(body.password, user.password_hash) : false;
    if (!user || !valid || user.deleted_at) {
      store.audit({ action: "auth.login_failed", ipHash: idHash(c, config), metadata: { reason: "invalid_credentials" } });
      throw unauthorized("Email or password is incorrect.");
    }
    const activeSessions = store.countActiveRefreshTokens(user.id);
    if (activeSessions >= 3) {
      // WARN + APPEAL only: never suspend automatically. See docs/ACCOUNT_SHARING_POLICY.md.
      store.audit({
        userId: user.id,
        action: "security.possible_sharing",
        resourceType: "user",
        resourceId: user.id,
        ipHash: idHash(c, config),
        metadata: { activeSessions },
      });
    }
    store.audit({ userId: user.id, action: "auth.login", resourceType: "user", resourceId: user.id, ipHash: idHash(c, config) });
    return c.json(await issueTokens(store, user, config));
  });

  app.post("/v1/auth/refresh", async (c) => {
    limiter.consume(`refresh:${clientIp(c, config)}`, 60, 60 * 1000);
    const body = await jsonBody(c, refreshSchema);
    const row = store.findRefreshToken(tokenHash(body.refreshToken));
    if (!row) throw unauthorized("Session expired. Sign in again.");
    if (row.revoked_at) {
      // Reuse of a rotated token is a breach signal: revoke all sessions.
      store.audit({ userId: row.user_id, action: "auth.refresh_reuse", resourceType: "refresh_token", resourceId: row.id, ipHash: idHash(c, config) });
      store.revokeAllRefreshTokens(row.user_id);
      store.bumpTokenVersion(row.user_id);
      throw unauthorized("Session expired. Sign in again.");
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      throw unauthorized("Session expired. Sign in again.");
    }
    store.revokeRefreshToken(row.id);
    const user = store.getUserById(row.user_id);
    if (!user || user.deleted_at) throw unauthorized("Account is not available.");
    store.audit({ userId: user.id, action: "auth.refreshed", resourceType: "user", resourceId: user.id, ipHash: idHash(c, config) });
    return c.json(await issueTokens(store, user, config));
  });

  app.post("/v1/auth/logout", async (c) => {
    const user = requireUser(c);
    const body = await c.req.json().catch(() => ({}));
    const token = typeof body?.refreshToken === "string" ? body.refreshToken : "";
    if (token) {
      const row = store.findRefreshToken(tokenHash(token));
      if (row && row.user_id === user.id) store.revokeRefreshToken(row.id);
    }
    store.audit({ userId: user.id, action: "auth.logout", ipHash: idHash(c, config) });
    return c.body(null, 204);
  });

  app.get("/v1/me", (c) => {
    const user = requireUser(c);
    limiter.consume(`me:${user.id}`, 120, 60 * 1000);
    return c.json({
      user: userDto(user),
      quota: store.quotaSnapshot(user),
      consent: {
        version: CONSENT_VERSION,
        scopes: CONSENT_SCOPES,
        active: store.hasActiveConsent(user.id, CONSENT_VERSION, CONSENT_SCOPES),
        latest: store.latestConsent(user.id) ?? null,
      },
      security: {
        // WARN + APPEAL policy: informational only, never an automatic suspension.
        sharingWarning: store.countActiveRefreshTokens(user.id) >= 3,
      },
    });
  });

  // ---------- consent ----------

  app.get("/v1/consent", (c) => {
    const user = requireUser(c);
    limiter.consume(`consent:${user.id}`, 30, 60 * 1000);
    return c.json({
      version: CONSENT_VERSION,
      scopes: CONSENT_SCOPES,
      active: store.hasActiveConsent(user.id, CONSENT_VERSION, CONSENT_SCOPES),
      latest: store.latestConsent(user.id) ?? null,
    });
  });

  app.post("/v1/consent", async (c) => {
    const user = requireUser(c);
    const body = await jsonBody(c, consentSchema);
    if (body.version !== CONSENT_VERSION) throw badRequest("CONSENT_VERSION", "Please review the current consent text.");
    const scopes = body.scopes?.length ? body.scopes : [...CONSENT_SCOPES];
    store.grantConsent(user.id, CONSENT_VERSION, scopes.join(","));
    store.audit({ userId: user.id, action: "consent.granted", metadata: { version: CONSENT_VERSION, scopes } });
    return c.json({ active: true, version: CONSENT_VERSION });
  });

  app.delete("/v1/consent", (c) => {
    const user = requireUser(c);
    store.revokeConsents(user.id);
    store.audit({ userId: user.id, action: "consent.revoked" });
    return c.body(null, 204);
  });

  // ---------- import ----------

  app.post("/v1/import/upload", async (c) => {
    const user = requireUser(c);
    limiter.consume(`import:${user.id}`, 20, 60 * 60 * 1000);
    const form = await c.req.formData().catch(() => null);
    const file = form?.get("file");
    if (!form || !(file instanceof File)) throw badRequest("FILE_REQUIRED", "Attach a PDF, EPUB or TXT file.");
    if (file.size > 25 * 1024 * 1024) throw new AppError(413, "FILE_TOO_LARGE", "File exceeds the 25 MB limit.");
    const buffer = Buffer.from(await file.arrayBuffer());
    let parsed: ParsedDocument;
    try {
      parsed = await parseUpload({ buffer, filename: file.name, mimeType: file.type });
    } catch (error) {
      throw new AppError(422, "IMPORT_FAILED", error instanceof Error ? error.message : "Could not parse this file.");
    }
    const result = persistDocument(store, user, parsed);
    store.audit({ userId: user.id, action: "document.imported", resourceType: "document", resourceId: result.id, metadata: { kind: "upload", chapters: result.chapters } });
    return c.json(result, 201);
  });

  app.post("/v1/import/text", async (c) => {
    const user = requireUser(c);
    limiter.consume(`import:${user.id}`, 20, 60 * 60 * 1000);
    const body = await jsonBody(c, textImportSchema);
    let parsed: ParsedDocument;
    try {
      parsed = parsePastedText(body.text);
    } catch (error) {
      throw new AppError(422, "IMPORT_FAILED", error instanceof Error ? error.message : "Could not parse text.");
    }
    if (body.title) parsed = { ...parsed, title: body.title };
    const result = persistDocument(store, user, parsed);
    store.audit({ userId: user.id, action: "document.imported", resourceType: "document", resourceId: result.id, metadata: { kind: "paste" } });
    return c.json(result, 201);
  });

  app.post("/v1/import/url", async (c) => {
    const user = requireUser(c);
    limiter.consume(`import:${user.id}`, 20, 60 * 60 * 1000);
    const body = await jsonBody(c, urlImportSchema);
    if (!deps.fetchArticle) throw configRequired("Web import is not available on this server.");
    const parsed = await deps.fetchArticle(body.url);
    const result = persistDocument(store, user, { ...parsed, sourceKind: "url", sourceUrl: body.url });
    store.audit({ userId: user.id, action: "document.imported", resourceType: "document", resourceId: result.id, metadata: { kind: "url" } });
    return c.json(result, 201);
  });

  // ---------- documents ----------

  app.get("/v1/documents", (c) => {
    const user = requireUser(c);
    limiter.consume(`documents:${user.id}`, 180, 60 * 1000);
    const q = c.req.query("q");
    const collection = c.req.query("collection");
    if (q && q.trim().length < 2) throw badRequest("SEARCH_TOO_SHORT", "Search needs at least 2 characters.");
    const documents = store.listDocuments(user.id, q, collection).map((document) => ({
      id: document.id,
      title: document.title,
      author: document.author,
      sourceKind: document.source_kind,
      language: document.language,
      chapterCount: document.chapterCount,
      createdAt: document.created_at,
      updatedAt: document.updated_at,
      progress: {
        chapterId: document.progress_chapter_id,
        sentenceId: document.progress_sentence_id,
        charOffset: document.progress_char,
      },
    }));
    return c.json({ documents });
  });

  app.get("/v1/documents/:id", (c) => {
    const user = requireUser(c);
    limiter.consume(`document:${user.id}`, 180, 60 * 1000);
    const detail = store.getDocumentDetail(c.req.param("id"), user.id);
    const assets = store.listAssets(c.req.param("id"));
    return c.json({
      ...detail,
      audio: assets.map((asset) => ({
        assetId: asset.id,
        chapterId: asset.chapter_id,
        durationSeconds: asset.duration_seconds,
        bytes: asset.bytes,
        createdAt: asset.created_at,
      })),
    });
  });

  app.patch("/v1/documents/:id/progress", async (c) => {
    const user = requireUser(c);
    const body = await jsonBody(c, progressSchema);
    store.updateProgress(user.id, c.req.param("id"), body);
    return c.json({ ok: true });
  });

  app.patch("/v1/sentences/:id/language", async (c) => {
    const user = requireUser(c);
    const body = await jsonBody(c, languageSchema);
    const sentence = store.updateSentenceLanguage(user.id, c.req.param("id"), body.lang);
    store.audit({
      userId: user.id,
      action: "sentence.language_override",
      resourceType: "sentence",
      resourceId: sentence.id,
      metadata: { lang: body.lang },
    });
    return c.json({ sentence });
  });

  app.delete("/v1/documents/:id", async (c) => {
    const user = requireUser(c);
    const paths = store.deleteDocument(c.req.param("id"), user.id);
    await Promise.all(paths.map((path) => unlink(path).catch(() => undefined)));
    store.audit({ userId: user.id, action: "document.deleted", resourceType: "document", resourceId: c.req.param("id") });
    return c.body(null, 204);
  });

  // ---------- audio ----------

  app.get("/v1/audio/:assetId", async (c) => {
    const user = requireUser(c);
    limiter.consume(`audio:${user.id}`, 600, 60 * 1000);
    const asset = store.getAssetForUser(c.req.param("assetId"), user.id);
    if (!asset) throw notFound("Audio not found.");
    return streamAudio(c, asset, config.dataDir);
  });

  app.get("/v1/audio/:assetId/alignment", (c) => {
    const user = requireUser(c);
    limiter.consume(`alignment:${user.id}`, 300, 60 * 1000);
    const asset = store.getAssetForUser(c.req.param("assetId"), user.id);
    if (!asset) throw notFound("Audio not found.");
    if (!asset.alignment_json) throw notFound("Alignment not available.");
    return c.json(JSON.parse(asset.alignment_json));
  });

  // ---------- usage and TTS ----------

  // Subscription / payment endpoints
  app.get("/v1/billing/plans", (c) => {
    return c.json({
      plans: [
        { id: "free", name: "Free", price: 0, features: ["60 min/month", "Basic TTS"] },
        { id: "pro", name: "Pro", price: 9.99, features: ["1200 min/month", "Priority queue", "Advanced summaries"] },
      ],
    });
  });

  app.post("/v1/billing/checkout", async (c) => {
    const user = requireUser(c);
    const body = await jsonBody(c, checkoutSchema);
    const plan = body.plan as "free" | "pro";
    if (!deps.paymentService) throw new AppError(503, "PAYMENT_NOT_CONFIGURED", "Payment provider is not configured.");
    const successUrl = `${config.publicBaseUrl}/account?checkout=success`;
    const cancelUrl = `${config.publicBaseUrl}/account?checkout=cancel`;
    const session = await deps.paymentService.createCheckoutSession(plan, successUrl, cancelUrl);
    return c.json({ url: session.url }, 201);
  });

  app.get("/v1/usage", async (c) => {
    const user = requireUser(c);
    const cacheKey = `usage:${user.id}`;
    const cached = await deps.redis.get(cacheKey);
    if (cached) {
      try {
        return c.json(JSON.parse(cached));
      } catch {
        return c.json({ monthlyQuotaMinutes: 60, usedMinutes: 0, reservedMinutes: 0, remainingMinutes: 60 });
      }
    }
    const quota = store.quotaSnapshot(user);
    await deps.redis.setex(cacheKey, 300, JSON.stringify(quota)); // 5 minute TTL
    return c.json(quota);
  });

  app.post("/v1/tts/estimate", async (c) => {
    const user = requireUser(c);
    const body = await jsonBody(c, estimateSchema);
    const { document, chapter, sentences } = store.estimateForChapter(body.chapterId, user.id);
    if (chapter.document_id !== document.id) throw notFound("Chapter not found.");
    const lang = dominantLanguage(sentences);
    const estimate = estimateForSentences(sentences, lang, config.tts.costPer1kCharsUsd);
    const quota = store.quotaSnapshot(user);
    const decision = checkQuota(
      { quotaMinutes: quota.monthlyQuotaMinutes, usedMinutes: quota.usedMinutes, reservedMinutes: quota.reservedMinutes },
      estimate.minutes,
    );
    return c.json({
      documentId: document.id,
      chapterId: chapter.id,
      lang,
      estimate,
      quota,
      allowed: decision.allowed && estimate.minutes <= config.quotas.maxTtsMinutesPerJob,
      shortfallMinutes: decision.shortfallMinutes,
      maxMinutesPerJob: config.quotas.maxTtsMinutesPerJob,
    });
  });

  app.post("/v1/tts/jobs", async (c) => {
    const user = requireUser(c);
    assertConsent(store, user.id, "third_party_tts");
    if (!deps.ttsConfigured) throw configRequired("Server TTS is not configured. Use on-device reading instead.");
    limiter.consume(`tts:${user.id}`, 40, 60 * 60 * 1000);
    const body = await jsonBody(c, jobSchema);
    const { document, chapter, sentences } = store.estimateForChapter(body.chapterId, user.id);
    if (chapter.document_id !== document.id) throw notFound("Chapter not found.");

    const existing = store.getAssetForChapter(chapter.id);
    if (existing && !body.force) {
      return c.json({ reused: true, assetId: existing.id, durationSeconds: existing.duration_seconds, status: "done" });
    }

    const lang = dominantLanguage(sentences);
    const estimate = estimateForSentences(sentences, lang, config.tts.costPer1kCharsUsd);
    if (estimate.minutes > config.quotas.maxTtsMinutesPerJob) {
      throw new AppError(413, "CHAPTER_TOO_LONG", `This chapter needs ${estimate.minutes} minutes; the per-job limit is ${config.quotas.maxTtsMinutesPerJob}.`);
    }
    assertSpendCapAudited(store, config, user, estimate.providerCostUsd, {
      resourceType: "chapter",
      resourceId: chapter.id,
      scope: "third_party_tts",
    });
    const voiceId = document.voice_id || config.tts.voiceIds[lang] || config.tts.defaultVoiceId;
    if (!voiceId) throw configRequired(`No ${lang} voice is configured on the server.`);
    store.setDocumentVoice(document.id, "elevenlabs", voiceId);

    const job = store.createJob({
      user,
      document,
      chapter,
      estimateMinutes: estimate.minutes,
      providerCostUsd: estimate.providerCostUsd,
      provider: "elevenlabs",
      voiceId,
      lang,
    });
    store.audit({ userId: user.id, action: "tts.queued", resourceType: "job", resourceId: job.id, metadata: { minutes: estimate.minutes, scope: "third_party_tts" } });
    deps.kickWorker?.();
    return c.json({ job: jobDto(job), estimate, quota: store.quotaSnapshot(user) }, 202);
  });

  app.get("/v1/tts/jobs/:id", (c) => {
    const user = requireUser(c);
    const job = store.getJobForUser(c.req.param("id"), user.id);
    const asset = job.status === "done" ? store.getAssetForChapter(job.chapter_id) : undefined;
    return c.json({ job: jobDto(job), asset: asset ? { assetId: asset.id, durationSeconds: asset.duration_seconds } : null });
  });

  // ---------- summaries ----------

  app.post("/v1/documents/:id/summaries", async (c) => {
    const user = requireUser(c);
    assertConsent(store, user.id, "third_party_llm");
    if (!deps.llmConfigured) throw configRequired("AI summarization is not configured on this server.");
    limiter.consume(`summary:${user.id}`, 20, 60 * 60 * 1000);
    const document = store.getDocumentForUser(c.req.param("id"), user.id);
    try {
      const summary = await summaryService.generate(user, document);
      return c.json(summary, 201);
    } catch (error) {
      if (error instanceof LlmError) {
        throw new AppError(error.retryable ? 502 : 503, error.code, error.message);
      }
      throw error;
    }
  });

  app.get("/v1/documents/:id/summaries", (c) => {
    const user = requireUser(c);
    limiter.consume(`summaries-read:${user.id}`, 120, 60 * 1000);
    store.getDocumentForUser(c.req.param("id"), user.id);
    return c.json({ summaries: summaryService.list(user.id, c.req.param("id")) });
  });

  // ---------- collections ----------

  app.get("/v1/collections", (c) => {
    const user = requireUser(c);
    return c.json({ collections: store.listCollections(user.id) });
  });

  app.post("/v1/collections", async (c) => {
    const user = requireUser(c);
    const body = await jsonBody(c, collectionSchema);
    return c.json(store.createCollection(user.id, body.name), 201);
  });

  app.post("/v1/collections/:id/documents", async (c) => {
    const user = requireUser(c);
    const body = await jsonBody(c, collectionDocSchema);
    store.addToCollection(user.id, c.req.param("id"), body.documentId);
    return c.json({ ok: true }, 201);
  });

  app.delete("/v1/collections/:id/documents/:documentId", (c) => {
    const user = requireUser(c);
    store.removeFromCollection(user.id, c.req.param("id"), c.req.param("documentId"));
    return c.body(null, 204);
  });

  // ---------- account ----------

  app.get("/v1/account/export", async (c) => {
    const user = requireUser(c);
    limiter.consume(`export:${user.id}`, 3, 24 * 60 * 60 * 1000);
    const data = store.exportUser(user.id);
    store.audit({ userId: user.id, action: "account.exported" });
    c.header("content-disposition", `attachment; filename="gir-export-${new Date().toISOString().slice(0, 10)}.json"`);
    c.header("content-type", "application/json; charset=utf-8");
    return c.body(JSON.stringify(data, null, 2));
  });

  app.delete("/v1/account", async (c) => {
    const user = requireUser(c);
    const body = await jsonBody(c, deleteSchema);
    if (body.confirm !== "DELETE") throw badRequest("CONFIRM_REQUIRED", 'Type "DELETE" to confirm.');
    store.audit({ userId: user.id, action: "account.deleted", resourceType: "user", resourceId: user.id, ipHash: idHash(c, config) });
    store.createDeletionReceipt(user.id);
    store.deleteUser(user.id);
    await rm(join(config.dataDir, "audio", user.id), { recursive: true, force: true }).catch(() => undefined);
    return c.body(null, 204);
  });

  app.notFound((c) => c.json({ error: { code: "NOT_FOUND", message: "Endpoint not found." } }, 404));

  app.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json(
        { error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } },
        error.status as 400,
      );
    }
    if (error instanceof ProviderError) {
      return c.json({ error: { code: error.code, message: error.message } }, error.retryable ? 502 : 503);
    }
    if (error instanceof LlmError) {
      return c.json({ error: { code: error.code, message: error.message } }, error.retryable ? 502 : 503);
    }
    console.error(`[api] unhandled error request=${c.get("requestId") ?? "?"}`, error);
    return c.json({ error: { code: "INTERNAL", message: "Something went wrong." } }, 500);
  });

  return app;
}

function jobDto(job: JobRecord) {
  return {
    id: job.id,
    documentId: job.document_id,
    chapterId: job.chapter_id,
    status: job.status,
    lang: job.lang,
    reservedMinutes: job.reserved_minutes,
    attempts: job.attempts,
    errorCode: job.error_code,
    errorMessage: job.error_message,
    createdAt: job.created_at,
    finishedAt: job.finished_at,
  };
}

async function streamAudio(c: Context, asset: AudioAssetRecord, dataDir: string): Promise<Response> {
  const root = resolve(dataDir);
  const path = resolve(asset.path);
  const relativePath = relative(root, path);
  if (relativePath.startsWith("..") || isAbsolute(relativePath) || relativePath === "") {
    throw forbidden("Invalid audio path.");
  }
  let info;
  try {
    info = await stat(path);
  } catch {
    throw notFound("Audio file is missing.");
  }
  const range = c.req.header("range");
  const baseHeaders: Record<string, string> = {
    "content-type": asset.mime,
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=3600",
    "content-disposition": "inline",
  };
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) throw badRequest("RANGE_INVALID", "Invalid range header.");
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), info.size - 1) : info.size - 1;
    if (start > end || start >= info.size) {
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${info.size}` } });
    }
    const stream = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream;
    return new Response(stream, {
      status: 206,
      headers: {
        ...baseHeaders,
        "content-range": `bytes ${start}-${end}/${info.size}`,
        "content-length": String(end - start + 1),
      },
    });
  }
  const stream = Readable.toWeb(createReadStream(path)) as ReadableStream;
  return new Response(stream, { status: 200, headers: { ...baseHeaders, "content-length": String(info.size) } });
}
