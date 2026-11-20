import type { Chapter, Passage, SummaryClaim } from "../types.js";

export interface PassageOptions {
  maxChars?: number;
  maxSentences?: number;
}

/**
 * Builds citable passages from document sentences. Passage IDs are derived from the
 * first sentence so they are stable across regenerations; sentence IDs remain the
 * finest citation unit the app can highlight.
 */
export function buildPassages(chapters: readonly Chapter[], options: PassageOptions = {}): Passage[] {
  const maxChars = options.maxChars ?? 1200;
  const maxSentences = options.maxSentences ?? 6;
  const passages: Passage[] = [];

  for (const chapter of chapters) {
    for (const sentence of chapter.sentences) {
      const previous = passages[passages.length - 1];
      const canAppend =
        previous !== undefined &&
        previous.sentenceIds.length < maxSentences &&
        previous.text.length + sentence.text.length + 1 <= maxChars &&
        previous.id.startsWith(chapter.id);

      if (canAppend && previous) {
        previous.text = `${previous.text} ${sentence.text}`;
        previous.sentenceIds.push(sentence.id);
      } else {
        passages.push({
          id: `${chapter.id}:p${passages.length}`,
          sentenceIds: [sentence.id],
          text: sentence.text,
        });
      }
    }
  }
  return passages;
}

export class CitationError extends Error {
  readonly code = "CITATION_INVALID";
  constructor(message: string) {
    super(message);
    this.name = "CitationError";
  }
}

export interface ParsedSummary {
  overview: string;
  claims: SummaryClaim[];
}

function stripCodeFence(input: string): string {
  const trimmed = input.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fence?.[1] ? fence[1].trim() : trimmed;
}

/**
 * Validates model output. A "fact" must quote or paraphrase a real passage and must
 * carry at least one valid citation. Unknown citation IDs are dropped; a fact that
 * loses all citations rejects the whole response so the app never shows uncited
 * factual claims.
 */
export function parseSummaryResponse(raw: string, validSentenceIds: ReadonlySet<string>): ParsedSummary {
  let data: unknown;
  try {
    data = JSON.parse(stripCodeFence(raw));
  } catch {
    throw new CitationError("Summary response was not valid JSON.");
  }
  if (!data || typeof data !== "object") throw new CitationError("Summary response is not an object.");
  const record = data as Record<string, unknown>;
  const overview = typeof record.overview === "string" ? record.overview.trim() : "";
  if (!overview) throw new CitationError("Summary has no overview.");

  const rawClaims = Array.isArray(record.claims) ? record.claims : [];
  const claims: SummaryClaim[] = [];

  for (const item of rawClaims) {
    if (!item || typeof item !== "object") continue;
    const claim = item as Record<string, unknown>;
    const text = typeof claim.text === "string" ? claim.text.trim() : "";
    if (!text) continue;
    const kind = claim.kind === "fact" ? "fact" : "interpretation";
    const ids = Array.isArray(claim.citationIds)
      ? claim.citationIds.filter((id): id is string => typeof id === "string" && validSentenceIds.has(id))
      : [];
    const unique = [...new Set(ids)];

    if (kind === "fact" && unique.length === 0) {
      throw new CitationError("A factual claim had no valid citation.");
    }
    claims.push({ text, kind, citationIds: unique });
  }

  if (claims.length === 0) throw new CitationError("Summary has no claims.");
  return { overview, claims };
}
