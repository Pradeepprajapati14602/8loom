import { Request, Response, NextFunction } from 'express';
import { RateLimiterMiddleware } from './rate-limiter.middleware';
import { RateLimiterService } from './rate-limiter.service';
import { InMemoryStore } from './storage/in-memory.store';

describe('RateLimiterMiddleware', () => {
  let middleware: RateLimiterMiddleware;
  let rateLimiterService: RateLimiterService;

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
    const store = new InMemoryStore();
    rateLimiterService = new RateLimiterService(store, mockConfig);
    middleware = new RateLimiterMiddleware(rateLimiterService);
  });

  const createMockRequest = (options: Partial<Request> = {}): Partial<Request> => ({
    header: jest.fn().mockReturnValue(options.headers?.['x-tenant-id']),
    originalUrl: options.originalUrl || '/api/test',
    path: options.path || '/api/test',
    method: options.method || 'GET',
    ...options,
  });

  const createMockResponse = (): Partial<Response> => {
    const res: Partial<Response> = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      setHeader: jest.fn().mockReturnThis(),
    };
    return res;
  };

  const createMockNext = (): NextFunction => jest.fn();

  describe('use', () => {
    it('should call next() when rate limit is not exceeded', async () => {
      const req = createMockRequest({ headers: { 'x-tenant-id': 'tenant1' } }) as Request;
      const res = createMockResponse() as Response;
      const next = createMockNext();

      await middleware.use(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    });

    it('should extract tenant from x-tenant-id header', async () => {
      const req = createMockRequest({ headers: { 'x-tenant-id': 'my-tenant' } }) as Request;
      const res = createMockResponse() as Response;
      const next = createMockNext();

      await middleware.use(req, res, next);

      expect(next).toHaveBeenCalled();
    });

    it('should use anonymous tenant when no x-tenant-id header', async () => {
      const req = createMockRequest() as Request;
      const res = createMockResponse() as Response;
      const next = createMockNext();

      await middleware.use(req, res, next);

      expect(next).toHaveBeenCalled();
    });

    it('should return 429 with retry_after when rate limit exceeded', async () => {
      const limit = mockConfig.default.limit;
      // Exhaust the rate limit
      for (let i = 0; i < limit; i++) {
        const req = createMockRequest() as Request;
        const res = createMockResponse() as Response;
        const next = createMockNext();
        await middleware.use(req, res, next);
      }

      // Next request should be rate limited
      const req = createMockRequest() as Request;
      const res = createMockResponse() as Response;
      const next = createMockNext();

      await middleware.use(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: 'rate_limited',
          retry_after: expect.any(Number),
        }),
      );
    });

    it('should set Retry-After header when rate limited', async () => {
      const limit = mockConfig.default.limit;
      // Exhaust the rate limit
      for (let i = 0; i < limit; i++) {
        const req = createMockRequest() as Request;
        const res = createMockResponse() as Response;
        const next = createMockNext();
        await middleware.use(req, res, next);
      }

      // Next request should be rate limited
      const req = createMockRequest() as Request;
      const res = createMockResponse() as Response;
      const next = createMockNext();

      await middleware.use(req, res, next);

      expect(res.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(Number));
    });

    it('should handle URL with query parameters', async () => {
      const req = createMockRequest({ originalUrl: '/api/test?foo=bar&baz=qux' }) as Request;
      const res = createMockResponse() as Response;
      const next = createMockNext();

      await middleware.use(req, res, next);

      expect(next).toHaveBeenCalled();
    });

    it('should apply different limits for different endpoints', async () => {
      const uploadLimit = mockConfig.endpoints['/upload'].limit;
      // Exhaust upload endpoint
      for (let i = 0; i < uploadLimit; i++) {
        const req = createMockRequest({ originalUrl: '/upload' }) as Request;
        const res = createMockResponse() as Response;
        const next = createMockNext();
        await middleware.use(req, res, next);
      }

      // Upload should be rate limited
      const req1 = createMockRequest({ originalUrl: '/upload' }) as Request;
      const res1 = createMockResponse() as Response;
      const next1 = createMockNext();
      await middleware.use(req1, res1, next1);
      expect(res1.status).toHaveBeenCalledWith(429);

      // Different endpoint should still be allowed
      const req2 = createMockRequest({ originalUrl: '/api/test' }) as Request;
      const res2 = createMockResponse() as Response;
      const next2 = createMockNext();
      await middleware.use(req2, res2, next2);
      expect(next2).toHaveBeenCalled();
    });

    it('should fail open on rate limiter errors', async () => {
      // Mock rateLimiterService.checkLimit to throw
      jest.spyOn(rateLimiterService, 'checkLimit').mockRejectedValueOnce(new Error('Redis error'));

      const req = createMockRequest() as Request;
      const res = createMockResponse() as Response;
      const next = createMockNext();

      await middleware.use(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    });

    it('should handle trimmed tenant ID', async () => {
      const req = createMockRequest({ headers: { 'x-tenant-id': '  tenant1  ' } }) as Request;
      const res = createMockResponse() as Response;
      const next = createMockNext();

      await middleware.use(req, res, next);

      expect(next).toHaveBeenCalled();
    });
  });
});
