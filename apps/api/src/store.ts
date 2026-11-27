import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Chapter, Lang, Sentence, UsageSnapshot } from "@gir/core";
import { roundMinutes } from "@gir/core";
import { monthPeriod, nowIso, withTransaction } from "./db.js";
import { AppError } from "./errors.js";

export interface UserRecord {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  plan: "free" | "pro";
  token_version: number;
  created_at: string;
  deleted_at: string | null;
}

export interface DocumentRecord {
  id: string;
  user_id: string;
  title: string;
  author: string | null;
  source_kind: string;
  source_url: string | null;
  language: Lang;
  voice_id: string | null;
  tts_provider: string | null;
  progress_chapter_id: string | null;
  progress_sentence_id: string | null;
  progress_char: number;
  progress_updated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChapterRecord {
  id: string;
  document_id: string;
  idx: number;
  title: string;
  text: string;
  char_count: number;
  word_count: number;
}

export interface AudioAssetRecord {
  id: string;
  user_id: string;
  document_id: string;
  chapter_id: string;
  path: string;
  mime: string;
  duration_seconds: number;
  bytes: number;
  alignment_json: string | null;
  provider: string;
  created_at: string;
}

export interface JobRecord {
  id: string;
  user_id: string;
  document_id: string;
  chapter_id: string;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  provider: string;
  voice_id: string;
  lang: Lang;
  reserved_minutes: number;
  provider_cost_usd: number;
  attempts: number;
  next_attempt_at: string;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface SummaryRecord {
  id: string;
  user_id: string;
  document_id: string;
  model: string;
  overview: string;
  claims_json: string;
  coverage_json: string;
  created_at: string;
}

export interface NewChapter {
  title: string;
  text: string;
  sentences: Sentence[];
}

export class Store {
  constructor(
    readonly db: DatabaseSync,
    private readonly quotas: { freeMonthlyMinutes: number; proMonthlyMinutes: number },
  ) {}

  // ---------- users and auth ----------

