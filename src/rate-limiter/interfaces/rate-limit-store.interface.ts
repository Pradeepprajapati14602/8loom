export interface RateLimitStore {
  addRequest(key: string, timestamp: number): Promise<void>;
  getRequestCount(key: string, window: number): Promise<number>;
  removeOldRequests(key: string, window: number): Promise<void>;
  getOldestRequest(key: string): Promise<number | null>;
}
