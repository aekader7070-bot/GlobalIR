import { randomBytes } from "node:crypto";
import { resolve } from "node:path";

export interface Config {
  env: "development" | "test" | "production";
  port: number;
  host: string;
  dataDir: string;
  jwtSecret: string;
  publicBaseUrl: string;
  corsOrigins: string[];
  tts: {
    provider: "elevenlabs" | "disabled";
    apiKey: string;
    model: string;
    voiceIds: { ar: string; fr: string; en: string };
    defaultVoiceId: string;
    costPer1kCharsUsd: number;
  };
  llm: {
    provider: "openai" | "disabled";
    baseUrl: string;
    apiKey: string;
    model: string;
    costPer1kTokensUsd: number;
  };
  quotas: {
    freeMonthlyMinutes: number;
    proMonthlyMinutes: number;
    maxTtsMinutesPerJob: number;
  };
  budgets: {
    monthlySpendCapUsd: number;
    freeUserSpendCapUsd: number;
    proUserSpendCapUsd: number;
  };
  trustedProxies: string[];
  email: {
    host: string;
    port: number;
    user: string;
    password: string;
    from: string;
  };
  payment: {
    provider: "stripe" | "disabled";
    apiKey: string;
    webhookSecret: string;
    priceIds: { free: string; pro: string };
  };
  redis: {
    enabled: boolean;
    url: string;
    password: string;
    prefix: string;
  };
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const mode = env.NODE_ENV === "production" ? "production" : env.NODE_ENV === "test" ? "test" : "development";
  let jwtSecret = env.JWT_SECRET?.trim() ?? "";

  if (jwtSecret.length < 32) {
    if (mode === "production") {
      throw new Error("JWT_SECRET must be set to at least 32 characters in production.");
    }
    if (mode === "test") {
      jwtSecret = "test-secret-that-is-long-enough-for-hs256-0001";
    } else {
      jwtSecret = randomBytes(48).toString("base64url");
      // Never log the value.
      console.warn("[config] JWT_SECRET not set; using an ephemeral development secret.");
    }
  }

  const ttsKey = env.ELEVENLABS_API_KEY?.trim() ?? "";
  const llmKey = env.LLM_API_KEY?.trim() ?? "";

  const emailHost = env.SMTP_HOST?.trim() ?? "";
  const emailPort = Number(env.SMTP_PORT ?? "587");
  const emailUser = env.SMTP_USER?.trim() ?? "";
  const emailPass = env.SMTP_PASSWORD?.trim() ?? "";
  const emailFrom = env.SMTP_FROM?.trim() ?? "GIR <noreply@gir.local>";

  const stripeKey = env.STRIPE_API_KEY?.trim() ?? "";
  const stripeWebhook = env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  const stripePriceFree = env.STRIPE_PRICE_FREE?.trim() ?? "";
  const stripePricePro = env.STRIPE_PRICE_PRO?.trim() ?? "";

  return {
    env: mode,
    port: numberFromEnv(env.PORT, 8787),
    host: env.HOST?.trim() || (mode === "production" ? "0.0.0.0" : "127.0.0.1"),
    dataDir: resolve(env.DATA_DIR?.trim() || "./data"),
    jwtSecret,
    publicBaseUrl: (env.PUBLIC_BASE_URL?.trim() || "http://localhost:8787").replace(/\/$/, ""),
    corsOrigins: (env.CORS_ORIGINS ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    tts: {
      provider: ttsKey && (env.TTS_PROVIDER ?? "elevenlabs") !== "disabled" ? "elevenlabs" : "disabled",
      apiKey: ttsKey,
      model: env.ELEVENLABS_MODEL?.trim() || "eleven_multilingual_v2",
      voiceIds: {
        ar: env.ELEVENLABS_VOICE_AR?.trim() ?? "",
        fr: env.ELEVENLABS_VOICE_FR?.trim() ?? "",
        en: env.ELEVENLABS_VOICE_EN?.trim() ?? "",
      },
      defaultVoiceId: env.ELEVENLABS_VOICE_ID?.trim() ?? "",
      costPer1kCharsUsd: numberFromEnv(env.TTS_COST_PER_1K_CHARS_USD, 0.2),
    },
    llm: {
      provider: llmKey && (env.LLM_PROVIDER ?? "openai") !== "disabled" ? "openai" : "disabled",
      baseUrl: (env.LLM_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/$/, ""),
      apiKey: llmKey,
      model: env.LLM_MODEL?.trim() || "gpt-4.1-mini",
      costPer1kTokensUsd: numberFromEnv(env.LLM_COST_PER_1K_TOKENS_USD, 0.002),
    },
    quotas: {
      freeMonthlyMinutes: numberFromEnv(env.FREE_MONTHLY_MINUTES, 60),
      proMonthlyMinutes: numberFromEnv(env.PRO_MONTHLY_MINUTES, 1200),
      maxTtsMinutesPerJob: numberFromEnv(env.MAX_TTS_MINUTES_PER_JOB, 45),
    },
    budgets: {
      monthlySpendCapUsd: numberFromEnv(env.MONTHLY_SPEND_CAP_USD, 100),
      freeUserSpendCapUsd: numberFromEnv(env.FREE_USER_SPEND_CAP_USD, 0.3),
      proUserSpendCapUsd: numberFromEnv(env.PRO_USER_SPEND_CAP_USD, 30),
    },
    trustedProxies: (env.TRUSTED_PROXIES ?? "")
      .split(",")
      .map((value) => value.trim().replace(/^::ffff:/i, ""))
      .filter(Boolean),
    email: {
      host: emailHost,
      port: emailPort,
      user: emailUser,
      password: emailPass,
      from: emailFrom,
    },
    payment: {
      provider: stripeKey ? "stripe" : "disabled",
      apiKey: "",
      webhookSecret: stripeWebhook,
      priceIds: { free: stripePriceFree, pro: stripePricePro },
    },
    redis: {
      enabled: env.REDIS_URL !== undefined,
      url: env.REDIS_URL ?? "",
      password: env.REDIS_PASSWORD ?? "",
      prefix: env.REDIS_PREFIX ?? "gir:",
    },
  };
}
