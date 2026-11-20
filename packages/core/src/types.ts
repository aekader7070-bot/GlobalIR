export type Lang = "ar" | "fr" | "en";

export const LANGS: readonly Lang[] = ["ar", "fr", "en"] as const;

export function isLang(value: unknown): value is Lang {
  return value === "ar" || value === "fr" || value === "en";
}

export interface Sentence {
  id: string;
  index: number;
  text: string;
  lang: Lang;
  /** UTF-16 offset in the cleaned chapter text. */
  charStart: number;
  /** UTF-16 offset (exclusive) in the cleaned chapter text. */
  charEnd: number;
  wordCount: number;
  /** True when a human changed the detected language. */
  langOverride?: boolean;
}

export interface Chapter {
  id: string;
  index: number;
  title: string;
  text: string;
  sentences: Sentence[];
  charCount: number;
  wordCount: number;
}

export interface ParsedChapter {
  title: string;
  text: string;
}

export interface ParsedDocument {
  title: string;
  author?: string;
  language: Lang;
  chapters: ParsedChapter[];
  sourceKind: SourceKind;
  sourceUrl?: string;
}

export type SourceKind = "pdf" | "epub" | "txt" | "paste" | "url";

export interface DocumentSummary {
  id: string;
  documentId: string;
  createdAt: string;
  model: string;
  overview: string;
  claims: SummaryClaim[];
  /** Sentences the summary is allowed to cite, in document order. */
  passages: Passage[];
}

export interface Passage {
  id: string;
  sentenceIds: string[];
  text: string;
}

export interface SummaryClaim {
  text: string;
  kind: "fact" | "interpretation";
  citationIds: string[];
}

export interface UsageSnapshot {
  plan: "free" | "pro";
  monthlyQuotaMinutes: number;
  usedMinutes: number;
  reservedMinutes: number;
  remainingMinutes: number;
  periodStart: string;
  periodEnd: string;
}

export interface GenerationEstimate {
  charCount: number;
  wordCount: number;
  seconds: number;
  /** Billed minutes, rounded up to 0.1 minute. */
  minutes: number;
  providerCostUsd: number;
  /** Playback speed never changes these numbers. */
  speedIndependent: true;
}
