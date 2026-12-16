import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api, ApiError, buildUrl } from '@/lib/api/client';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('api client', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(async () => { await new Promise((r) => setTimeout(r, 5)); fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('buildUrl skips empty values and encodes', () => {
    expect(buildUrl('/x', { a: 1, b: '', c: undefined, d: null, e: 'a b' })).toBe('/api/x?a=1&e=a+b');
    expect(buildUrl('/x')).toBe('/api/x');
  });

  it('unwraps data and meta', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { success: true, data: [1], meta: { total: 1, page: 1, limit: 10, totalPages: 1 } }));
    const r = await api.get<number[]>('/things');
    expect(r.data).toEqual([1]);
    expect(r.meta?.total).toBe(1);
    expect(fetchMock.mock.calls[0][1].credentials).toBe('include');
  });

  it('throws ApiError with validation details', async () => {
    fetchMock.mockResolvedValueOnce(json(400, { message: ['name is required', 'bad phone'], code: 'VALIDATION' }));
    const err = await api.post('/x', {}).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(err.message).toBe('name is required');
    expect(err.details).toHaveLength(2);
    expect(err.code).toBe('VALIDATION');
  });

  it('refreshes once on 401 then retries', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(200, {})) // refresh
      .mockResolvedValueOnce(json(200, { data: 'ok' }));
    const r = await api.get<string>('/me');
    expect(r.data).toBe('ok');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/auth/refresh');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('dedupes concurrent refreshes', async () => {
    let refreshCalls = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (url === '/api/auth/refresh') { refreshCalls++; return json(200, {}); }
      return fetchMock.mock.calls.filter((c) => c[0] === url).length <= 1 ? json(401, {}) : json(200, { data: url });
    });
    await Promise.all([api.get('/a'), api.get('/b')]);
    expect(refreshCalls).toBe(1);
  });

  it('emits auth:expired and throws 401 when refresh fails', async () => {
    const onExpired = vi.fn();
    window.addEventListener('auth:expired', onExpired);
    fetchMock.mockResolvedValueOnce(json(401, {})).mockResolvedValueOnce(json(401, {}));
    await new Promise((r) => setTimeout(r, 5)); // let any previous refresh promise clear
    const err = await api.get('/me').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(onExpired).toHaveBeenCalled();
    window.removeEventListener('auth:expired', onExpired);
  });

  it('does not try to refresh for login failures', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { message: 'Invalid credentials' }));
    const err = await api.post('/auth/login', {}).catch((e) => e);
    expect(err.message).toBe('Invalid credentials');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
