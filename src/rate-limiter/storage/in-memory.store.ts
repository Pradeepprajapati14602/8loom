import { Injectable } from '@nestjs/common';
import { RateLimitStore } from '../interfaces/rate-limit-store.interface';

@Injectable()
export class InMemoryStore implements RateLimitStore {
  private readonly requests = new Map<string, number[]>();

  async addRequest(key: string, timestamp: number): Promise<void> {
    const values = this.requests.get(key) ?? [];
    values.push(timestamp);
    this.requests.set(key, values);
  }

  async getRequestCount(key: string, window: number): Promise<number> {
    await this.removeOldRequests(key, window);
    return (this.requests.get(key) ?? []).length;
  }

  async removeOldRequests(key: string, window: number): Promise<void> {
    const now = Date.now();
    const threshold = now - window;
    const values = this.requests.get(key) ?? [];
    const trimmed = values.filter((value) => value > threshold);
    if (trimmed.length > 0) {
      this.requests.set(key, trimmed);
      return;
    }
    this.requests.delete(key);
  }

  async getOldestRequest(key: string): Promise<number | null> {
    const values = this.requests.get(key) ?? [];
    if (values.length === 0) {
      return null;
    }
    return values[0] ?? null;
  }
}
