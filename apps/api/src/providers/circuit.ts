export class CircuitOpenError extends Error {
  readonly code = "PROVIDER_CIRCUIT_OPEN";
  constructor(provider: string) {
    super(`${provider} is temporarily unavailable after repeated failures.`);
    this.name = "CircuitOpenError";
  }
}

/**
 * Per-process circuit breaker. One instance per provider, shared by all jobs.
 * Opens after 5 failures in 60s; allows a single probe after 30s.
 */
export class CircuitBreaker {
  private failures: number[] = [];
  private openedAt: number | null = null;

  constructor(
    private readonly name: string,
    private readonly threshold = 5,
    private readonly windowMs = 60_000,
    private readonly cooldownMs = 30_000,
  ) {}

  canRequest(now = Date.now()): boolean {
    if (this.openedAt === null) return true;
    return now - this.openedAt >= this.cooldownMs;
  }

  recordSuccess(): void {
    this.failures = [];
    this.openedAt = null;
  }

  recordFailure(now = Date.now()): void {
    this.failures = this.failures.filter((time) => now - time < this.windowMs);
    this.failures.push(now);
    if (this.failures.length >= this.threshold) {
      this.openedAt = now;
      this.failures = [];
    }
  }

  assertClosed(now = Date.now()): void {
    if (!this.canRequest(now)) throw new CircuitOpenError(this.name);
  }

  get state(): "closed" | "open" {
    return this.openedAt === null ? "closed" : "open";
  }
}
