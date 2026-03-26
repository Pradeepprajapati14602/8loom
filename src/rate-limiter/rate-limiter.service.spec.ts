import { RateLimiterService } from './rate-limiter.service';
import { InMemoryStore } from './storage/in-memory.store';
import { RATE_LIMIT_CONFIG_TOKEN, RATE_LIMIT_STORE_TOKEN } from './constants';

describe('RateLimiterService', () => {
  let service: RateLimiterService;
  let store: InMemoryStore;

  const mockConfig = {
    default: {
      limit: 100,
      windowMs: 60_000,
    },
    endpoints: {
      '/upload': {
        limit: 10,
        windowMs: 60_000,
      },
    },
  };

  beforeEach(() => {
    store = new InMemoryStore();
    service = new RateLimiterService(store, mockConfig);
  });

  describe('checkLimit', () => {
    it('should allow requests under default limit', async () => {
      const decision = await service.checkLimit('tenant1', '/api/test');
      expect(decision.allowed).toBe(true);
      expect(decision.retryAfter).toBeUndefined();
    });

    it('should allow requests under endpoint-specific limit', async () => {
      const decision = await service.checkLimit('tenant1', '/upload');
      expect(decision.allowed).toBe(true);
    });

    it('should block requests exceeding default limit', async () => {
      const limit = mockConfig.default.limit;
      const now = Date.now();
      // Make limit requests
      for (let i = 0; i < limit; i++) {
        await service.checkLimit('tenant1', '/api/test');
      }
      // Next request should be blocked
      const decision = await service.checkLimit('tenant1', '/api/test');
      expect(decision.allowed).toBe(false);
      expect(decision.retryAfter).toBeDefined();
    });

    it('should block requests exceeding endpoint-specific limit', async () => {
      const limit = mockConfig.endpoints['/upload'].limit;
      // Make limit requests
      for (let i = 0; i < limit; i++) {
        await service.checkLimit('tenant1', '/upload');
      }
      // Next request should be blocked
      const decision = await service.checkLimit('tenant1', '/upload');
      expect(decision.allowed).toBe(false);
    });

    it('should treat different tenants separately', async () => {
      const limit = mockConfig.default.limit;
      // Exhaust tenant1
      for (let i = 0; i < limit; i++) {
        await service.checkLimit('tenant1', '/api/test');
      }
      // tenant1 should be blocked
      const decision1 = await service.checkLimit('tenant1', '/api/test');
      expect(decision1.allowed).toBe(false);
      // tenant2 should still be allowed
      const decision2 = await service.checkLimit('tenant2', '/api/test');
      expect(decision2.allowed).toBe(true);
    });

    it('should treat different endpoints separately for same tenant', async () => {
      const uploadLimit = mockConfig.endpoints['/upload'].limit;
      // Exhaust /upload endpoint
      for (let i = 0; i < uploadLimit; i++) {
        await service.checkLimit('tenant1', '/upload');
      }
      // /upload should be blocked
      const decision1 = await service.checkLimit('tenant1', '/upload');
      expect(decision1.allowed).toBe(false);
      // /api/test should still be allowed
      const decision2 = await service.checkLimit('tenant1', '/api/test');
      expect(decision2.allowed).toBe(true);
    });

    it('should calculate retryAfter correctly', async () => {
      const limit = mockConfig.default.limit;
      const now = Date.now();
      // Make limit requests
      for (let i = 0; i < limit; i++) {
        await service.checkLimit('tenant1', '/api/test');
      }
      // Block and check retryAfter
      const decision = await service.checkLimit('tenant1', '/api/test');
      expect(decision.allowed).toBe(false);
      expect(decision.retryAfter).toBeGreaterThan(0);
      expect(decision.retryAfter).toBeLessThanOrEqual(60);
    });

    it('should allow requests after window expires', async () => {
      const window = 100; // Short window for testing
      const limit = 3;
      service = new RateLimiterService(store, {
        default: { limit, windowMs: window },
        endpoints: {},
      });

      // Make limit requests
      for (let i = 0; i < limit; i++) {
        await service.checkLimit('tenant1', '/api/test');
      }
      // Should be blocked
      let decision = await service.checkLimit('tenant1', '/api/test');
      expect(decision.allowed).toBe(false);

      // Wait for window to expire
      await new Promise(resolve => setTimeout(resolve, window + 10));

      // Should be allowed again
      decision = await service.checkLimit('tenant1', '/api/test');
      expect(decision.allowed).toBe(true);
    });
  });

  describe('getMetrics', () => {
    it('should return empty object for InMemoryStore', async () => {
      await service.checkLimit('tenant1', '/api/test');
      await service.checkLimit('tenant2', '/api/test');
      const metrics = await service.getMetrics();
      expect(Object.keys(metrics)).toHaveLength(0);
    });
  });
});
