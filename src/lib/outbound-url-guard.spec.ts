/**
 * @jest-environment node
 */

import { lookup } from 'node:dns/promises';
import {
  assertPublicHttpUrl,
  blockedUrlCause,
  BlockedUrlError,
  guardedLookup,
  isBlockedAddress,
  readJsonWithLimit,
  ResponseTooLargeError,
} from './outbound-url-guard';

jest.mock('server-only', () => ({}));
jest.mock('node:dns/promises', () => ({ lookup: jest.fn() }));

const mockLookup = lookup as unknown as jest.Mock;

describe('isBlockedAddress', () => {
  it.each([
    '127.0.0.1',
    '127.0.0.2',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    // reserved, documentation, benchmarking, multicast, broadcast
    '192.0.2.1',
    '198.18.0.1',
    '203.0.113.5',
    '240.0.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '2001:db8::1',
    'ff02::1',
    // IPv6 forms that carry an IPv4 address, and discard
    '64:ff9b::7f00:1',
    '2002:7f00:1::',
    '2001::1',
    '100::1',
  ])('blocks %s', (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it('blocks anything that is not a canonical IP literal', () => {
    expect(isBlockedAddress('example.com')).toBe(true);
    expect(isBlockedAddress('0x7f.1')).toBe(true);
  });

  it.each(['8.8.8.8', '151.101.1.1', '2606:4700:4700::1111'])(
    'allows %s',
    (address) => {
      expect(isBlockedAddress(address)).toBe(false);
    },
  );
});

describe('assertPublicHttpUrl', () => {
  it('rejects non-HTTP protocols and bad URLs with 400', () => {
    expect(() => assertPublicHttpUrl('ftp://example.com')).toThrow(
      expect.objectContaining({ status: 400 }),
    );
    expect(() => assertPublicHttpUrl('not a url')).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });

  it('rejects private IP literals and local names, in any notation', () => {
    for (const url of [
      'http://127.0.0.2/gbfs.json',
      'http://0x7f000001/gbfs.json',
      'http://[::ffff:127.0.0.1]/gbfs.json',
      'http://[fc00::1]/gbfs.json',
      'http://localhost:3000/gbfs.json',
      'http://metadata.google.internal/',
    ]) {
      expect(() => assertPublicHttpUrl(url)).toThrow(BlockedUrlError);
    }
  });

  it('leaves hostnames to the lookup, without resolving them', () => {
    expect(assertPublicHttpUrl('https://gbfs.example.com/gbfs.json').host).toBe(
      'gbfs.example.com',
    );
    expect(mockLookup).not.toHaveBeenCalled();
  });
});

describe('guardedLookup', () => {
  const run = async (
    options: { all?: boolean; family?: number } = {},
  ): Promise<{ err: unknown; address: unknown; family: unknown }> =>
    await new Promise((resolve) => {
      guardedLookup('gbfs.example.com', options, (err, address, family) => {
        resolve({ err, address, family });
      });
    });

  beforeEach(() => {
    mockLookup.mockReset();
  });

  it('refuses a host when any resolved address is private', async () => {
    mockLookup.mockResolvedValue([
      { address: '8.8.8.8', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ]);
    const { err } = await run({ all: true });
    expect(err).toBeInstanceOf(BlockedUrlError);
    expect(
      blockedUrlCause(new TypeError('fetch failed', { cause: err })),
    ).toMatchObject({ status: 403 });
  });

  it('hands public addresses to the socket, in both callback forms', async () => {
    mockLookup.mockResolvedValue([
      { address: '2606:4700::1', family: 6 },
      { address: '151.101.1.1', family: 4 },
    ]);
    expect((await run({ all: true })).address).toHaveLength(2);
    expect(await run()).toMatchObject({
      err: null,
      address: '2606:4700::1',
      family: 6,
    });
    expect(await run({ family: 4 })).toMatchObject({
      address: '151.101.1.1',
      family: 4,
    });
  });

  it('reports an unresolvable host as 502', async () => {
    mockLookup.mockRejectedValue(new Error('ENOTFOUND'));
    expect((await run()).err).toMatchObject({ status: 502 });
  });
});

describe('readJsonWithLimit', () => {
  const streamed = (text: string, headers: Record<string, string> = {}) =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(text));
          controller.close();
        },
      }),
      { headers },
    ) as unknown as Parameters<typeof readJsonWithLimit>[0];

  it('parses a body within the limit', async () => {
    await expect(readJsonWithLimit(streamed('{"a":1}'), 100)).resolves.toEqual({
      a: 1,
    });
  });

  it('refuses a declared Content-Length over the limit', async () => {
    await expect(
      readJsonWithLimit(streamed('{}', { 'content-length': '1000' }), 100),
    ).rejects.toBeInstanceOf(ResponseTooLargeError);
  });

  it('cuts off a body that grows past the limit without saying so', async () => {
    await expect(
      readJsonWithLimit(streamed(`"${'x'.repeat(200)}"`), 100),
    ).rejects.toBeInstanceOf(ResponseTooLargeError);
  });
});
