import { describe, expect, it } from "vitest";
import { checkQuota, costPerAudioHour, estimateGeneration, remainingMinutes } from "./quota.js";

describe("estimateGeneration", () => {
  it("estimates minutes from words and never from playback speed", () => {
    const text = Array.from({ length: 160 }, () => "word").join(" ");
    const estimate = estimateGeneration({ text, lang: "en", costPer1kCharsUsd: 0.2 });
    expect(estimate.wordCount).toBe(160);
    expect(estimate.minutes).toBe(1);
    expect(estimate.speedIndependent).toBe(true);
    expect(estimate.providerCostUsd).toBeGreaterThan(0.1);
  });

  it("rounds the user-visible minutes up to 0.1", () => {
    const estimate = estimateGeneration({ text: "كلمة ".repeat(20), lang: "ar", costPer1kCharsUsd: 0.2 });
    expect(estimate.minutes).toBe(0.2);
  });
});

describe("quota", () => {
  it("reserves nothing and reports remaining", () => {
    expect(remainingMinutes({ quotaMinutes: 60, usedMinutes: 12.5, reservedMinutes: 2.5 })).toBe(45);
  });
  it("rejects an estimate above the remaining quota", () => {
    const decision = checkQuota({ quotaMinutes: 60, usedMinutes: 59, reservedMinutes: 0 }, 2);
    expect(decision.allowed).toBe(false);
    expect(decision.shortfallMinutes).toBe(1);
  });
  it("allows an exact fit", () => {
    expect(checkQuota({ quotaMinutes: 60, usedMinutes: 58, reservedMinutes: 0 }, 2).allowed).toBe(true);
  });
});

describe("costPerAudioHour", () => {
  it("normalizes provider cost to an audio hour", () => {
    // 100k chars, 60 minutes, $0.20/1k chars => $20 per audio hour.
    expect(
      costPerAudioHour(100_000, 60, {
        ttsCostPer1kCharsUsd: 0.2,
        llmCostPer1kTokensUsd: 0.002,
        audioHourStorageUsd: 0,
        freeUserMonthlyCogsCapUsd: 0.3,
      }),
    ).toBe(20);
  });
});
