import { Redis, type RedisOptions } from "ioredis";
import type { Config } from "./config.js";

let redisClient: Redis | null = null;

export function getRedisClient(config: Config): Redis {
  if (redisClient) {
    return redisClient;
  }
  if (!config.redis.enabled || !config.redis.url) {
    const noop = {
      get: async () => null,
      set: async () => "OK",
      setex: async () => "OK",
      del: async () => 0,
      exists: async () => 0,
      expire: async () => 1,
      incr: async () => 1,
      ttl: async () => -2,
    } as unknown as Redis;
    redisClient = noop;
    return noop;
  }
  redisClient = new Redis(config.redis.url, redisOptions(config));
  redisClient.on("error", (error: unknown) => {
    console.warn("[redis] client error:", error);
  });
  return redisClient;
}

function redisOptions(config: Config): RedisOptions {
  const options: RedisOptions = {};
  if (config.redis.password) {
    options.password = config.redis.password;
  }
  options.maxRetriesPerRequest = 3;
  options.reconnectOnError = (error: unknown) => {
    const targetErrors = ["READ_ONLY_MODE", "CROSSSLOT", "NOAUTH"];
    return (error as { message?: string })?.message ? targetErrors.includes((error as { message: string }).message) : false;
  };
  return options;
}

export function redisKey(config: Config, key: string): string {
  return `${config.redis.prefix}${key}`;
}

export function redisGet(config: Config, key: string): Promise<string | null> {
  const client = getRedisClient(config);
  return client.get(redisKey(config, key));
}

export async function redisGetJSON<T>(config: Config, key: string): Promise<T | null> {
  const raw = await redisGet(config, key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function redisSet(config: Config, key: string, value: string, ttlSeconds: number): Promise<void> {
  const client = getRedisClient(config);
  await client.set(redisKey(config, key), value, "EX", ttlSeconds);
}
