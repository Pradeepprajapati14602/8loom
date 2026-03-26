import { InMemoryStore } from './in-memory.store';

describe('InMemoryStore', () => {
  let store: InMemoryStore;

  beforeEach(() => {
    store = new InMemoryStore();
  });

  describe('addRequest', () => {
    it('should add a request timestamp', async () => {
      const now = Date.now();
      await store.addRequest('tenant1:/api/test', now);
      const count = await store.getRequestCount('tenant1:/api/test', 60000);
      expect(count).toBe(1);
    });

    it('should add multiple requests for the same key', async () => {
      const now = Date.now();
      await store.addRequest('tenant1:/api/test', now);
      await store.addRequest('tenant1:/api/test', now + 1000);
      await store.addRequest('tenant1:/api/test', now + 2000);
      const count = await store.getRequestCount('tenant1:/api/test', 60000);
      expect(count).toBe(3);
    });

    it('should handle different keys separately', async () => {
      const now = Date.now();
      await store.addRequest('tenant1:/api/test', now);
      await store.addRequest('tenant2:/api/test', now);
      const count1 = await store.getRequestCount('tenant1:/api/test', 60000);
      const count2 = await store.getRequestCount('tenant2:/api/test', 60000);
      expect(count1).toBe(1);
      expect(count2).toBe(1);
    });
  });

  describe('getRequestCount', () => {
    it('should return 0 for non-existent key', async () => {
      const count = await store.getRequestCount('non-existent', 60000);
      expect(count).toBe(0);
    });

    it('should count only requests within the window', async () => {
      const now = Date.now();
      const window = 5000;
      await store.addRequest('key1', now - 6000); // Outside window
      await store.addRequest('key1', now - 4000); // Inside window
      await store.addRequest('key1', now - 2000); // Inside window
      const count = await store.getRequestCount('key1', window);
      expect(count).toBe(2);
    });
  });

  describe('removeOldRequests', () => {
    it('should remove requests older than window', async () => {
      const now = Date.now();
      const window = 5000;
      await store.addRequest('key1', now - 6000);
      await store.addRequest('key1', now - 4000);
      await store.addRequest('key1', now - 2000);
      await store.removeOldRequests('key1', window);
      const count = await store.getRequestCount('key1', window);
      expect(count).toBe(2);
    });

    it('should delete key when all requests are removed', async () => {
      const now = Date.now();
      await store.addRequest('key1', now - 6000);
      await store.removeOldRequests('key1', 5000);
      const count = await store.getRequestCount('key1', 5000);
      expect(count).toBe(0);
    });
  });

  describe('getOldestRequest', () => {
    it('should return null for non-existent key', async () => {
      const oldest = await store.getOldestRequest('non-existent');
      expect(oldest).toBeNull();
    });

    it('should return the oldest request timestamp', async () => {
      const now = Date.now();
      await store.addRequest('key1', now);
      await store.addRequest('key1', now + 1000);
      await store.addRequest('key1', now + 2000);
      const oldest = await store.getOldestRequest('key1');
      expect(oldest).toBe(now);
    });

    it('should return oldest after removal of old requests', async () => {
      const now = Date.now();
      await store.addRequest('key1', now - 6000);
      await store.addRequest('key1', now - 4000);
      await store.addRequest('key1', now - 2000);
      await store.removeOldRequests('key1', 5000);
      const oldest = await store.getOldestRequest('key1');
      expect(oldest).toBe(now - 4000);
    });
  });

  describe('concurrent requests', () => {
    it('should handle concurrent addRequests', async () => {
      const now = Date.now();
      const promises: Promise<void>[] = [];
      for (let i = 0; i < 100; i++) {
        promises.push(store.addRequest('concurrent-key', now + i));
      }
      await Promise.all(promises);
      const count = await store.getRequestCount('concurrent-key', 60000);
      expect(count).toBe(100);
    });
  });
});
