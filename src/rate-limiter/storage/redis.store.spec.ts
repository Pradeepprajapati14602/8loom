import Redis from 'ioredis';
import { RedisStore } from './redis.store';

// Use a separate Redis database for tests to avoid conflicts
const TEST_REDIS_DB = 15;

async function flushAllKeys(redis: Redis): Promise<void> {
  // Flush the entire test database for complete isolation
  await redis.flushdb();
}

describe('RedisStore', () => {
  let store: RedisStore;
  let redis: Redis;

  beforeAll(async () => {
    redis = new Redis({
      host: 'localhost',
      port: 6379,
      db: TEST_REDIS_DB,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });
    store = new RedisStore(redis);
    // Flush the entire test database at the start
    await redis.flushdb();
  });

  afterAll(async () => {
    await redis.flushdb();
    await redis.quit();
  });

  describe('addRequest', () => {
    beforeEach(async () => {
      await flushAllKeys(redis);
    });

    it('should add a request timestamp to sorted set', async () => {
      const now = Date.now();
      await store.addRequest('tenant1:/api/test', now);
      const count = await store.getRequestCount('tenant1:/api/test', 60000);
      expect(count).toBe(1);
    });

    it('should add multiple requests for the same key', async () => {
      const now = Date.now();
      await store.addRequest('tenant2:/api/test', now);
      await store.addRequest('tenant2:/api/test', now + 1000);
      await store.addRequest('tenant2:/api/test', now + 2000);
      const count = await store.getRequestCount('tenant2:/api/test', 60000);
      expect(count).toBe(3);
    });

    it('should handle different keys separately', async () => {
      const now = Date.now();
      await store.addRequest('tenant3:/api/test', now);
      await store.addRequest('tenant4:/api/test', now);
      const count1 = await store.getRequestCount('tenant3:/api/test', 60000);
      const count2 = await store.getRequestCount('tenant4:/api/test', 60000);
      expect(count1).toBe(1);
      expect(count2).toBe(1);
    });
  });

  describe('getRequestCount', () => {
    beforeEach(async () => {
      await flushAllKeys(redis);
    });

    it('should return 0 for non-existent key', async () => {
      const count = await store.getRequestCount('non-existent', 60000);
      expect(count).toBe(0);
    });

    it('should count only requests within the window', async () => {
      const now = Date.now();
      const window = 5000;
      await store.addRequest('key1', now - 6000); // Outside window
      await store.addRequest('key1', now - 4000); // Inside window
      await store.addRequest('key1', now - 2000); // Inside window
      const count = await store.getRequestCount('key1', window);
      expect(count).toBe(2);
    });
  });

  describe('removeOldRequests', () => {
    beforeEach(async () => {
      await flushAllKeys(redis);
    });

    it('should remove requests older than window', async () => {
      const now = Date.now();
      const window = 5000;
      await store.addRequest('key1', now - 6000);
      await store.addRequest('key1', now - 4000);
      await store.addRequest('key1', now - 2000);
      await store.removeOldRequests('key1', window);
      const count = await store.getRequestCount('key1', window);
      expect(count).toBe(2);
    });
  });

  describe('getOldestRequest', () => {
    beforeEach(async () => {
      await flushAllKeys(redis);
    });

    it('should return null for non-existent key', async () => {
      const oldest = await store.getOldestRequest('non-existent');
      expect(oldest).toBeNull();
    });

    it('should return the oldest request timestamp', async () => {
      const now = Date.now();
      await store.addRequest('key1', now);
      await store.addRequest('key1', now + 1000);
      await store.addRequest('key1', now + 2000);
      const oldest = await store.getOldestRequest('key1');
      expect(oldest).toBe(now);
    });
  });

  describe('consume', () => {
    beforeEach(async () => {
      await flushAllKeys(redis);
    });

    it('should allow request when under limit', async () => {
      const now = Date.now();
      const result = await store.consume('tenant1:/api/test', now, 60000, 10);
      expect(result.allowed).toBe(true);
    });

    it('should block request when over limit', async () => {
      const now = Date.now();
      const limit = 3;
      await store.consume('tenant2:/api/test', now, 60000, limit);
      await store.consume('tenant2:/api/test', now + 1, 60000, limit);
      await store.consume('tenant2:/api/test', now + 2, 60000, limit);
      const result = await store.consume('tenant2:/api/test', now + 3, 60000, limit);
      expect(result.allowed).toBe(false);
      expect(result.oldestRequestTimestamp).toBeDefined();
    });

    it('should allow request after window expires', async () => {
      const now = Date.now();
      const limit = 3;
      await store.consume('tenant3:/api/test', now, 1000, limit);
      await store.consume('tenant3:/api/test', now + 1, 1000, limit);
      await store.consume('tenant3:/api/test', now + 2, 1000, limit);
      const blocked = await store.consume('tenant3:/api/test', now + 3, 1000, limit);
      expect(blocked.allowed).toBe(false);
      await new Promise(resolve => setTimeout(resolve, 1100));
      const allowed = await store.consume('tenant3:/api/test', now + 1500, 1000, limit);
      expect(allowed.allowed).toBe(true);
    }, 15000);

    it('should remove old requests atomically', async () => {
      const now = Date.now();
      await store.consume('tenant4:/api/test', now - 6000, 5000, 10);
      await store.consume('tenant4:/api/test', now - 4000, 5000, 10);
      await store.consume('tenant4:/api/test', now - 2000, 5000, 10);
      const count = await store.getRequestCount('tenant4:/api/test', 5000);
      expect(count).toBe(2);
    });

    it('should return oldest request timestamp when blocked', async () => {
      const now = Date.now();
      const limit = 2;
      await store.consume('tenant5:/api/test', now, 60000, limit);
      await store.consume('tenant5:/api/test', now + 1, 60000, limit);
      const result = await store.consume('tenant5:/api/test', now + 2, 60000, limit);
      expect(result.allowed).toBe(false);
      expect(result.oldestRequestTimestamp).toBe(now);
    });
  });

  describe('getPerTenantCounts', () => {
    beforeEach(async () => {
      await flushAllKeys(redis);
    });

    it('should return per-tenant request counts', async () => {
      const now = Date.now();
      await store.addRequest('rate_limit:tenant1:/api/test', now);
      await store.addRequest('rate_limit:tenant1:/api/test', now + 1000);
      await store.addRequest('rate_limit:tenant2:/api/test', now);
      const counts = await store.getPerTenantCounts(60000);
      expect(counts['tenant1']).toBe(2);
      expect(counts['tenant2']).toBe(1);
    });

    it('should count across different endpoints for same tenant', async () => {
      const now = Date.now();
      await store.addRequest('rate_limit:tenant3:/api/test', now);
      await store.addRequest('rate_limit:tenant3:/upload', now);
      await store.addRequest('rate_limit:tenant3:/api/test', now + 1000);
      const counts = await store.getPerTenantCounts(60000);
      expect(counts['tenant3']).toBe(3);
    });

    it('should exclude requests older than window', async () => {
      const now = Date.now();
      await store.addRequest('rate_limit:tenant4:/api/test', now - 70000);
      await store.addRequest('rate_limit:tenant4:/api/test', now - 40000);
      await store.addRequest('rate_limit:tenant4:/api/test', now - 30000);
      const counts = await store.getPerTenantCounts(60000);
      expect(counts['tenant4']).toBe(2);
    });

    it('should return empty object when no keys exist', async () => {
      const counts = await store.getPerTenantCounts(60000);
      expect(Object.keys(counts)).toHaveLength(0);
    });
  });
});
