import 'server-only';

import { lookup } from 'node:dns/promises';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { Agent, fetch, type RequestInit, type Response } from 'undici';

/**
 * SSRF guard for server-side fetches of user-supplied URLs (the GBFS proxy).
 * A URL is fetched only when it is HTTP(S) and every address its host
 * resolves to is publicly routable; the check runs inside the connection's
 * own DNS lookup (see guardedLookup). IPv4-mapped IPv6 addresses
 * (::ffff:127.0.0.1) are checked against the IPv4 rules by BlockList itself.
 */

const blocked = new BlockList();

const IPV4_BLOCKED: Array<[string, number]> = [
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay anycast
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, broadcast
];

const IPV6_BLOCKED: Array<[string, number]> = [
  ['::', 128], // unspecified
  ['::1', 128], // loopback
  ['64:ff9b::', 96], // NAT64 (embeds IPv4)
  ['64:ff9b:1::', 48], // local-use NAT64
  ['100::', 64], // discard
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4 (embeds IPv4)
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
];

IPV4_BLOCKED.forEach(([net, prefix]) => {
  blocked.addSubnet(net, prefix, 'ipv4');
});
IPV6_BLOCKED.forEach(([net, prefix]) => {
  blocked.addSubnet(net, prefix, 'ipv6');
});

const PRIVATE_NETWORK_MESSAGE =
  'URLs targeting private/internal networks are not allowed';

const BLOCKED_HOSTNAMES = new Set(['localhost', 'metadata.google.internal']);

export class BlockedUrlError extends Error {
  /** 400 malformed URL, 403 refused address, 502 host does not resolve. */
  constructor(
    message: string,
    readonly status: 400 | 403 | 502 = 403,
  ) {
    super(message);
    this.name = 'BlockedUrlError';
  }
}

/** True when `address` (an IP literal) is not publicly routable. */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return blocked.check(address, 'ipv4');
  if (family === 6) return blocked.check(address, 'ipv6');
  // Not an IP literal: refuse rather than guess.
  return true;
}

/**
 * Parse `rawUrl` and check what can be checked before connecting: HTTP(S),
 * not a local hostname, and not a private IP literal. Hostnames are checked
 * when they are resolved, by guardedLookup, on the connection itself.
 * Throws BlockedUrlError otherwise. Returns the parsed URL.
 */
export function assertPublicHttpUrl(rawUrl: string): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new BlockedUrlError('Invalid URL', 400);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BlockedUrlError('Only HTTP(S) URLs are allowed', 400);
  }
  // URL keeps IPv6 hosts in brackets; IPv4 shorthands (0x7f000001,
  // 2130706433) are already normalized to dotted form.
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    host === '' ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    // IP literals are connected to without a lookup, so check them here.
    (isIP(host) !== 0 && isBlockedAddress(host))
  ) {
    throw new BlockedUrlError(PRIVATE_NETWORK_MESSAGE);
  }
  return url;
}

/**
 * A DNS lookup for outbound sockets that refuses hosts resolving to any
 * non-public address. Because the socket connects to the addresses this
 * returns, what was checked is what is connected to: a second, different
 * answer (DNS rebinding) never gets a chance.
 */
export const guardedLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { all: true, verbatim: true })
    .then((resolved) => {
      const family = options.family === 4 || options.family === 6;
      const usable = family
        ? resolved.filter((r) => r.family === options.family)
        : resolved;
      if (usable.length === 0) {
        throw new BlockedUrlError(`Could not resolve host ${hostname}`, 502);
      }
      if (resolved.some((r) => isBlockedAddress(r.address))) {
        throw new BlockedUrlError(PRIVATE_NETWORK_MESSAGE);
      }
      if (options.all === true) callback(null, usable);
      else callback(null, usable[0].address, usable[0].family);
    })
    .catch((err: unknown) => {
      const error =
        err instanceof BlockedUrlError
          ? err
          : new BlockedUrlError(`Could not resolve host ${hostname}`, 502);
      callback(error as NodeJS.ErrnoException, '', 0);
    });
};

/** Connections whose every address went through guardedLookup. */
const publicOnlyAgent = new Agent({ connect: { lookup: guardedLookup } });

/**
 * fetch() for user-supplied URLs: only public addresses are ever connected
 * to, redirects included. Call assertPublicHttpUrl first for a clear error
 * on URLs that can be refused up front.
 */
export async function publicFetch(
  url: string | URL,
  init: Omit<RequestInit, 'dispatcher'> = {},
): Promise<Response> {
  return await fetch(url, { ...init, dispatcher: publicOnlyAgent });
}

/** The BlockedUrlError behind a failed publicFetch, if that is why. */
export function blockedUrlCause(err: unknown): BlockedUrlError | null {
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current != null; depth++) {
    if (current instanceof BlockedUrlError) return current;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

// ─── Response size ───────────────────────────────────────────────────────────

export class ResponseTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`Response is larger than ${Math.round(maxBytes / (1024 * 1024))} MB`);
    this.name = 'ResponseTooLargeError';
  }
}

/**
 * The body as JSON, reading at most `maxBytes`: refused up front when
 * Content-Length says it is bigger, and cut off while streaming otherwise
 * (servers can omit or understate it).
 */
export async function readJsonWithLimit(
  response: Response,
  maxBytes: number,
): Promise<unknown> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel();
    throw new ResponseTooLargeError(maxBytes);
  }
  if (response.body == null) return JSON.parse('');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      throw new ResponseTooLargeError(maxBytes);
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
