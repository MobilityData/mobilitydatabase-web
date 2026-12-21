import 'server-only';

import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import createClient from 'openapi-fetch';
import type { paths } from '../app/services/user-service-api-types';
import {
  defaultUserFeatureFlags,
  toUserFeatureFlags,
  type FeatureFlag,
  type UserFeatureFlags,
} from '../app/interface/UserFeatureFlags';
import { getGuestGcipIdToken } from '../app/utils/auth-server';
import { getEnvConfig } from '../app/utils/config';

/**
 * Cache duration for the default flags (in seconds). Matches Remote Config:
 * both are read in the root layout, and the shortest duration read there caps
 * the ISR lifetime of every statically rendered page.
 */
const CACHE_DURATION_SECONDS =
  process.env.NODE_ENV === 'development' ? 300 : 3600;

/**
 * Keeps a hanging token exchange or user service from holding up every page
 * render. Covers minting the token and the request together.
 */
const REQUEST_TIMEOUT_MS = 5000;

const userServiceClient = createClient<paths>({
  baseUrl: String(process.env.NEXT_PUBLIC_FEED_API_BASE_URL),
});

/**
 * Fetches every active flag at its global default.
 *
 * Uses the shared guest token, never the session cookie: the response is the
 * same for every caller, and reading cookies would opt static pages out of
 * static rendering.
 *
 * Deliberately does NOT swallow errors: this function runs inside
 * unstable_cache, which caches resolved values but not rejections.
 */
async function fetchDefaultFlags(): Promise<FeatureFlag[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(
      new Error(
        `Timed out fetching default user feature flags after ${REQUEST_TIMEOUT_MS}ms`,
      ),
    );
  }, REQUEST_TIMEOUT_MS);
  try {
    const accessToken = await rejectOnAbort(
      getGuestGcipIdToken(),
      controller.signal,
    );
    const { data, response } = await userServiceClient.GET(
      '/v1/feature_flags',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: controller.signal,
      },
    );
    if (data === undefined) {
      throw new Error(
        `Failed to fetch default user feature flags: ${response.status}`,
      );
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Stops waiting for `promise` once `signal` aborts. The work itself carries on:
 * the token exchange is shared with every other server call, so it is left to
 * finish and cache its token rather than cancelled.
 */
async function rejectOnAbort<T>(
  promise: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  return await new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      reject(
        signal.reason instanceof Error ? signal.reason : new Error('Aborted'),
      );
    };
    signal.addEventListener('abort', onAbort, { once: true });
    void promise.then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', onAbort);
    });
  });
}

/**
 * Caches the raw API response rather than the merged flag map, because the
 * cache can outlive a deployment: a cached map would be missing any flag the
 * new deployment adds.
 */
const fetchDefaultFlagsCached = unstable_cache(
  fetchDefaultFlags,
  ['default-user-feature-flags'],
  {
    revalidate: CACHE_DURATION_SECONDS,
    tags: ['default-user-feature-flags'],
  },
);

/**
 * Returns the global default of every user feature flag, the values that apply
 * to anyone without a per-user override, signed-out visitors included.
 *
 * Safe to call from statically rendered routes. On error, returns the in-code
 * defaults without caching them, so the next render retries.
 */
export const getDefaultUserFeatureFlags = cache(
  async (): Promise<UserFeatureFlags> => {
    // Dev/mock bypass: there is no service account to mint a token with
    const isMock =
      getEnvConfig('NEXT_PUBLIC_API_MOCKING') === 'enabled' ||
      getEnvConfig('LOCAL_DEV_NO_ADMIN') === '1';
    if (isMock) {
      return defaultUserFeatureFlags;
    }

    try {
      return toUserFeatureFlags(await fetchDefaultFlagsCached());
    } catch (error) {
      console.error('Error fetching default user feature flags:', error);
      return defaultUserFeatureFlags;
    }
  },
);
