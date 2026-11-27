import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Lang, Sentence } from "@gir/core";
import { estimateGeneration, roundUsd } from "@gir/core";
import { assertSpendCapAudited } from "./billing.js";
import type { Config } from "./config.js";
import { CONSENT_VERSION } from "./consent.js";
import { AppError } from "./errors.js";
import type { JobRecord, Store } from "./store.js";
import type { CircuitBreaker } from "./providers/circuit.js";
import { CircuitOpenError } from "./providers/circuit.js";
import type { CharacterAlignment, TtsProvider } from "./providers/tts.js";
import { ProviderError } from "./providers/tts.js";

const MAX_CHUNK_CHARS = 4500;

export interface WordTiming {
  sentenceId: string;
  text: string;
  start: number;
  end: number;
}

export interface SentenceTiming {
  start: number;
  end: number;
}

export interface AudioAlignment {
  version: 1;
  mode: "word" | "sentence";
  sentences: Record<string, SentenceTiming>;
  words: WordTiming[];
}

interface Chunk {
  sentences: Sentence[];
  text: string;
}

export function chunkSentences(sentences: readonly Sentence[], maxChars = MAX_CHUNK_CHARS): Chunk[] {
  const chunks: Chunk[] = [];
  let current: Sentence[] = [];
  let length = 0;

  for (const sentence of sentences) {
    const addition = sentence.text.length + (current.length > 0 ? 1 : 0);
    if (current.length > 0 && length + addition > maxChars) {
      chunks.push({ sentences: current, text: current.map((item) => item.text).join(" ") });
      current = [];
      length = 0;
    }
    current.push(sentence);
    length += addition;
  }
  if (current.length > 0) chunks.push({ sentences: current, text: current.map((item) => item.text).join(" ") });
  return chunks;
}

