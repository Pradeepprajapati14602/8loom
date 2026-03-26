# Rate Limiter API Test Summary

This document describes all test cases, their API calls, and expected responses.

---

## 1. InMemoryStore Tests (12 tests)

### 1.1 addRequest Tests

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Add a request timestamp | `store.addRequest('tenant1:/api/test', now)` | Count returns 1 |
| Add multiple requests for same key | `store.addRequest('tenant1:/api/test', now)` (3x) | Count returns 3 |
| Add requests for different keys | `store.addRequest('tenant1:/api/test', now)`<br>`store.addRequest('tenant2:/api/test', now)` | tenant1 count: 1<br>tenant2 count: 1 |

### 1.2 getRequestCount Tests

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Non-existent key | `store.getRequestCount('non-existent', 60000)` | Returns 0 |
| Count only requests within window | `store.addRequest('key1', now - 6000)`<br>`store.addRequest('key1', now - 4000)`<br>`store.addRequest('key1', now - 2000)`<br>`store.getRequestCount('key1', 5000)` | Returns 2 (excludes request older than 5000ms window) |

### 1.3 removeOldRequests Tests

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Remove requests older than window | `store.addRequest('key1', now - 6000)`<br>`store.addRequest('key1', now - 4000)`<br>`store.addRequest('key1', now - 2000)`<br>`store.removeOldRequests('key1', 5000)`<br>`store.getRequestCount('key1', 5000)` | Returns 2 (only requests within window) |

### 1.4 getOldestRequest Tests

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Non-existent key | `store.getOldestRequest('non-existent')` | Returns `null` |
| Return oldest timestamp | `store.addRequest('key1', now)`<br>`store.addRequest('key1', now + 1000)`<br>`store.addRequest('key1', now + 2000)`<br>`store.getOldestRequest('key1')` | Returns `now` (oldest timestamp) |

### 1.5 Concurrent Requests Test

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Handle concurrent addRequests | 100x `store.addRequest('concurrent-key', now + i)` | Returns 100 |

---

## 2. RedisStore Tests (17 tests)

### 2.1 addRequest Tests

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Add a request timestamp to sorted set | `store.addRequest('tenant1:/api/test', now)` | Count returns 1 |
| Add multiple requests for same key | `store.addRequest('tenant2:/api/test', now)` (3x) | Count returns 3 |
| Handle different keys separately | `store.addRequest('tenant3:/api/test', now)`<br>`store.addRequest('tenant4:/api/test', now)` | tenant3 count: 1<br>tenant4 count: 1 |

### 2.2 getRequestCount Tests

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Non-existent key | `store.getRequestCount('non-existent', 60000)` | Returns 0 |
| Count only requests within window | `store.addRequest('key1', now - 6000)`<br>`store.addRequest('key1', now - 4000)`<br>`store.addRequest('key1', now - 2000)`<br>`store.getRequestCount('key1', 5000)` | Returns 2 |

### 2.3 removeOldRequests Tests

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Remove requests older than window | `store.addRequest('key1', now - 6000)`<br>`store.addRequest('key1', now - 4000)`<br>`store.addRequest('key1', now - 2000)`<br>`store.removeOldRequests('key1', 5000)`<br>`store.getRequestCount('key1', 5000)` | Returns 2 |

### 2.4 getOldestRequest Tests

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Non-existent key | `store.getOldestRequest('non-existent')` | Returns `null` |
| Return oldest request timestamp | `store.addRequest('key1', now)`<br>`store.addRequest('key1', now + 1000)`<br>`store.addRequest('key1', now + 2000)`<br>`store.getOldestRequest('key1')` | Returns `now` |

