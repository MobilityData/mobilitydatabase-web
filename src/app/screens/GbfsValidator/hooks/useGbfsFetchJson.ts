'use client';

import { useCallback } from 'react';
import { useGbfsAuth, AuthTypeEnum } from '../../../context/GbfsAuthProvider';
import type { GbfsProxyRequest } from '../../../services/gbfs/gbfs-feed-types';
import { ensureUserCookieSession } from '../../../services/session-service';

/**
 * Tracks which origins support CORS (direct fetch) vs. those that don't.
 * Persisted across hook re-renders but cleared on page reload.
 */
const corsCache = new Map<string, boolean>();

// A cache scope per credentials object: GbfsAuthProvider replaces the object
// whenever credentials change, so responses cached under one set of
// credentials are never served under another (or under none).
const authScopes = new WeakMap<object, string>();
let nextAuthScope = 1;

/**
 * The scope to key cached GBFS responses by: 'public' without credentials,
 * else an opaque id for the current credentials (never the secrets).
 */
export function useGbfsCacheScope(): string {
  const { auth } = useGbfsAuth();
  if (auth == null) return 'public';
  let scope = authScopes.get(auth);
  if (scope == null) {
    scope = `auth-${nextAuthScope++}`;
    authScopes.set(auth, scope);
  }
  return scope;
}

function getOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

/**
 * A JSON fetcher for GBFS files that works for every feed: a direct fetch
 * when the feed allows it, the server proxy (/api/gbfs-proxy) when the feed
 * blocks browsers (CORS) or needs credentials, which are never sent from the
 * browser. Used by the map data and by the error details' file view.
 * The active feed's credentials go with every file its auto-discovery lists,
 * even on another domain: the feed's publisher chose where its files live.
 */
export function useGbfsFetchJson(): (
  url: string,
  signal: AbortSignal,
) => Promise<Record<string, unknown>> {
  const { auth } = useGbfsAuth();

  const hasAuth = auth != null;

  const buildProxyAuth = useCallback(():
    | GbfsProxyRequest['auth']
    | undefined => {
    if (auth == null) return undefined;

    if (auth.authType === AuthTypeEnum.BASIC && 'username' in auth) {
      return {
        type: 'basic',
        username: auth.username,
        password: auth.password,
      };
    }
    if (auth.authType === AuthTypeEnum.BEARER && 'token' in auth) {
      return { type: 'bearer', token: auth.token };
    }
    if (
      auth.authType === AuthTypeEnum.OAUTH &&
      'clientId' in auth &&
      'clientSecret' in auth &&
      'tokenUrl' in auth
    ) {
      return {
        type: 'oauth',
        clientId: auth.clientId,
        clientSecret: auth.clientSecret,
        tokenUrl: auth.tokenUrl,
      };
    }
    if (auth.authType === AuthTypeEnum.CUSTOM_HEADERS && 'headers' in auth) {
      return { type: 'headers', headers: auth.headers };
    }
    return undefined;
  }, [auth]);

  const fetchViaProxy = useCallback(
    async (
      url: string,
      signal: AbortSignal,
    ): Promise<Record<string, unknown>> => {
      const proxyBody: GbfsProxyRequest = {
        url,
        auth: buildProxyAuth(),
      };
      const post = async (): Promise<Response> =>
        await fetch('/api/gbfs-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(proxyBody),
          signal,
        });
      let response = await post();
      // The proxy needs the site's session cookie, which a first-time
      // visitor may not have yet (or which lapsed): set it up, retry once.
      if (response.status === 401 && (await ensureUserCookieSession())) {
        response = await post();
      }

      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errData.error ?? `Proxy returned ${response.status}`);
      }

      return (await response.json()) as Record<string, unknown>;
    },
    [buildProxyAuth],
  );

  /**
   * Fetch JSON with CORS-aware fallback:
   * 1. If auth is configured, always use the proxy (credentials shouldn't be sent directly)
   * 2. If we already know the origin blocks CORS, skip to proxy
   * 3. Try direct fetch; on success mark origin as CORS-friendly
   * 4. On TypeError (CORS/network failure), mark origin and fall back to proxy
   */
  const fetchJson = useCallback(
    async (
      url: string,
      signal: AbortSignal,
    ): Promise<Record<string, unknown>> => {
      // Always proxy when auth is configured — don't leak credentials
      if (hasAuth) {
        return await fetchViaProxy(url, signal);
      }

      const origin = getOrigin(url);

      // Known CORS-blocked origin — skip straight to proxy
      if (corsCache.get(origin) === false) {
        return await fetchViaProxy(url, signal);
      }

      // Known CORS-friendly origin — fetch directly. One file can still be
      // blocked (e.g. a 429 sent without CORS headers): use the proxy then.
      if (corsCache.get(origin) === true) {
        try {
          const response = await fetch(url, {
            headers: { Accept: 'application/json' },
            signal,
          });
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
          }
          return (await response.json()) as Record<string, unknown>;
        } catch (err) {
          if (err instanceof TypeError) return await fetchViaProxy(url, signal);
          throw err;
        }
      }

      // Unknown origin — try direct, fall back to proxy
      try {
        const response = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal,
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        const data = (await response.json()) as Record<string, unknown>;
        corsCache.set(origin, true);
        return data;
      } catch (err) {
        // Re-throw abort errors — not a CORS issue
        if (err instanceof DOMException && err.name === 'AbortError') throw err;

        // TypeError is what browsers throw for CORS/network failures
        if (err instanceof TypeError) {
          corsCache.set(origin, false);
          return await fetchViaProxy(url, signal);
        }

        // HTTP errors (non-ok status) — not CORS, don't fall back
        throw err;
      }
    },
    [hasAuth, fetchViaProxy],
  );

  return fetchJson;
}
