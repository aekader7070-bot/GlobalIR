export interface LlmResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface LlmRequest {
  system: string;
  user: string;
  maxOutputTokens?: number;
}

export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  completeJson(request: LlmRequest): Promise<LlmResult>;
}

export class LlmError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  constructor(code: string, message: string, retryable: boolean) {
    super(message);
    this.name = "LlmError";
    this.code = code;
    this.retryable = retryable;
  }
}
