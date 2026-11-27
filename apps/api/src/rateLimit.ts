import { tooMany } from "./errors.js";

interface Bucket {
  timestamps: number[];
}

/**
 * In-memory sliding window limiter for a single API instance. Postgres/Redis is
 * required before horizontal scaling; this is documented in docs/ARCHITECTURE.md.
 */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  consume(key: string, limit: number, windowMs: number, now = Date.now()): void {
    if (process.env.NODE_ENV === "development") return;

    const bucket = this.buckets.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((time) => now - time < windowMs);
    if (bucket.timestamps.length >= limit) {
      throw tooMany("Too many requests. Try again shortly.");
    }
    bucket.timestamps.push(now);
    this.buckets.set(key, bucket);

    if (this.buckets.size > 20_000) {
      for (const [bucketKey, value] of this.buckets) {
        if (value.timestamps.every((time) => now - time >= windowMs)) this.buckets.delete(bucketKey);
      }
    }
  }
}
