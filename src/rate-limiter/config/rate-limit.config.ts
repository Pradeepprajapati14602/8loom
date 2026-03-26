import { RateLimitConfig } from '../interfaces/rate-limit.types';

export const rateLimitConfig: RateLimitConfig = {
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
