/**
 * @jest-environment node
 */
import type { NextRequest } from 'next/server';
import { signSessionToken } from '../../utils/session-jwt';
import { POST } from './route';

jest.mock('server-only', () => ({}));
jest.mock('../../../lib/outbound-url-guard', () => ({
  assertPublicHttpUrl: jest.fn(),
  blockedUrlCause: jest.fn(),
  BlockedUrlError: class BlockedUrlError extends Error {},
  publicFetch: jest.fn(),
  readJsonWithLimit: jest.fn(),
  ResponseTooLargeError: class ResponseTooLargeError extends Error {},
}));

const request = (cookie: string | undefined, body: unknown): NextRequest =>
  ({
    cookies: {
      get: (name: string) =>
        name === 'md_session' && cookie != null ? { value: cookie } : undefined,
    },
    json: async () => await Promise.resolve(body),
  }) as unknown as NextRequest;

describe('POST /api/gbfs-proxy session check', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NEXT_SESSION_JWT_SECRET: 'test-secret-that-is-at-least-32-chars',
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('refuses a request without a session cookie', async () => {
    const response = await POST(request(undefined, { url: 'https://x.org' }));
    expect(response.status).toBe(401);
  });

  it('refuses a forged or expired session', async () => {
    const forged = await POST(request('a.b.c', { url: 'https://x.org' }));
    expect(forged.status).toBe(401);

    const expired = signSessionToken('uid-1', undefined, { ttlSeconds: -10 });
    const late = await POST(request(expired, { url: 'https://x.org' }));
    expect(late.status).toBe(401);
  });

  it('lets guest and signed-in sessions through', async () => {
    for (const isGuest of [true, false]) {
      const token = signSessionToken('uid-1', undefined, { isGuest });
      // Past the session check, a null body is refused as invalid (400).
      const response = await POST(request(token, null));
      expect(response.status).toBe(400);
    }
  });
});

describe('POST /api/gbfs-proxy custom headers', () => {
  const originalEnv = process.env;
  const guard = jest.requireMock('../../../lib/outbound-url-guard') as {
    publicFetch: jest.Mock;
    readJsonWithLimit: jest.Mock;
  };

  const upstream = (
    status = 200,
    location: string | null = null,
  ): Record<string, unknown> => ({
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    headers: { get: (name: string) => (name === 'location' ? location : null) },
    body: { cancel: jest.fn() },
  });

  const post = async (auth: unknown): Promise<Response> => {
    const token = signSessionToken('uid-1', undefined, { isGuest: true });
    return await POST(
      request(token, { url: 'https://feed.example/gbfs.json', auth }),
    );
  };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NEXT_SESSION_JWT_SECRET: 'test-secret-that-is-at-least-32-chars',
    };
    guard.publicFetch.mockReset();
    guard.readJsonWithLimit.mockReset().mockResolvedValue({ ok: true });
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('sends the headers with the feed request, replacing defaults', async () => {
    guard.publicFetch.mockResolvedValue(upstream());
    const response = await post({
      type: 'headers',
      headers: [
        { key: 'X-API-Key', value: 'secret' },
        { key: 'accept', value: 'application/vnd.custom+json' },
        { key: '', value: 'ignored' },
      ],
    });
    expect(response.status).toBe(200);
    const init = guard.publicFetch.mock.calls[0][1] as {
      headers: Record<string, string>;
    };
    expect(init.headers).toEqual({
      'User-Agent': 'MobilityDatabase-GBFSVisualizer/1.0',
      'X-API-Key': 'secret',
      accept: 'application/vnd.custom+json',
    });
  });

  it('sends only the last value of a repeated header name', async () => {
    guard.publicFetch.mockResolvedValue(upstream());
    await post({
      type: 'headers',
      headers: [
        { key: 'X-API-Key', value: 'old' },
        { key: 'x-api-key', value: 'new' },
      ],
    });
    const init = guard.publicFetch.mock.calls[0][1] as {
      headers: Record<string, string>;
    };
    expect(new Headers(init.headers).get('x-api-key')).toBe('new');
  });

  it('does not forward the headers on a cross-origin redirect', async () => {
    guard.publicFetch
      .mockResolvedValueOnce(upstream(302, 'https://other.example/gbfs.json'))
      .mockResolvedValueOnce(upstream());
    const response = await post({
      type: 'headers',
      headers: [{ key: 'X-API-Key', value: 'secret' }],
    });
    expect(response.status).toBe(200);
    const second = guard.publicFetch.mock.calls[1][1] as {
      headers: Record<string, string>;
    };
    expect(second.headers['X-API-Key']).toBeUndefined();
  });

  it.each([
    ['a restricted header', [{ key: 'Host', value: 'internal' }]],
    ['an invalid header name', [{ key: 'X-Key: secret', value: '' }]],
    ['a value with a line break', [{ key: 'X-Key', value: 'a\r\nB: c' }]],
    ['a value with a curly quote', [{ key: 'X-Key', value: 'a\u201cb' }]],
    ['no header with a key', [{ key: '', value: 'x' }]],
    ['headers that are not a list', 'X-Key: secret'],
    ['a row without a string value', [{ key: 'X-Key', value: 1 }]],
  ])('refuses %s without fetching', async (_, headers) => {
    const response = await post({ type: 'headers', headers });
    expect(response.status).toBe(400);
    expect(guard.publicFetch).not.toHaveBeenCalled();
    const { error } = (await response.json()) as { error: string };
    expect(error).not.toContain('secret');
  });
});
