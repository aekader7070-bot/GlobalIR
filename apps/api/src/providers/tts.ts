import type { Lang } from "@gir/core";

export interface CharacterAlignment {
  characters: string[];
  starts: number[];
  ends: number[];
}

export interface TtsResult {
  audio: Buffer;
  mimeType: string;
  durationSeconds: number;
  alignment: CharacterAlignment | null;
}

export interface TtsRequest {
  text: string;
  lang: Lang;
  voiceId: string;
  model: string;
}

export interface TtsProvider {
  readonly name: string;
  synthesize(request: TtsRequest): Promise<TtsResult>;
}

export class ProviderError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  constructor(code: string, message: string, retryable: boolean) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    this.retryable = retryable;
  }
}
