import type { GenerationEstimate, Lang } from "./types.js";
import { countWords } from "./text/segment.js";

/**
 * Speaking rates used for pre-generation estimates. These are product assumptions,
 * not provider claims; they are configuration and are re-measured against real audio
 * in the TTS spike.
 */
export const DEFAULT_WORDS_PER_MINUTE: Record<Lang, number> = {
  ar: 135,
  fr: 155,
  en: 160,
};

export interface EstimateInput {
  text: string;
  lang: Lang;
  wordsPerMinute?: Partial<Record<Lang, number>>;
  costPer1kCharsUsd: number;
}

export function estimateGeneration(input: EstimateInput): GenerationEstimate {
  const charCount = [...input.text].length;
  const wordCount = countWords(input.text);
  const wpm = input.wordsPerMinute?.[input.lang] ?? DEFAULT_WORDS_PER_MINUTE[input.lang];
  const rawSeconds = wpm > 0 ? (wordCount / wpm) * 60 : 0;
  const seconds = Math.max(1, Math.ceil(rawSeconds));
  const minutes = Math.ceil(seconds / 6) / 10;
  const providerCostUsd = roundUsd((charCount / 1000) * input.costPer1kCharsUsd);

  return {
    charCount,
    wordCount,
    seconds,
    minutes,
    providerCostUsd,
    speedIndependent: true,
  };
}

export interface QuotaState {
  quotaMinutes: number;
  usedMinutes: number;
  reservedMinutes: number;
}

export interface QuotaDecision {
  allowed: boolean;
  remainingMinutes: number;
  shortfallMinutes: number;
}

export function remainingMinutes(state: QuotaState): number {
  return Math.max(0, roundMinutes(state.quotaMinutes - state.usedMinutes - state.reservedMinutes));
}

/**
 * A generation may start only if the full estimate is covered by remaining quota.
 * Playback speed is intentionally absent from this calculation.
 */
export function checkQuota(state: QuotaState, estimateMinutes: number): QuotaDecision {
  const remaining = remainingMinutes(state);
  const needed = roundMinutes(estimateMinutes);
  return {
    allowed: needed <= remaining + 1e-9,
    remainingMinutes: remaining,
    shortfallMinutes: needed > remaining ? roundMinutes(needed - remaining) : 0,
  };
}

export function roundMinutes(value: number): number {
  return Math.round(value * 100) / 100;
}

export function roundUsd(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export interface CostModel {
  ttsCostPer1kCharsUsd: number;
  llmCostPer1kTokensUsd: number;
  audioHourStorageUsd: number;
  freeUserMonthlyCogsCapUsd: number;
}

/** Conservative per-audio-hour cost, excluding storage egress (unknown until hosting). */
export function costPerAudioHour(charCount: number, minutes: number, model: CostModel): number {
  if (minutes <= 0) return 0;
  return roundUsd((charCount / 1000) * model.ttsCostPer1kCharsUsd / (minutes / 60));
}
