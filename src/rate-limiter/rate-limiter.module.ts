import { Logger, Module, Provider } from '@nestjs/common';
import Redis from 'ioredis';
import { RATE_LIMIT_CONFIG_TOKEN, RATE_LIMIT_STORE_TOKEN, REDIS_CLIENT_TOKEN } from './constants';
import { rateLimitConfig } from './config/rate-limit.config';
import { RedisLifecycleService } from './redis-lifecycle.service';
import { RateLimiterMiddleware } from './rate-limiter.middleware';
import { RateLimiterService } from './rate-limiter.service';
import { InMemoryStore } from './storage/in-memory.store';
import { RedisStore } from './storage/redis.store';

const redisProvider: Provider = {
  provide: REDIS_CLIENT_TOKEN,
  useFactory: (): Redis => {
    const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
    const redis = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });

    redis.on('error', (error) => {
      Logger.warn(`Redis connection error: ${error.message}`, 'RateLimiterModule');
    });

    return redis;
  },
};

const rateLimitStoreProvider: Provider = {
  provide: RATE_LIMIT_STORE_TOKEN,
  inject: [REDIS_CLIENT_TOKEN],
  useFactory: async (client: Redis): Promise<RedisStore | InMemoryStore> => {
    try {
      await client.connect();
      await client.ping();
      Logger.log('Using Redis-backed rate limit store', 'RateLimiterModule');
      return new RedisStore(client);
    } catch {
      Logger.warn('Redis unavailable. Falling back to in-memory rate limit store.', 'RateLimiterModule');
      return new InMemoryStore();
    }
  },
};

@Module({
  providers: [
    redisProvider,
    {
      provide: RATE_LIMIT_CONFIG_TOKEN,
      useValue: rateLimitConfig,
    },
    rateLimitStoreProvider,
    RedisLifecycleService,
    RateLimiterMiddleware,
    RateLimiterService,
  ],
  exports: [RateLimiterService],
})
export class RateLimiterModule {}
