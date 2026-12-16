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
