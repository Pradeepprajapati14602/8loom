import { Controller, Get } from '@nestjs/common';
import { RateLimiterService } from '../rate-limiter/rate-limiter.service';

@Controller('metrics')
export class MetricsController {
  constructor(private readonly rateLimiterService: RateLimiterService) {}

  @Get()
  async getMetrics(): Promise<{ windowSeconds: number; perTenant: Record<string, number> }> {
    const perTenant = await this.rateLimiterService.getMetrics();
    return {
      windowSeconds: 60,
      perTenant,
    };
  }
}
