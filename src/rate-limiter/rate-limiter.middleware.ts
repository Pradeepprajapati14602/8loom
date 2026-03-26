import { Inject, Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { RateLimiterService } from './rate-limiter.service';

@Injectable()
export class RateLimiterMiddleware implements NestMiddleware {
  private readonly logger = new Logger(RateLimiterMiddleware.name);

  constructor(
    @Inject(RateLimiterService)
    private readonly rateLimiterService: RateLimiterService,
  ) {}

  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const tenantIdHeader = req.header('x-tenant-id');
      const tenantId = tenantIdHeader?.trim() || 'anonymous';
      const endpoint = req.originalUrl.split('?')[0] || req.path;

      const decision = await this.rateLimiterService.checkLimit(tenantId, endpoint);

      if (!decision.allowed) {
        const retryAfter = decision.retryAfter ?? 1;
        res.setHeader('Retry-After', retryAfter);
        res.status(429).json({
          error: 'rate_limited',
          retry_after: retryAfter,
        });
        return;
      }

      next();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown rate limiter error';
      this.logger.warn(`Rate limiter check failed for ${req.method} ${req.originalUrl}: ${message}`);
      // Fail open so traffic is not blocked by transient limiter backend failures.
      next();
    }
  }
}
