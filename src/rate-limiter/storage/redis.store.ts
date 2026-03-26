import { Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { RATE_LIMIT_KEY_PREFIX } from '../constants';
import { RateLimitStore } from '../interfaces/rate-limit-store.interface';

interface RedisConsumeResult {
  allowed: boolean;
  oldestRequestTimestamp: number | null;
}

@Injectable()
export class RedisStore implements RateLimitStore {
  constructor(private readonly redisClient: Redis) {}

  async addRequest(key: string, timestamp: number): Promise<void> {
    const member = `${timestamp}:${Math.random().toString(36).slice(2)}`;
    await this.redisClient.zadd(key, timestamp.toString(), member);
  }

  async getRequestCount(key: string, window: number): Promise<number> {
    const now = Date.now();
    const minScore = (now - window).toString();
    return this.redisClient.zcount(key, minScore, '+inf');
  }

  async removeOldRequests(key: string, window: number): Promise<void> {
    const now = Date.now();
    const maxScore = (now - window).toString();
    await this.redisClient.zremrangebyscore(key, '-inf', maxScore);
  }

  async getOldestRequest(key: string): Promise<number | null> {
    const result = await this.redisClient.zrange(key, 0, 0, 'WITHSCORES');
    const score = result[1];
    if (!score) {
      return null;
    }
    return Number(score);
  }

  async consume(key: string, timestamp: number, window: number, limit: number): Promise<RedisConsumeResult> {
    const member = `${timestamp}:${Math.random().toString(36).slice(2)}`;

    const script = `
      local key = KEYS[1]
      local now = tonumber(ARGV[1])
      local window = tonumber(ARGV[2])
      local limit = tonumber(ARGV[3])
      local member = ARGV[4]

      redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
      local count = redis.call('ZCARD', key)

      if count >= limit then
        local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
        local oldestScore = -1
        if oldest[2] then
          oldestScore = tonumber(oldest[2])
        end

        redis.call('PEXPIRE', key, window)
        return {0, oldestScore}
      end

      redis.call('ZADD', key, now, member)
      redis.call('PEXPIRE', key, window)
      local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
      local oldestScore = -1
      if oldest[2] then
        oldestScore = tonumber(oldest[2])
      end

      return {1, oldestScore}
    `;

    const result = (await this.redisClient.eval(script, 1, key, timestamp, window, limit, member)) as [number, number];

    const oldestRaw = result[1];
    return {
      allowed: result[0] === 1,
      oldestRequestTimestamp: oldestRaw >= 0 ? oldestRaw : null,
    };
  }

  async getPerTenantCounts(windowMs: number): Promise<Record<string, number>> {
    const now = Date.now();
    const minScore = (now - windowMs).toString();
    const counts: Record<string, number> = {};
    let cursor = '0';

    do {
      const [nextCursor, keys] = await this.redisClient.scan(cursor, 'MATCH', `${RATE_LIMIT_KEY_PREFIX}:*`, 'COUNT', '100');
      cursor = nextCursor;

      if (keys.length === 0) {
        continue;
      }

      const pipeline = this.redisClient.pipeline();
      for (const key of keys) {
        pipeline.zcount(key, minScore, '+inf');
      }
      const results = await pipeline.exec();

      keys.forEach((key, index) => {
        const [, countValue] = results?.[index] ?? [];
        const count = typeof countValue === 'number' ? countValue : Number(countValue ?? 0);

        const tenantAndPath = key.slice(`${RATE_LIMIT_KEY_PREFIX}:`.length);
        const firstSeparator = tenantAndPath.indexOf(':');
        const tenantId = firstSeparator >= 0 ? tenantAndPath.slice(0, firstSeparator) : tenantAndPath;

        counts[tenantId] = (counts[tenantId] ?? 0) + count;
      });
    } while (cursor !== '0');

    return counts;
  }
}
