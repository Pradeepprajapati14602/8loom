import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { RateLimiterModule } from './rate-limiter/rate-limiter.module';
import { RateLimiterMiddleware } from './rate-limiter/rate-limiter.middleware';
import { MetricsController } from './metrics/metrics.controller';
import { UploadController } from './upload/upload.controller';

@Module({
  imports: [RateLimiterModule],
  providers: [RateLimiterMiddleware],
  controllers: [MetricsController, UploadController],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RateLimiterMiddleware).forRoutes('*');
  }
}