### 2.5 consume Tests

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Allow request when under limit | `store.consume('tenant1:/api/test', now, 60000, 10)` | `{ allowed: true }` |
| Block request when over limit | `store.consume('tenant2:/api/test', now, 60000, 3)` (3x)<br>`store.consume('tenant2:/api/test', now + 3, 60000, 3)` | `{ allowed: false, oldestRequestTimestamp: number }` |
| Allow request after window expires | `store.consume('tenant3:/api/test', now, 1000, 3)` (3x)<br>[Wait 1100ms]<br>`store.consume('tenant3:/api/test', now + 1500, 1000, 3)` | After wait: `{ allowed: true }` |
| Remove old requests atomically | `store.consume('tenant4:/api/test', now - 6000, 5000, 10)`<br>`store.consume('tenant4:/api/test', now - 4000, 5000, 10)`<br>`store.consume('tenant4:/api/test', now - 2000, 5000, 10)`<br>`store.getRequestCount('tenant4:/api/test', 5000)` | Returns 2 (old request removed atomically) |
| Return oldest request timestamp when blocked | `store.consume('tenant5:/api/test', now, 60000, 2)` (2x)<br>`store.consume('tenant5:/api/test', now + 2, 60000, 2)` | `{ allowed: false, oldestRequestTimestamp: now }` |

### 2.6 getPerTenantCounts Tests

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Return per-tenant request counts | `store.addRequest('rate_limit:tenant1:/api/test', now)` (2x)<br>`store.addRequest('rate_limit:tenant2:/api/test', now)`<br>`store.getPerTenantCounts(60000)` | `{ tenant1: 2, tenant2: 1 }` |
| Count across different endpoints for same tenant | `store.addRequest('rate_limit:tenant3:/api/test', now)`<br>`store.addRequest('rate_limit:tenant3:/upload', now)`<br>`store.addRequest('rate_limit:tenant3:/api/test', now + 1000)`<br>`store.getPerTenantCounts(60000)` | `{ tenant3: 3 }` |
| Exclude requests older than window | `store.addRequest('rate_limit:tenant4:/api/test', now - 70000)`<br>`store.addRequest('rate_limit:tenant4:/api/test', now - 40000)`<br>`store.addRequest('rate_limit:tenant4:/api/test', now - 30000)`<br>`store.getPerTenantCounts(60000)` | `{ tenant4: 2 }` |
| Return empty object when no keys exist | `store.getPerTenantCounts(60000)` | `{}` |

---

## 3. RateLimiterService Tests (11 tests)

### 3.1 Basic Limiting Tests

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Allow requests under default limit | `service.checkLimit('tenant1', '/api/test')` | `{ allowed: true }` |
| Allow requests under endpoint-specific limit | `service.checkLimit('tenant1', '/upload')` | `{ allowed: true }` |
| Block requests exceeding default limit | 100x `service.checkLimit('tenant1', '/api/test')`<br>`service.checkLimit('tenant1', '/api/test')` | 101st request: `{ allowed: false, retryAfter: number }` |
| Block requests exceeding endpoint-specific limit | 10x `service.checkLimit('tenant1', '/upload')`<br>`service.checkLimit('tenant1', '/upload')` | 11th request: `{ allowed: false, retryAfter: number }` |
| Treat different tenants separately | 100x `service.checkLimit('tenant1', '/api/test')`<br>`service.checkLimit('tenant2', '/api/test')` | tenant1: `{ allowed: false }`<br>tenant2: `{ allowed: true }` |
| Treat different endpoints separately for same tenant | 10x `service.checkLimit('tenant1', '/upload')`<br>`service.checkLimit('tenant1', '/api/test')` | `/upload`: `{ allowed: false }`<br>`/api/test`: `{ allowed: true }` |
| Calculate retryAfter correctly | 100x `service.checkLimit('tenant1', '/api/test')`<br>`service.checkLimit('tenant1', '/api/test')` | `{ allowed: false, retryAfter: number (1-60) }` |
| Allow requests after window expires | 3x `service.checkLimit('tenant1', '/api/test', window=100)`<br>[Wait for window]<br>`service.checkLimit('tenant1', '/api/test')` | After window expires: `{ allowed: true }` |

### 3.2 Metrics Tests

| Test | API Call | Expected Response |
|------|-----------|------------------|
| Get metrics for InMemoryStore | `service.getMetrics()` | `{}` (empty for InMemoryStore fallback) |

---

## 4. RateLimiterMiddleware Tests (8 tests)

### 4.1 Basic Middleware Tests

