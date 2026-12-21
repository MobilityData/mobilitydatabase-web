import { NextResponse, type NextRequest } from 'next/server';
import type { Response } from 'undici';
import type { GbfsProxyRequest } from '../../services/gbfs/gbfs-feed-types';
import {
  assertPublicHttpUrl,
  blockedUrlCause,
  BlockedUrlError,
  publicFetch,
  readJsonWithLimit,
  ResponseTooLargeError,
} from '../../../lib/outbound-url-guard';
import {
  getCustomHeaderError,
  mergeHeaders,
  toRequestHeaders,
  type CustomHeader,
} from '../../utils/custom-headers';
import { verifySessionToken } from '../../utils/session-jwt';

// Generous: the largest real feeds (a big city's vehicle_status) are tens of
// MB. Beyond this, a response is refused rather than held in memory.
const MAX_FEED_BYTES = 50 * 1024 * 1024;
const MAX_TOKEN_BYTES = 1024 * 1024;

/**
 * GBFS Proxy API Route
 * Fetches GBFS feed data server-side to avoid CORS issues.
 * Supports auth pass-through (Basic, Bearer, OAuth 2.0 Client Credentials,
 * custom headers such as an API key).
 *
 * Only for visitors of the site: a request needs a valid md_session cookie.
 * Guests get one too (AuthSessionProvider signs visitors in anonymously), so
 * this keeps out scripted calls that never loaded the site, not signed-out
 * users.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = verifySessionToken(
    request.cookies.get('md_session')?.value ?? '',
  );
  if (session == null) {
    return NextResponse.json(
      { error: 'A valid session is required' },
      { status: 401 },
    );
  }

  let body: GbfsProxyRequest;
  try {
    body = (await request.json()) as GbfsProxyRequest;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  // `null`, an array or a scalar parses but is not a request.
  if (body == null || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { url, auth } = body;

  if (typeof url !== 'string' || url.trim() === '') {
    return NextResponse.json(
      { error: 'Missing or invalid "url" field' },
      { status: 400 },
    );
  }

  // SSRF prevention: HTTP(S) only and no private IP literals here; every
  // hostname (redirects included) is checked as publicFetch resolves it.
  try {
    assertPublicHttpUrl(url);
  } catch (err) {
    return blockedResponse(err);
  }

  // Build auth headers
  let authHeaders: Record<string, string> = {};
  if (auth != null) {
    try {
      authHeaders = await buildProxyAuthHeaders(auth);
    } catch (err) {
      return NextResponse.json(
        {
          error: `Auth error: ${err instanceof Error ? err.message : 'Unknown'}`,
        },
        { status: 400 },
      );
    }
  }

  // Fetch the GBFS feed
  try {
    const response = await fetchFollowingSafely(
      url,
      authHeaders,
      AbortSignal.timeout(15000),
    );

    if (!response.ok) {
      return NextResponse.json(
        {
          error: `Upstream returned ${response.status}: ${response.statusText}`,
        },
        { status: 502 },
      );
    }

    const data = await readJsonWithLimit(response, MAX_FEED_BYTES);
    return NextResponse.json(data);
  } catch (err) {
    const blocked = blockedUrlCause(err);
    if (blocked != null) return blockedResponse(blocked);
    if (err instanceof ResponseTooLargeError) {
      return NextResponse.json({ error: err.message }, { status: 413 });
    }
    const message =
      err instanceof Error ? err.message : 'Failed to fetch GBFS feed';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

// ─── Auth Helpers ────────────────────────────────────────────────────────────

async function buildProxyAuthHeaders(
  auth: NonNullable<GbfsProxyRequest['auth']>,
): Promise<Record<string, string>> {
  switch (auth.type) {
    case 'basic': {
      const username = auth.username ?? '';
      const password = auth.password ?? '';
      const token = Buffer.from(`${username}:${password}`).toString('base64');
      return { Authorization: `Basic ${token}` };
    }
    case 'bearer': {
      if (auth.token == null || auth.token.trim() === '') {
        throw new Error('Bearer token is required');
      }
      return { Authorization: `Bearer ${auth.token}` };
    }
    case 'oauth': {
      if (
        auth.clientId == null ||
        auth.clientSecret == null ||
        auth.tokenUrl == null
      ) {
        throw new Error('OAuth requires clientId, clientSecret, and tokenUrl');
      }

      // Validate token URL too
      try {
        assertPublicHttpUrl(auth.tokenUrl);
      } catch (err) {
        throw new Error(
          `OAuth token URL rejected: ${err instanceof Error ? err.message : 'invalid'}`,
        );
      }

      const tokenResp = await publicFetch(auth.tokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(
            `${auth.clientId}:${auth.clientSecret}`,
          ).toString('base64')}`,
        },
        body: 'grant_type=client_credentials',
        // A redirect could point at an internal address; token endpoints
        // have no reason to redirect, so refuse rather than re-validate.
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      }).catch((err: unknown) => {
        const blocked = blockedUrlCause(err);
        throw new Error(
          blocked != null
            ? `OAuth token URL rejected: ${blocked.message}`
            : 'OAuth token request failed',
        );
      });

      if (!tokenResp.ok) {
        throw new Error(`OAuth token request failed: ${tokenResp.status}`);
      }

      const tokenData = (await readJsonWithLimit(
        tokenResp,
        MAX_TOKEN_BYTES,
      )) as { access_token?: string };
      if (tokenData.access_token == null) {
        throw new Error('OAuth token response missing access_token');
      }

      return { Authorization: `Bearer ${tokenData.access_token}` };
    }
    case 'headers':
      return buildCustomHeaders(auth.headers);
    default:
      return {};
  }
}

/**
 * Custom headers (e.g. an API key), checked by the same rules as the GBFS
 * validator. Errors never echo a header name or value: a secret pasted into
 * the wrong field would come back in the response.
 */