function alignChunk(
  chunk: Chunk,
  alignment: CharacterAlignment | null,
  durationSeconds: number,
  offsetSeconds: number,
): { sentences: Record<string, SentenceTiming>; words: WordTiming[] } {
  const sentences: Record<string, SentenceTiming> = {};
  const words: WordTiming[] = [];
  if (!alignment) {
    const totalWords = chunk.sentences.reduce((sum, sentence) => sum + Math.max(1, sentence.wordCount), 0);
    let cursor = offsetSeconds;
    for (const sentence of chunk.sentences) {
      const share = Math.max(1, sentence.wordCount) / totalWords;
      const end = cursor + share * durationSeconds;
      sentences[sentence.id] = { start: cursor, end };
      cursor = end;
    }
    return { sentences, words };
  }

  const alignedText = alignment.characters.join("");
  let textCursor = 0;
  for (const sentence of chunk.sentences) {
    let position = alignedText.indexOf(sentence.text, textCursor);
    if (position < 0) position = textCursor;
    const endPosition = Math.min(alignedText.length - 1, position + sentence.text.length - 1);
    const start = (alignment.starts[position] ?? 0) + offsetSeconds;
    const end = (alignment.ends[endPosition] ?? alignment.ends.at(-1) ?? 0) + offsetSeconds;
    sentences[sentence.id] = { start, end };
    textCursor = Math.max(position + 1, endPosition + 1);

    const wordPattern = /[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu;
    for (const match of sentence.text.matchAll(wordPattern)) {
      const wordStart = position + (match.index ?? 0);
      const wordEnd = wordStart + match[0].length - 1;
      words.push({
        sentenceId: sentence.id,
        text: match[0],
        start: (alignment.starts[wordStart] ?? start) + offsetSeconds,
        end: (alignment.ends[wordEnd] ?? end) + offsetSeconds,
      });
      if (words.length > 5000) break;
    }
  }
  return { sentences, words };
}

export class JobRunner {
  private running = false;

  constructor(
    private readonly store: Store,
    private readonly config: Config,
    private readonly tts: TtsProvider | null,
    private readonly breaker: CircuitBreaker,
  ) {}

  async runNext(): Promise<boolean> {
    if (this.running) return false;
    this.running = true;
    try {
      const job = this.store.claimNextJob();
      if (!job) return false;
      await this.process(job);
      return true;
    } finally {
      this.running = false;
    }
  }

  async process(job: JobRecord): Promise<void> {
    try {
      // Consent can be revoked between queueing and worker execution; re-check here.
      if (!this.store.hasActiveConsent(job.user_id, CONSENT_VERSION, ["third_party_tts"])) {
        throw new ProviderError("CONSENT_REQUIRED", "TTS consent was revoked before generation.", false);
      }
      if (!this.tts) throw new ProviderError("CONFIG_REQUIRED", "TTS provider is not configured.", false);
      this.breaker.assertClosed();

      const chapter = this.store.getChapter(job.chapter_id);
      if (!chapter) throw new ProviderError("CHAPTER_MISSING", "Chapter no longer exists.", false);
      const sentences = this.store.getSentences(job.chapter_id);
      if (sentences.length === 0) throw new ProviderError("CHAPTER_EMPTY", "Chapter has no text.", false);
      // Spend can change between queueing and execution; re-check before provider calls.
      const user = this.store.getUserById(job.user_id);
      if (!user) throw new ProviderError("USER_MISSING", "Account no longer exists.", false);
      assertSpendCapAudited(this.store, this.config, user, job.provider_cost_usd, {
        resourceType: "job",
        resourceId: job.id,
        scope: "third_party_tts",
      });

      const chunks = chunkSentences(sentences);
      const audioParts: Buffer[] = [];
      const sentenceTimings: Record<string, SentenceTiming> = {};
      const words: WordTiming[] = [];
      let elapsed = 0;
      let providerCost = 0;

      for (const chunk of chunks) {
        this.breaker.assertClosed();
        let result;
        try {
          result = await this.tts.synthesize({
            text: chunk.text,
            lang: job.lang,
            voiceId: job.voice_id,
            model: this.config.tts.model,
          });
          this.breaker.recordSuccess();
        } catch (error) {
          this.breaker.recordFailure();
          throw error;
        }

        const local = alignChunk(chunk, result.alignment, result.durationSeconds, elapsed);
        Object.assign(sentenceTimings, local.sentences);
        words.push(...local.words);
        audioParts.push(result.audio);
        elapsed += result.durationSeconds;
        providerCost += (chunk.text.length / 1000) * this.config.tts.costPer1kCharsUsd;
      }

      const audio = Buffer.concat(audioParts);
      const directory = join(this.config.dataDir, "audio", job.user_id, job.document_id);
      const path = join(directory, `${job.chapter_id}.mp3`);
      await mkdir(dirname(path), { recursive: true });
      // Use a writer for file output (testable, injectable).
      await writeFile(path, audio);

      const alignment: AudioAlignment = {
        version: 1,
        mode: words.length > 0 ? "word" : "sentence",
        sentences: sentenceTimings,
        words,
      };

      this.store.completeJob({
        job,
        asset: {
          path,
          mime: "audio/mpeg",
          durationSeconds: elapsed,
          bytes: audio.length,
          alignmentJson: JSON.stringify(alignment),
        },
        providerCostUsd: roundUsd(providerCost),
      });
      this.store.audit({
        userId: job.user_id,
        action: "tts.completed",
        resourceType: "chapter",
        resourceId: job.chapter_id,
        metadata: { seconds: Math.round(elapsed), words: words.length, scope: "third_party_tts" },
      });
    } catch (error) {
      const code =
        error instanceof ProviderError
          ? error.code
          : error instanceof CircuitOpenError
            ? error.code
            : error instanceof AppError
              ? error.code
              : "GENERATION_FAILED";
      const message = error instanceof Error ? error.message : "Audio generation failed.";
      const retryable = error instanceof ProviderError ? error.retryable : !(error instanceof AppError);
      this.store.failJob(job, code, message, !retryable);
      this.store.audit({
        userId: job.user_id,
        action: "tts.failed",
        resourceType: "chapter",
        resourceId: job.chapter_id,
        metadata: { code },
      });
    }
  }
}

export function estimateForSentences(sentences: readonly Sentence[], lang: Lang, costPer1kCharsUsd: number) {
  return estimateGeneration({
    text: sentences.map((sentence) => sentence.text).join(" "),
    lang,
    costPer1kCharsUsd,
  });
}