| Test | HTTP Request | Expected Response |
|------|--------------|------------------|
| Allow request when not exceeded | `GET /api/test`<br>Header: `x-tenant-id: tenant1` | Status: Next called (allowed) |
| Extract tenant from header | `GET /api/test`<br>Header: `x-tenant-id: my-tenant` | Next called (allowed) |
| Use anonymous tenant when no header | `GET /api/test` | Next called (allowed) |

### 4.2 Rate Limited Response Tests

| Test | HTTP Request | Expected Response |
|------|--------------|------------------|
| Return 429 with retry_after when rate limited | 100x `GET /api/test`<br>101st request | Status: `429`<br>Headers: `Retry-After: N`<br>Body: `{ "error": "rate_limited", "retry_after": N }` |
| Set Retry-After header when rate limited | 100x `GET /api/test`<br>101st request | Header: `Retry-After: number` |

### 4.3 URL and Query Parameter Tests

| Test | HTTP Request | Expected Response |
|------|--------------|------------------|
| Handle URL with query parameters | `GET /api/test?foo=bar&baz=qux` | Next called (allowed) |

### 4.4 Endpoint-Specific Limits

| Test | HTTP Request | Expected Response |
|------|--------------|------------------|
| Apply different limits for different endpoints | 10x `GET /upload`<br>11th `GET /upload` | `/upload`: Status `429`<br>11th `GET /api/test` | `/api/test`: Next called (allowed) |

### 4.5 Error Handling

| Test | HTTP Request | Expected Response |
|------|--------------|------------------|
| Fail open on rate limiter errors | `GET /api/test`<br>(Mock Redis error) | Next called (fail open - allow traffic) |

### 4.6 Header Processing

| Test | HTTP Request | Expected Response |
|------|--------------|------------------|
| Handle trimmed tenant ID | `GET /api/test`<br>Header: `x-tenant-id: "  tenant1  "` | Next called (allowed, tenant ID trimmed) |

---

## 5. MetricsController Tests (1 test)

### 5.1 Metrics Endpoint Tests

| Test | HTTP Request | Expected Response |
|------|--------------|------------------|
| Return metrics with per-tenant counts | `GET /metrics` | Body: `{ "windowSeconds": 60, "perTenant": { ... } }` |
| Return empty perTenant when no data | `GET /metrics` | Body: `{ "windowSeconds": 60, "perTenant": {} }` |
| Return correct windowSeconds | `GET /metrics` | Body: `{ "windowSeconds": 60, "perTenant": {} }` |

---

## API Endpoints Summary

### HTTP Endpoints

| Endpoint | Method | Purpose | Success Response | Rate Limited Response |
|----------|--------|---------|-----------------|---------------------|
| `/metrics` | GET | Get per-tenant request counts | `{ windowSeconds: 60, perTenant: {...} }` | N/A |
| `/*` (any) | Any | Apply rate limiting | Continue to handler | `429` with `{ error: "rate_limited", retry_after: N }` and `Retry-After: N` header |

### HTTP Headers

| Header | Purpose | Example |
|--------|---------|---------|
| `x-tenant-id` | Identify tenant for per-tenant rate limiting | `tenant-123` |
| `Retry-After` | Indicates seconds until retry is allowed (returned on 429) | `30` |

### Rate Limit Configuration

| Endpoint | Limit | Window |
|----------|--------|--------|
| Default (any endpoint) | 100 requests | 60 seconds |
| `/upload` | 10 requests | 60 seconds |

---

## Test Execution Summary

- **Total Test Suites**: 5
- **Total Tests**: 49
- **All Tests**: ✅ Passed

### Test Coverage

1. **InMemoryStore**: 12 tests
   - Basic CRUD operations
   - Sliding window behavior
   - Concurrent request handling

2. **RedisStore**: 17 tests
   - Basic CRUD operations
   - Atomic consume operation
   - Per-tenant metrics aggregation
   - Window expiration handling

3. **RateLimiterService**: 11 tests
   - Default and endpoint-specific limits
   - Per-tenant isolation
   - Retry-After calculation
   - Window expiration

4. **RateLimiterMiddleware**: 8 tests
   - Request processing
   - Rate limit enforcement
   - Response formatting (429 + Retry-After header)
   - Fail-open behavior on errors

5. **MetricsController**: 1 test
   - Metrics endpoint response format
