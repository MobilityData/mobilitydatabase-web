'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { useSearchParams } from 'next/navigation';
import {
  type BasicAuth,
  type BearerTokenAuth,
  type CustomHeadersAuth,
  type OAuthClientCredentialsGrantAuth,
} from '../store/gbfs-validator-reducer';

/**
 * The validator API's `auth.authType` values. It compares them exactly, so
 * any other spelling is rejected with a 400.
 */
export enum AuthTypeEnum {
  BASIC = 'basicAuth',
  BEARER = 'bearerToken',
  OAUTH = 'oauthClientCredentialsGrant',
  CUSTOM_HEADERS = 'customHeaders',
}

export type GbfsAuthDetails =
  | BasicAuth
  | BearerTokenAuth
  | OAuthClientCredentialsGrantAuth
  | CustomHeadersAuth
  | undefined;

/** Credentials and the feed they were entered for. Kept in memory only. */
interface FeedCredentials {
  feedUrl: string;
  details: NonNullable<GbfsAuthDetails>;
}

interface GbfsAuthActions {
  /** Store the credentials for `feedUrl`, replacing any other feed's. */
  setAuth: (feedUrl: string, details: GbfsAuthDetails) => void;
  clearAuth: () => void;
}

interface GbfsAuthContextValue extends GbfsAuthActions {
  credentials: FeedCredentials | undefined;
}

const GbfsAuthContext = createContext<GbfsAuthContextValue | undefined>(
  undefined,
);

export function GbfsAuthProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const [credentials, setCredentials] = useState<FeedCredentials>();

  // Stable identities: the validator page clears credentials in an effect that
  // depends on clearAuth. A new function per render would re-run it right after
  // setAuth, wiping the credentials before the report page can use them.
  const setAuth = useCallback(
    (feedUrl: string, details: GbfsAuthDetails): void => {
      setCredentials(details != null ? { feedUrl, details } : undefined);
    },
    [],
  );

  const clearAuth = useCallback((): void => {
    setCredentials(undefined);
  }, []);

  const value = useMemo(
    () => ({ credentials, setAuth, clearAuth }),
    [credentials, setAuth, clearAuth],
  );

  return (
    <GbfsAuthContext.Provider value={value}>
      {children}
    </GbfsAuthContext.Provider>
  );
}

/**
 * `auth` is the credentials of the feed in the page's URL, or undefined when
 * the stored ones were entered for another feed. This keeps one feed's secrets
 * from being sent to another, e.g. after the browser's Back button, or between
 * submitting a new feed and leaving the current report.
 */
export function useGbfsAuth(): GbfsAuthActions & { auth: GbfsAuthDetails } {
  const ctx = useContext(GbfsAuthContext);
  const activeFeedUrl = useSearchParams().get('AutoDiscoveryUrl');
  if (ctx == null) {
    throw new Error('useGbfsAuth must be used within GbfsAuthProvider');
  }
  const { credentials, setAuth, clearAuth } = ctx;
  const auth =
    credentials?.feedUrl === activeFeedUrl ? credentials?.details : undefined;
  return { auth, setAuth, clearAuth };
}
