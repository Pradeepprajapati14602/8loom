export interface EndpointRateLimit {
  limit: number;
  windowMs: number;
}

export interface RateLimitConfig {
  default: EndpointRateLimit;
  endpoints: Record<string, EndpointRateLimit>;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfter?: number;
}
