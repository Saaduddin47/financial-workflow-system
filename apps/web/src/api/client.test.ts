import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Client = typeof import('./client');

const fetchMock = vi.fn<typeof fetch>();
let client: Client;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

function callsTo(path: string) {
  return fetchMock.mock.calls.filter(([url]) => url === `/api${path}`);
}

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  client = await import('./client');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api', () => {
  it('refreshes once for simultaneous expired requests, then retries them', async () => {
    fetchMock.mockImplementation(async (url, init) => {
      if (url === '/api/auth/refresh') return json(200, { accessToken: 'fresh', user: {} });
      const authorized = new Headers(init?.headers).get('Authorization') === 'Bearer fresh';
      return authorized ? json(200, { ok: true }) : json(401, {});
    });

    const results = await Promise.all([client.api('/a'), client.api('/b'), client.api('/c')]);

    expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(callsTo('/auth/refresh')).toHaveLength(1);
  });

  it('reports an expired session without retrying', async () => {
    fetchMock.mockImplementation(async () => json(401, {}));
    const onExpired = vi.fn();
    client.setSessionExpiredHandler(onExpired);

    await expect(client.api('/a')).rejects.toMatchObject({ status: 401 });
    expect(onExpired).toHaveBeenCalledOnce();
    expect(callsTo('/a')).toHaveLength(1);
  });

  it('does not treat a server failure during refresh as signed out', async () => {
    fetchMock.mockImplementation(async () => json(503, { message: 'Unavailable' }));
    await expect(client.refreshSession()).rejects.toMatchObject({ status: 503 });
  });
});
