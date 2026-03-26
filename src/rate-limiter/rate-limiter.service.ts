import { Inject, Injectable } from '@nestjs/common';
import { RATE_LIMIT_CONFIG_TOKEN, RATE_LIMIT_KEY_PREFIX, RATE_LIMIT_STORE_TOKEN } from './constants';
import { RateLimitConfig, RateLimitDecision } from './interfaces/rate-limit.types';
import { RateLimitStore } from './interfaces/rate-limit-store.interface';
import { RedisStore } from './storage/redis.store';

@Injectable()
export class RateLimiterService {
  constructor(
    @Inject(RATE_LIMIT_STORE_TOKEN) private readonly store: RateLimitStore,
    @Inject(RATE_LIMIT_CONFIG_TOKEN) private readonly config: RateLimitConfig,
  ) {}

  async checkLimit(tenantId: string, endpoint: string): Promise<RateLimitDecision> {
    const now = Date.now();
    const limitConfig = this.config.endpoints[endpoint] ?? this.config.default;
    const key = this.getRateLimitKey(tenantId, endpoint);

    if (this.store instanceof RedisStore) {
      const redisResult = await this.store.consume(key, now, limitConfig.windowMs, limitConfig.limit);
      if (!redisResult.allowed) {
        const retryAfter = this.calculateRetryAfter(redisResult.oldestRequestTimestamp, limitConfig.windowMs, now);
        return { allowed: false, retryAfter };
      }
      return { allowed: true };
    }

    await this.store.removeOldRequests(key, limitConfig.windowMs);
    const requestCount = await this.store.getRequestCount(key, limitConfig.windowMs);

    if (requestCount >= limitConfig.limit) {
      const oldestRequest = await this.store.getOldestRequest(key);
      const retryAfter = this.calculateRetryAfter(oldestRequest, limitConfig.windowMs, now);
      return {
        allowed: false,
        retryAfter,
      };
    }

    await this.store.addRequest(key, now);
    return { allowed: true };
  }

  async getMetrics(): Promise<Record<string, number>> {
    if (this.store instanceof RedisStore) {
      return this.store.getPerTenantCounts(60_000);
    }

    return {};
  }

  private getRateLimitKey(tenantId: string, endpoint: string): string {
    return `${RATE_LIMIT_KEY_PREFIX}:${tenantId}:${endpoint}`;
  }

  private calculateRetryAfter(oldestRequest: number | null, windowMs: number, now: number): number {
    if (oldestRequest === null) {
      return 1;
    }
    const msUntilNextWindow = oldestRequest + windowMs - now;
    const seconds = Math.ceil(msUntilNextWindow / 1000);
    return Math.max(1, seconds);
  }
}
