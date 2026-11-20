import { LlmError } from "./llm.js";
import type { LlmProvider, LlmRequest, LlmResult } from "./llm.js";

interface ChatResponse {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export class OpenAICompatibleProvider implements LlmProvider {
  readonly name = "openai";

  constructor(
    readonly model: string,
    private readonly apiKey: string,
    private readonly baseUrl: string,
    private readonly costPer1kTokensUsd: number,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async completeJson(request: LlmRequest): Promise<LlmResult> {
    if (!this.apiKey) throw new LlmError("CONFIG_REQUIRED", "AI provider is not configured.", false);

    const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        max_tokens: request.maxOutputTokens ?? 1500,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.user },
        ],
      }),
      signal: AbortSignal.timeout(90_000),
    });

    if (!response.ok) {
      throw new LlmError(
        "LLM_HTTP",
        `AI provider returned HTTP ${response.status}.`,
        response.status === 429 || response.status >= 500,
      );
    }

    const data = (await response.json()) as ChatResponse;
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new LlmError("LLM_RESPONSE", "AI response had no content.", true);

    const inputTokens = data.usage?.prompt_tokens ?? 0;
    const outputTokens = data.usage?.completion_tokens ?? 0;
    const costUsd = ((inputTokens + outputTokens) / 1000) * this.costPer1kTokensUsd;
    return { text, inputTokens, outputTokens, costUsd };
  }
}
