import type { CharacterAlignment, TtsProvider, TtsRequest, TtsResult } from "./tts.js";
import { ProviderError } from "./tts.js";

interface ElevenLabsResponse {
  audio_base64?: string;
  alignment?: {
    characters?: string[];
    character_start_times_seconds?: number[];
    character_end_times_seconds?: number[];
  };
}

export class ElevenLabsProvider implements TtsProvider {
  readonly name = "elevenlabs";

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async synthesize(request: TtsRequest): Promise<TtsResult> {
    if (!this.apiKey) throw new ProviderError("CONFIG_REQUIRED", "TTS provider is not configured.", false);
    if (!request.voiceId) throw new ProviderError("CONFIG_REQUIRED", "No voice is configured for this language.", false);

    const response = await this.fetchImpl(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(request.voiceId)}/with-timestamps?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": this.apiKey,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          text: request.text,
          model_id: request.model,
          ...(request.lang === "ar" ? {} : {}),
        }),
        signal: AbortSignal.timeout(120_000),
      },
    );

    if (!response.ok) {
      const retryable = response.status === 429 || response.status >= 500;
      throw new ProviderError(
        response.status === 401 ? "PROVIDER_AUTH" : response.status === 429 ? "PROVIDER_RATE_LIMIT" : "PROVIDER_HTTP",
        `TTS provider returned HTTP ${response.status}.`,
        retryable,
      );
    }

    const data = (await response.json()) as ElevenLabsResponse;
    if (!data.audio_base64) throw new ProviderError("PROVIDER_RESPONSE", "TTS response had no audio.", true);

    const audio = Buffer.from(data.audio_base64, "base64");
    if (audio.length === 0) throw new ProviderError("PROVIDER_RESPONSE", "TTS returned empty audio.", true);

    let alignment: CharacterAlignment | null = null;
    const characters = data.alignment?.characters;
    const starts = data.alignment?.character_start_times_seconds;
    const ends = data.alignment?.character_end_times_seconds;
    if (characters && starts && ends && characters.length === starts.length && starts.length === ends.length) {
      alignment = { characters, starts, ends };
    }

    const lastEnd = alignment?.ends.at(-1);
    const durationSeconds =
      typeof lastEnd === "number" && lastEnd > 0
        ? lastEnd
        : Math.max(1, (request.text.length / 14) * 1.05);

    return { audio, mimeType: "audio/mpeg", durationSeconds, alignment };
  }
}
