import { MetricsController } from './metrics.controller';
import { RateLimiterService } from '../rate-limiter/rate-limiter.service';

describe('MetricsController', () => {
  let controller: MetricsController;
  let rateLimiterService: RateLimiterService;

  beforeEach(() => {
    rateLimiterService = {
      getMetrics: jest.fn(),
    } as unknown as RateLimiterService;
    controller = new MetricsController(rateLimiterService);
  });

  describe('getMetrics', () => {
    it('should return metrics with windowSeconds and perTenant counts', async () => {
      const mockPerTenant = { tenant1: 50, tenant2: 30 };
      jest.spyOn(rateLimiterService, 'getMetrics').mockResolvedValue(mockPerTenant);

      const result = await controller.getMetrics();

      expect(result).toEqual({
        windowSeconds: 60,
        perTenant: mockPerTenant,
      });
    });

    it('should return empty perTenant when no data', async () => {
      jest.spyOn(rateLimiterService, 'getMetrics').mockResolvedValue({});

      const result = await controller.getMetrics();

      expect(result).toEqual({
        windowSeconds: 60,
        perTenant: {},
      });
    });

    it('should return correct windowSeconds', async () => {
      jest.spyOn(rateLimiterService, 'getMetrics').mockResolvedValue({});

      const result = await controller.getMetrics();

      expect(result.windowSeconds).toBe(60);
    });
  });
});
