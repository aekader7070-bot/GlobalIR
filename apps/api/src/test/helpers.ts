import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CharacterAlignment, TtsProvider, TtsRequest, TtsResult } from "../providers/tts.js";
import type { LlmProvider, LlmRequest, LlmResult } from "../providers/llm.js";
import type { Config } from "../config.js";
import { loadConfig } from "../config.js";
import { openDatabase } from "../db.js";
import { Store } from "../store.js";
import { CircuitBreaker } from "../providers/circuit.js";
import { JobRunner } from "../jobs.js";
import { SummaryService } from "../summaries.js";
import { createApp, type AppDeps } from "../app.js";
import { getRedisClient } from "../redis.js";

export function fakeAlignment(text: string): CharacterAlignment {
  const characters = [...text];
  return {
    characters,
    starts: characters.map((_, index) => index * 0.01),
    ends: characters.map((_, index) => (index + 1) * 0.01),
  };
}

export class FakeTts implements TtsProvider {
  readonly name = "fake";
  calls: TtsRequest[] = [];

  async synthesize(request: TtsRequest): Promise<TtsResult> {
    this.calls.push(request);
    return {
      audio: Buffer.from(`ID3-fake-audio:${request.text.length}`, "utf8"),
      mimeType: "audio/mpeg",
      durationSeconds: request.text.length * 0.01,
      alignment: fakeAlignment(request.text),
    };
  }
}

export class FailingTts implements TtsProvider {
  readonly name = "fake-failing";
  async synthesize(): Promise<TtsResult> {
    throw new Error("provider down");
  }
}

export class FakeLlm implements LlmProvider {
  readonly name = "fake";
  readonly model = "fake-model";
  calls: LlmRequest[] = [];

  async completeJson(request: LlmRequest): Promise<LlmResult> {
    this.calls.push(request);
    const ids = [...request.user.matchAll(/\[([^\]]+)\]/g)]
      .map((match) => match[1])
      .filter((id): id is string => typeof id === "string");
    const first = ids[0] ?? "missing";
    return {
      text: JSON.stringify({
        overview: "موجز تجريبي / Test overview",
        claims: [
          { text: "Fact from the document.", kind: "fact", citationIds: [first] },
          { text: "Interpretation by the model.", kind: "interpretation", citationIds: [] },
        ],
      }),
      inputTokens: 120,
      outputTokens: 40,
      costUsd: 0.0004,
    };
  }
}

export interface TestContext {
  config: Config;
  store: Store;
  app: ReturnType<typeof createApp>;
  runner: JobRunner;
  tts: FakeTts;
  llm: FakeLlm;
  dataDir: string;
  close: () => void;
}

export function createTestContext(overrides: Partial<Config> = {}): TestContext {
  const dataDir = mkdtempSync(join(tmpdir(), "gir-test-"));
  const base = loadConfig({ NODE_ENV: "test", DATA_DIR: dataDir });
  const config: Config = {
    ...base,
    ...overrides,
    dataDir,
    tts: { ...base.tts, provider: "elevenlabs", apiKey: "test-key", defaultVoiceId: "test-voice", ...(overrides.tts ?? {}) },
    llm: { ...base.llm, provider: "openai", apiKey: "test-key", ...(overrides.llm ?? {}) },
    quotas: { ...base.quotas, ...(overrides.quotas ?? {}) },
    budgets: {
      monthlySpendCapUsd: 1000,
      freeUserSpendCapUsd: 100,
      proUserSpendCapUsd: 1000,
      ...(overrides.budgets ?? {}),
    },
  };
  const db = openDatabase(":memory:");
  const store = new Store(db, config.quotas);
  const tts = new FakeTts();
  const llm = new FakeLlm();
  const runner = new JobRunner(store, config, tts, new CircuitBreaker("fake"));
  const summaryService = new SummaryService(store, llm, new CircuitBreaker("llm-fake"), config);

  const deps: AppDeps = {
    config,
    store,
    runner,
    summaryService,
    ttsConfigured: true,
    llmConfigured: true,
    redis: getRedisClient(config),
    fetchArticle: async (url) => {
      if (!/^https?:\/\//i.test(url)) {
        const { AppError } = await import("../errors.js");
        throw new AppError(400, "URL_INVALID", "URL is not valid.");
      }
      return {
        title: "Fetched article",
        language: "en",
        sourceKind: "url",
        sourceUrl: url,
        chapters: [{ title: "Fetched article", text: "Fetched body text. ".repeat(20) }],
      };
    },
  };
  const app = createApp(deps);
  return {
    config,
    store,
    app,
    runner,
    tts,
    llm,
    dataDir,
    close: () => {
      db.close();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

export const sampleText = [
  "# الفصل الأول",
  "هذا نص عربي للاختبار. الجملة الثانية تحتوي على أرقام 123.",
  "",
  "This is an English sentence. It has a second sentence.",
  "",
  "Ceci est une phrase française. Elle contient deux phrases.",
].join("\n");

export interface Session {
  accessToken: string;
  refreshToken: string;
  userId: string;
}

export async function register(
  app: ReturnType<typeof createApp>,
  email = `user-${randomUUID()}@example.com`,
): Promise<Session> {
  const response = await app.request("/v1/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "correct-horse-battery", displayName: "Test" }),
  });
  if (response.status !== 201) throw new Error(`register failed: ${response.status} ${await response.text()}`);
  const data = (await response.json()) as { accessToken: string; refreshToken: string; user: { id: string } };
  return { accessToken: data.accessToken, refreshToken: data.refreshToken, userId: data.user.id };
}

export function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}`, "content-type": "application/json" };
}

export async function importText(
  app: ReturnType<typeof createApp>,
  session: Session,
  text = sampleText,
): Promise<{ id: string; chapters: number; sentences: number }> {
  const response = await app.request("/v1/import/text", {
    method: "POST",
    headers: auth(session.accessToken),
    body: JSON.stringify({ text, title: "Test document" }),
  });
  if (response.status !== 201) throw new Error(`import failed: ${response.status} ${await response.text()}`);
  return (await response.json()) as { id: string; chapters: number; sentences: number };
}

export async function grantConsent(
  app: ReturnType<typeof createApp>,
  session: Session,
  scopes: string[] = [],
): Promise<void> {
  const response = await app.request("/v1/consent", {
    method: "POST",
    headers: auth(session.accessToken),
    body: JSON.stringify({ version: "2026-11-01", scopes }),
  });
  if (response.status !== 200) throw new Error(`consent failed: ${response.status} ${await response.text()}`);
}
