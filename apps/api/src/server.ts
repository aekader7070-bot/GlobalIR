import "dotenv/config";

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import compression from "compression";
import { gzip, brotliCompress, constants as BrotliConstants } from "node:zlib";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db.js";
import { importArticleFromUrl } from "./import/url.js";
import { JobRunner } from "./jobs.js";
import { CircuitBreaker } from "./providers/circuit.js";
import { ElevenLabsProvider } from "./providers/elevenlabs.js";
import { OpenAICompatibleProvider } from "./providers/openai.js";
import { Store } from "./store.js";
import { SummaryService } from "./summaries.js";
import { SmtpEmailService } from "./providers/email.js";
import { StripePaymentService } from "./services/payment.js";
import { getRedisClient } from "./redis.js";

const config = loadConfig();
mkdirSync(config.dataDir, { recursive: true });

const db = openDatabase(join(config.dataDir, "gir.sqlite"));
const store = new Store(db, config.quotas);
store.resetRunningJobs();

const emailService = new SmtpEmailService(process.env);
const paymentService = new StripePaymentService(config);

const tts = config.tts.provider === "elevenlabs" ? new ElevenLabsProvider(config.tts.apiKey) : null;
const llm =
  config.llm.provider === "openai"
    ? new OpenAICompatibleProvider(
        config.llm.model,
        config.llm.apiKey,
        config.llm.baseUrl,
        config.llm.costPer1kTokensUsd,
      )
    : null;
const ttsBreaker = new CircuitBreaker("elevenlabs");
const llmBreaker = new CircuitBreaker("llm");
const runner = new JobRunner(store, config, tts, ttsBreaker);
const summaryService = new SummaryService(store, llm, llmBreaker, config);

const redis = getRedisClient(config);

const app = createApp({
  config,
  store,
  runner,
  summaryService,
  ttsConfigured: tts !== null,
  llmConfigured: llm !== null,
  redis,
  emailService,
  paymentService,
  fetchArticle: importArticleFromUrl,
  kickWorker: () => {
    void runner.runNext().catch((error) => console.error("[worker] failed", error));
  },
});

const workerTimer = setInterval(() => {
  void runner.runNext().catch((error) => console.error("[worker] failed", error));
}, 1500);
workerTimer.unref();

const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
  console.log(`[api] listening on http://${config.host}:${info.port} (${config.env})`);
  console.log(`[api] providers: tts=${tts ? "configured" : "disabled"} llm=${llm ? "configured" : "disabled"}`);
});

const shutdown = (signal: string): void => {
  console.log(`[api] ${signal} received, shutting down`);
  clearInterval(workerTimer);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