  createUser(input: { email: string; passwordHash: string; displayName: string }): UserRecord {
    const id = randomUUID();
    const createdAt = nowIso();
    this.db
      .prepare(
        "INSERT INTO users (id, email, password_hash, display_name, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(id, input.email, input.passwordHash, input.displayName, createdAt);
    return this.getUserById(id) as UserRecord;
  }

  getUserById(id: string): UserRecord | undefined {
    return this.db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRecord | undefined;
  }

  getUserByEmail(email: string): UserRecord | undefined {
    return this.db.prepare("SELECT * FROM users WHERE email = ?").get(email) as UserRecord | undefined;
  }

  deleteUser(userId: string): void {
    this.db.prepare("DELETE FROM users WHERE id = ?").run(userId);
  }

  insertRefreshToken(input: { id: string; userId: string; tokenHash: string; expiresAt: string }): void {
    this.db
      .prepare(
        "INSERT INTO refresh_tokens (id, user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(input.id, input.userId, input.tokenHash, nowIso(), input.expiresAt);
  }

  findRefreshToken(tokenHash: string): { id: string; user_id: string; expires_at: string; revoked_at: string | null } | undefined {
    return this.db
      .prepare("SELECT id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ?")
      .get(tokenHash) as
      | { id: string; user_id: string; expires_at: string; revoked_at: string | null }
      | undefined;
  }

  revokeRefreshToken(id: string): void {
    this.db.prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE id = ?").run(nowIso(), id);
  }

  revokeAllRefreshTokens(userId: string): void {
    this.db.prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").run(nowIso(), userId);
  }

  bumpTokenVersion(userId: string): void {
    this.db.prepare("UPDATE users SET token_version = token_version + 1 WHERE id = ?").run(userId);
  }

  countActiveRefreshTokens(userId: string): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS count FROM refresh_tokens WHERE user_id = ? AND revoked_at IS NULL")
      .get(userId) as { count: number };
    return row.count;
  }

  // ---------- consent ----------

  grantConsent(userId: string, version: string, scopes: string): string {
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO consents (id, user_id, version, scopes, granted_at) VALUES (?, ?, ?, ?, ?)")
      .run(id, userId, version, scopes, nowIso());
    return id;
  }

  hasActiveConsent(userId: string, version: string, requiredScopes: readonly string[] = []): boolean {
    const row = this.db
      .prepare(
        "SELECT id, scopes FROM consents WHERE user_id = ? AND version = ? AND revoked_at IS NULL ORDER BY granted_at DESC LIMIT 1",
      )
      .get(userId, version) as { id: string; scopes: string } | undefined;
    if (!row) return false;
    const granted = new Set(row.scopes.split(",").map((scope) => scope.trim()).filter(Boolean));
    return requiredScopes.every((scope) => granted.has(scope));
  }

  latestConsent(userId: string): Record<string, unknown> | undefined {
    return this.db
      .prepare("SELECT * FROM consents WHERE user_id = ? ORDER BY granted_at DESC LIMIT 1")
      .get(userId) as Record<string, unknown> | undefined;
  }

  revokeConsents(userId: string): void {
    this.db.prepare("UPDATE consents SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").run(nowIso(), userId);
  }

  // ---------- documents ----------

  createDocument(input: {
    userId: string;
    title: string;
    author?: string;
    sourceKind: string;
    sourceUrl?: string;
    language: Lang;
    chapters: NewChapter[];
  }): string {
    const documentId = randomUUID();
    const createdAt = nowIso();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO documents (id, user_id, title, author, source_kind, source_url, language, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          documentId,
          input.userId,
          input.title,
          input.author ?? null,
          input.sourceKind,
          input.sourceUrl ?? null,
          input.language,
          createdAt,
          createdAt,
        );

      const chapterStmt = this.db.prepare(
        "INSERT INTO chapters (id, document_id, idx, title, text, char_count, word_count) VALUES (?, ?, ?, ?, ?, ?, ?)",
      );
      const sentenceStmt = this.db.prepare(
        `INSERT INTO sentences (id, document_id, chapter_id, idx, text, lang, lang_override, char_start, char_end, word_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      input.chapters.forEach((chapter, chapterIndex) => {
        const chapterId = randomUUID();
        chapterStmt.run(
          chapterId,
          documentId,
          chapterIndex,
          chapter.title,
          chapter.text,
          [...chapter.text].length,
          chapter.sentences.reduce((sum, sentence) => sum + sentence.wordCount, 0),
        );
        for (const sentence of chapter.sentences) {
          sentenceStmt.run(
            sentence.id,
            documentId,
            chapterId,
            sentence.index,
            sentence.text,
            sentence.lang,
            sentence.langOverride ? 1 : 0,
            sentence.charStart,
            sentence.charEnd,
            sentence.wordCount,
          );
        }
      });
    });
    return documentId;
  }

  listDocuments(userId: string, query?: string, collectionId?: string): Array<DocumentRecord & { chapterCount: number }> {
    const search = query?.trim();
    const params: Array<string> = [userId];
    let sql = `SELECT d.*, (SELECT COUNT(*) FROM chapters c WHERE c.document_id = d.id) AS chapterCount
               FROM documents d WHERE d.user_id = ?`;
    if (search) {
      sql += ` AND (d.title LIKE ? ESCAPE '\\' OR COALESCE(d.author,'') LIKE ? ESCAPE '\\'
               OR EXISTS (SELECT 1 FROM chapters c2 WHERE c2.document_id = d.id AND c2.text LIKE ? ESCAPE '\\'))`;
      const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      params.push(like, like, like);
    }
    if (collectionId) {
      sql += ` AND EXISTS (SELECT 1 FROM collection_documents cd WHERE cd.collection_id = ? AND cd.document_id = d.id)`;
      params.push(collectionId);
    }
    sql += " ORDER BY d.updated_at DESC LIMIT 200";
    return this.db.prepare(sql).all(...params) as unknown as Array<DocumentRecord & { chapterCount: number }>;
  }

  getDocument(documentId: string): DocumentRecord | undefined {
    return this.db.prepare("SELECT * FROM documents WHERE id = ?").get(documentId) as DocumentRecord | undefined;
  }

  getDocumentForUser(documentId: string, userId: string): DocumentRecord {
    const document = this.getDocument(documentId);
    if (!document || document.user_id !== userId) throw new AppError(404, "NOT_FOUND", "Document not found.");
    return document;
  }

  getChapters(documentId: string): ChapterRecord[] {
    return this.db.prepare("SELECT * FROM chapters WHERE document_id = ? ORDER BY idx").all(documentId) as unknown as ChapterRecord[];
  }

  getChapter(chapterId: string): ChapterRecord | undefined {
    return this.db.prepare("SELECT * FROM chapters WHERE id = ?").get(chapterId) as ChapterRecord | undefined;
  }

  getSentences(chapterId: string): Sentence[] {
    const rows = this.db
      .prepare("SELECT * FROM sentences WHERE chapter_id = ? ORDER BY idx")
      .all(chapterId) as Array<{
      id: string;
      idx: number;
      text: string;
      lang: Lang;
      lang_override: number;
      char_start: number;
      char_end: number;
      word_count: number;
    }>;
    return rows.map((row) => ({
      id: row.id,
      index: row.idx,
      text: row.text,
      lang: row.lang,
      charStart: row.char_start,
      charEnd: row.char_end,
      wordCount: row.word_count,
      ...(row.lang_override ? { langOverride: true } : {}),
    }));
  }

  updateSentenceLanguage(userId: string, sentenceId: string, lang: Lang): Sentence {
    const row = this.db
      .prepare(
        `SELECT s.* FROM sentences s
         JOIN documents d ON d.id = s.document_id
         WHERE s.id = ? AND d.user_id = ?`,
      )
      .get(sentenceId, userId) as
      | {
          id: string;
          idx: number;
          text: string;
          char_start: number;
          char_end: number;
          word_count: number;
        }
      | undefined;
    if (!row) throw new AppError(404, "NOT_FOUND", "Sentence not found.");
    this.db.prepare("UPDATE sentences SET lang = ?, lang_override = 1 WHERE id = ?").run(lang, sentenceId);
    return {
      id: row.id,
      index: row.idx,
      text: row.text,
      lang,
      charStart: row.char_start,
      charEnd: row.char_end,
      wordCount: row.word_count,
      langOverride: true,
    };
  }

  getDocumentDetail(documentId: string, userId: string): Record<string, unknown> {
    const document = this.getDocumentForUser(documentId, userId);

    // Single query for all sentences of this document — avoids N queries (one per chapter).
    const sentenceRows = this.db
      .prepare("SELECT * FROM sentences WHERE document_id = ? ORDER BY chapter_id, idx")
      .all(documentId) as Array<{
      id: string;
      idx: number;
      text: string;
      lang: Lang;
      lang_override: number;
      char_start: number;
      char_end: number;
      word_count: number;
      chapter_id: string;
    }>;

    const sentencesByChapter = new Map<string, Sentence[]>();
    for (const chapter of this.getChapters(documentId)) {
      sentencesByChapter.set(chapter.id, []);
    }
    for (const row of sentenceRows) {
      const key = row.chapter_id;
      if (sentencesByChapter.has(key)) {
        sentencesByChapter.get(key)!.push({
          id: row.id,
          index: row.idx,
          text: row.text,
          lang: row.lang,
          charStart: row.char_start,
          charEnd: row.char_end,
          wordCount: row.word_count,
        });
      }
    }

    const chapters = this.getChapters(documentId).map((chapter) => ({
      id: chapter.id,
      index: chapter.idx,
      title: chapter.title,
      text: chapter.text,
      charCount: chapter.char_count,
      wordCount: chapter.word_count,
      sentences: sentencesByChapter.get(chapter.id) ?? [],
    }));
    return {
      id: document.id,
      title: document.title,
      author: document.author,
      sourceKind: document.source_kind,
      sourceUrl: document.source_url,
      language: document.language,
      createdAt: document.created_at,
      updatedAt: document.updated_at,
      progress: {
        chapterId: document.progress_chapter_id,
        sentenceId: document.progress_sentence_id,
        charOffset: document.progress_char,
        updatedAt: document.progress_updated_at,
      },
      chapters,
    };
  }

  updateProgress(
    userId: string,
    documentId: string,
    input: { chapterId?: string; sentenceId?: string; charOffset?: number },
  ): void {
    this.getDocumentForUser(documentId, userId);
    this.db
      .prepare(
        `UPDATE documents SET progress_chapter_id = COALESCE(?, progress_chapter_id),
         progress_sentence_id = COALESCE(?, progress_sentence_id),
         progress_char = COALESCE(?, progress_char), progress_updated_at = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
      )
      .run(
        input.chapterId ?? null,
        input.sentenceId ?? null,
        input.charOffset ?? null,
        nowIso(),
        nowIso(),
        documentId,
        userId,
      );
  }

  setDocumentVoice(documentId: string, provider: string, voiceId: string): void {
    this.db
      .prepare("UPDATE documents SET voice_id = ?, tts_provider = ?, updated_at = ? WHERE id = ?")
      .run(voiceId, provider, nowIso(), documentId);
  }

  listAssets(documentId: string): Array<Pick<AudioAssetRecord, "id" | "chapter_id" | "duration_seconds" | "bytes" | "created_at">> {
    return this.db
      .prepare(
        "SELECT id, chapter_id, duration_seconds, bytes, created_at FROM audio_assets WHERE document_id = ? ORDER BY created_at",
      )
      .all(documentId) as Array<Pick<AudioAssetRecord, "id" | "chapter_id" | "duration_seconds" | "bytes" | "created_at">>;
  }

  deleteDocument(documentId: string, userId: string): string[] {
    const document = this.getDocumentForUser(documentId, userId);
    const paths = this.db
      .prepare("SELECT path FROM audio_assets WHERE document_id = ?")
      .all(document.id) as Array<{ path: string }>;
    this.db.prepare("DELETE FROM documents WHERE id = ?").run(documentId);
    return paths.map((row) => row.path);
  }

  // ---------- collections ----------

  createCollection(userId: string, name: string): Record<string, unknown> {
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO collections (id, user_id, name, created_at) VALUES (?, ?, ?, ?)")
      .run(id, userId, name, nowIso());
    return { id, name, createdAt: nowIso() };
  }

  listCollections(userId: string): Array<Record<string, unknown>> {
    return this.db
      .prepare(
        `SELECT c.id, c.name, c.created_at AS createdAt,
          (SELECT COUNT(*) FROM collection_documents cd WHERE cd.collection_id = c.id) AS documentCount
         FROM collections c WHERE c.user_id = ? ORDER BY c.created_at DESC`,
      )
      .all(userId) as Array<Record<string, unknown>>;
  }

  addToCollection(userId: string, collectionId: string, documentId: string): void {
    const collection = this.db
      .prepare("SELECT id FROM collections WHERE id = ? AND user_id = ?")
      .get(collectionId, userId);
    if (!collection) throw new AppError(404, "NOT_FOUND", "Collection not found.");
    this.getDocumentForUser(documentId, userId);
    this.db
      .prepare(
        "INSERT OR IGNORE INTO collection_documents (collection_id, document_id, added_at) VALUES (?, ?, ?)",
      )
      .run(collectionId, documentId, nowIso());
  }

  removeFromCollection(userId: string, collectionId: string, documentId: string): void {
    const collection = this.db
      .prepare("SELECT id FROM collections WHERE id = ? AND user_id = ?")
      .get(collectionId, userId);
    if (!collection) throw new AppError(404, "NOT_FOUND", "Collection not found.");
    this.db
      .prepare("DELETE FROM collection_documents WHERE collection_id = ? AND document_id = ?")
      .run(collectionId, documentId);
  }

  // ---------- usage and jobs ----------

  quotaSnapshot(user: UserRecord): UsageSnapshot {
    const { period, start, end } = monthPeriod();
    const quota = user.plan === "pro" ? this.quotas.proMonthlyMinutes : this.quotas.freeMonthlyMinutes;
    const used = this.db
      .prepare("SELECT COALESCE(SUM(minutes),0) AS minutes FROM usage_ledger WHERE user_id = ? AND period = ? AND kind = 'tts'")
      .get(user.id, period) as { minutes: number };
    const reserved = this.db
      .prepare(
        "SELECT COALESCE(SUM(minutes),0) AS minutes FROM reservations WHERE user_id = ? AND status = 'reserved' AND expires_at > ?",
      )
      .get(user.id, nowIso()) as { minutes: number };
    const usedMinutes = roundMinutes(used.minutes);
    const reservedMinutes = roundMinutes(reserved.minutes);
    return {
      plan: user.plan,
      monthlyQuotaMinutes: quota,
      usedMinutes,
      reservedMinutes,
      remainingMinutes: Math.max(0, roundMinutes(quota - usedMinutes - reservedMinutes)),
      periodStart: start,
      periodEnd: end,
    };
  }

  costSnapshot(userId: string): { period: string; userSpendUsd: number; globalSpendUsd: number } {
    const { period } = monthPeriod();
    const user = this.db
      .prepare("SELECT COALESCE(SUM(cost_usd),0) AS usd FROM usage_ledger WHERE user_id = ? AND period = ?")
      .get(userId, period) as { usd: number };
    const global = this.db
      .prepare("SELECT COALESCE(SUM(cost_usd),0) AS usd FROM usage_ledger WHERE period = ?")
      .get(period) as { usd: number };
    return { period, userSpendUsd: user.usd, globalSpendUsd: global.usd };
  }

  estimateForChapter(chapterId: string, userId: string): {
    document: DocumentRecord;
    chapter: ChapterRecord;
    sentences: Sentence[];
  } {
    const chapter = this.getChapter(chapterId);
    if (!chapter) throw new AppError(404, "NOT_FOUND", "Chapter not found.");
    const document = this.getDocumentForUser(chapter.document_id, userId);
    return { document, chapter, sentences: this.getSentences(chapterId) };
  }

  createJob(input: {
    user: UserRecord;
    document: DocumentRecord;
    chapter: ChapterRecord;
    estimateMinutes: number;
    providerCostUsd: number;
    provider: string;
    voiceId: string;
    lang: Lang;
  }): JobRecord {
    return withTransaction(this.db, () => {
      const snapshot = this.quotaSnapshot(input.user);
      if (input.estimateMinutes > snapshot.remainingMinutes + 1e-9) {
        throw new AppError(403, "QUOTA_EXCEEDED", "Not enough minutes remaining for this chapter.", {
          remainingMinutes: snapshot.remainingMinutes,
          requiredMinutes: input.estimateMinutes,
        });
      }
      const jobId = randomUUID();
      const createdAt = nowIso();
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      this.db
        .prepare(
          `INSERT INTO tts_jobs (id, user_id, document_id, chapter_id, provider, voice_id, lang,
           reserved_minutes, provider_cost_usd, next_attempt_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          jobId,
          input.user.id,
          input.document.id,
          input.chapter.id,
          input.provider,
          input.voiceId,
          input.lang,
          input.estimateMinutes,
          input.providerCostUsd,
          createdAt,
          createdAt,
        );
      this.db
        .prepare(
          "INSERT INTO reservations (id, user_id, job_id, minutes, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(randomUUID(), input.user.id, jobId, input.estimateMinutes, expiresAt, createdAt);
      return this.getJob(jobId) as JobRecord;
    });
  }

  getJob(jobId: string): JobRecord | undefined {
    return this.db.prepare("SELECT * FROM tts_jobs WHERE id = ?").get(jobId) as JobRecord | undefined;
  }

  getJobForUser(jobId: string, userId: string): JobRecord {
    const job = this.getJob(jobId);
    if (!job || job.user_id !== userId) throw new AppError(404, "NOT_FOUND", "Job not found.");
    return job;
  }

  claimNextJob(): JobRecord | undefined {
    return withTransaction(this.db, () => {
      const job = this.db
        .prepare(
          "SELECT * FROM tts_jobs WHERE status = 'queued' AND next_attempt_at <= ? ORDER BY created_at LIMIT 1",
        )
        .get(nowIso()) as JobRecord | undefined;
      if (!job) return undefined;
      this.db
        .prepare("UPDATE tts_jobs SET status = 'running', started_at = ?, attempts = attempts + 1 WHERE id = ?")
        .run(nowIso(), job.id);
      return this.getJob(job.id);
    });
  }

  completeJob(input: {
    job: JobRecord;
    asset: { path: string; mime: string; durationSeconds: number; bytes: number; alignmentJson: string | null };
    providerCostUsd: number;
  }): AudioAssetRecord {
    return withTransaction(this.db, () => {
      const assetId = randomUUID();
      const actualMinutes = Math.max(0.01, roundMinutes(input.asset.durationSeconds / 60));
      const { period } = monthPeriod();
      this.db
        .prepare(
          `INSERT INTO audio_assets (id, user_id, document_id, chapter_id, path, mime, duration_seconds, bytes, alignment_json, provider, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(chapter_id) DO UPDATE SET path = excluded.path, mime = excluded.mime,
             duration_seconds = excluded.duration_seconds, bytes = excluded.bytes,
             alignment_json = excluded.alignment_json, provider = excluded.provider, created_at = excluded.created_at`,
        )
        .run(
          assetId,
          input.job.user_id,
          input.job.document_id,
          input.job.chapter_id,
          input.asset.path,
          input.asset.mime,
          input.asset.durationSeconds,
          input.asset.bytes,
          input.asset.alignmentJson,
          input.job.provider,
          nowIso(),
        );
      this.db
        .prepare("UPDATE tts_jobs SET status = 'done', finished_at = ?, error_code = NULL, error_message = NULL WHERE id = ?")
        .run(nowIso(), input.job.id);
      this.db
        .prepare("UPDATE reservations SET status = 'committed' WHERE job_id = ?")
        .run(input.job.id);
      this.db
        .prepare(
          "INSERT INTO usage_ledger (id, user_id, kind, minutes, cost_usd, job_id, period, created_at) VALUES (?, ?, 'tts', ?, ?, ?, ?, ?)",
        )
        .run(randomUUID(), input.job.user_id, actualMinutes, input.providerCostUsd, input.job.id, period, nowIso());

      return this.db
        .prepare("SELECT * FROM audio_assets WHERE chapter_id = ?")
        .get(input.job.chapter_id) as unknown as AudioAssetRecord;
    });
  }

  failJob(job: JobRecord, code: string, message: string, immediate = false): void {
    const finalAttempt = immediate || job.attempts >= 3;
    withTransaction(this.db, () => {
      if (finalAttempt) {
        this.db
          .prepare("UPDATE tts_jobs SET status = 'failed', finished_at = ?, error_code = ?, error_message = ? WHERE id = ?")
          .run(nowIso(), code, message.slice(0, 500), job.id);
        this.db.prepare("UPDATE reservations SET status = 'released' WHERE job_id = ? AND status = 'reserved'").run(job.id);
      } else {
        const delayMinutes = job.attempts === 1 ? 1 : 5;
        const next = new Date(Date.now() + delayMinutes * 60 * 1000).toISOString();
        this.db
          .prepare(
            "UPDATE tts_jobs SET status = 'queued', next_attempt_at = ?, error_code = ?, error_message = ? WHERE id = ?",
          )
          .run(next, code, message.slice(0, 500), job.id);
      }
    });
  }

  resetRunningJobs(): void {
    this.db.prepare("UPDATE tts_jobs SET status = 'queued' WHERE status = 'running'").run();
  }

  getAssetForChapter(chapterId: string): AudioAssetRecord | undefined {
    return this.db.prepare("SELECT * FROM audio_assets WHERE chapter_id = ?").get(chapterId) as
      | AudioAssetRecord
      | undefined;
  }

  getAssetForUser(assetId: string, userId: string): AudioAssetRecord | undefined {
    return this.db
      .prepare("SELECT * FROM audio_assets WHERE id = ? AND user_id = ?")
      .get(assetId, userId) as unknown as AudioAssetRecord | undefined;
  }

  recordLlmUsage(user: UserRecord, tokens: number, costUsd: number): void {
    const { period } = monthPeriod();
    this.db
      .prepare(
        "INSERT INTO usage_ledger (id, user_id, kind, minutes, cost_usd, period, created_at) VALUES (?, ?, 'llm', 0, ?, ?, ?)",
      )
      .run(randomUUID(), user.id, costUsd, period, nowIso());
    void tokens;
  }

  // ---------- summaries ----------

  createSummary(input: {
    userId: string;
    documentId: string;
    model: string;
    overview: string;
    claimsJson: string;
    coverageJson: string;
  }): SummaryRecord {
    const id = randomUUID();
    this.db
      .prepare(
        "INSERT INTO summaries (id, user_id, document_id, model, overview, claims_json, coverage_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(id, input.userId, input.documentId, input.model, input.overview, input.claimsJson, input.coverageJson, nowIso());
    return this.db.prepare("SELECT * FROM summaries WHERE id = ?").get(id) as unknown as SummaryRecord;
  }

  listSummaries(documentId: string, userId: string): SummaryRecord[] {
    return this.db
      .prepare("SELECT * FROM summaries WHERE document_id = ? AND user_id = ? ORDER BY created_at DESC")
      .all(documentId, userId) as unknown as SummaryRecord[];
  }

  // ---------- audit, export, deletion ----------

  audit(input: {
    userId?: string;
    action: string;
    resourceType?: string;
    resourceId?: string;
    ipHash?: string;
    metadata?: Record<string, unknown>;
  }): void {
    this.db
      .prepare(
        "INSERT INTO audit_log (id, user_id, action, resource_type, resource_id, ip_hash, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        randomUUID(),
        input.userId ?? null,
        input.action,
        input.resourceType ?? null,
        input.resourceId ?? null,
        input.ipHash ?? null,
        input.metadata ? JSON.stringify(input.metadata) : null,
        nowIso(),
      );
  }

  exportUser(userId: string): Record<string, unknown> {
    const user = this.getUserById(userId);
    if (!user) throw new AppError(404, "NOT_FOUND", "User not found.");
    const documents = this.listDocuments(userId).map((document) => this.getDocumentDetail(document.id, userId));
    const summaries = this.db
      .prepare("SELECT * FROM summaries WHERE user_id = ? ORDER BY created_at")
      .all(userId) as unknown as SummaryRecord[];
    const usage = this.db
      .prepare("SELECT * FROM usage_ledger WHERE user_id = ? ORDER BY created_at")
      .all(userId);
    const collections = this.listCollections(userId);
    const consent = this.latestConsent(userId);
    return {
      exportedAt: nowIso(),
      schemaVersion: 1,
      account: { id: user.id, email: user.email, displayName: user.display_name, plan: user.plan, createdAt: user.created_at },
      consent: consent ?? null,
      collections,
      documents,
      summaries: summaries.map((summary) => ({
        ...summary,
        claims: JSON.parse(summary.claims_json),
        coverage: JSON.parse(summary.coverage_json),
      })),
      usage,
    };
  }

  listAudit(userId?: string): Array<Record<string, unknown>> {
    const rows = userId
      ? this.db.prepare("SELECT * FROM audit_log WHERE user_id = ? ORDER BY created_at DESC").all(userId)
      : this.db.prepare("SELECT * FROM audit_log ORDER BY created_at DESC").all();
    return rows as Array<Record<string, unknown>>;
  }

  hashUserForReceipt(userId: string): string {
    return createHash("sha256").update(`deletion:${userId}`).digest("hex");
  }

  createDeletionReceipt(userId: string): void {
    this.db
      .prepare("INSERT INTO deletion_receipts (id, user_hash, created_at) VALUES (?, ?, ?)")
      .run(randomUUID(), this.hashUserForReceipt(userId), nowIso());
  }

  listAudioPaths(userId: string): string[] {
    return (
      this.db.prepare("SELECT path FROM audio_assets WHERE user_id = ?").all(userId) as Array<{ path: string }>
    ).map((row) => row.path);
  }

  countRows(table: "users" | "documents" | "sentences" | "tts_jobs"): number {
    const row = this.db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number };
    return row.count;
  }
}