function buildCustomHeaders(headers: unknown): Record<string, string> {
  if (
    !Array.isArray(headers) ||
    !headers.every(
      (h): h is CustomHeader =>
        h != null &&
        typeof h === 'object' &&
        typeof (h as CustomHeader).key === 'string' &&
        typeof (h as CustomHeader).value === 'string',
    )
  ) {
    throw new Error('Custom headers must be a list of { key, value }');
  }
  const toSend = toRequestHeaders(headers);
  if (toSend.length === 0) {
    throw new Error('Custom headers authentication needs at least one header');
  }
  const result: Record<string, string> = {};
  for (const header of toSend) {
    const error = getCustomHeaderError(header);
    if (error === 'invalidName') throw new Error('Invalid header name');
    if (error === 'restrictedName') throw new Error('Header not allowed');
    if (error === 'invalidValue') {
      throw new Error('Header value must not contain line breaks');
    }
    result[header.key] = header.value;
  }
  return result;
}

// ─── Security Helpers ────────────────────────────────────────────────────────

const MAX_REDIRECTS = 5;

function blockedResponse(err: unknown): NextResponse {
  const message = err instanceof Error ? err.message : 'URL not allowed';
  const status = err instanceof BlockedUrlError ? err.status : 400;
  return NextResponse.json({ error: message }, { status });
}

/**
 * GET `url`, following redirects by hand so credentials only follow
 * same-origin redirects, as browsers do. Every hop's host is checked when
 * publicFetch connects to it; IP literals are refused here first.
 */
async function fetchFollowingSafely(
  url: string,
  authHeaders: Record<string, string>,
  signal: AbortSignal,
): Promise<Response> {
  let current = new URL(url);
  const origin = current.origin;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (hop > 0) assertPublicHttpUrl(current.href);
    const response = await publicFetch(current, {
      method: 'GET',
      headers: mergeHeaders(
        {
          Accept: 'application/json',
          'User-Agent': 'MobilityDatabase-GBFSVisualizer/1.0',
        },
        current.origin === origin ? authHeaders : {},
      ),
      redirect: 'manual',
      signal,
    });
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || location == null) {
      return response;
    }
    await response.body?.cancel();
    current = new URL(location, current);
  }
  throw new Error(`Too many redirects (more than ${MAX_REDIRECTS})`);
}
