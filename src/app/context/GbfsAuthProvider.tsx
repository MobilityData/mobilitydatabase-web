'use client';

import { useSearchParams } from 'next/navigation';
import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import {
  type BasicAuth,
  type BearerTokenAuth,
  type OAuthClientCredentialsGrantAuth,
} from '../store/gbfs-validator-reducer';

export enum AuthTypeEnum {
  BASIC = 'BasicAuth',
  BEARER = 'BearerTokenAuth',
  OAUTH = 'OAuthClientCredentialsGrantAuth',
}

export type GbfsAuthDetails =
  | BasicAuth
  | BearerTokenAuth
  | OAuthClientCredentialsGrantAuth
  | undefined;

/** Credentials entered for one feed. */
interface FeedAuth {
  feedUrl: string;
  auth: GbfsAuthDetails;
}

interface GbfsAuthContextValue {
  entries: FeedAuth[];
  setAuth: (feedUrl: string, details: GbfsAuthDetails) => void;
  clearAuth: () => void;
}

const GbfsAuthContext = createContext<GbfsAuthContextValue | undefined>(
  undefined,
);

// The feed being moved to, and the one being left: the page left behind
// keeps its own credentials until the new one has replaced it, and Back
// still finds them.
const MAX_FEEDS = 2;

/**
 * Credentials for the feeds being validated, each kept with the feed URL it
 * was entered for. They are never sent anywhere else: a page reads only
 * those of its own feed (see useGbfsAuth).
 */
export function GbfsAuthProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const [entries, setEntries] = useState<FeedAuth[]>([]);

  const setAuth = useCallback(
    (feedUrl: string, auth: GbfsAuthDetails): void => {
      setEntries((prev) =>
        [{ feedUrl, auth }, ...prev.filter((e) => e.feedUrl !== feedUrl)].slice(
          0,
          MAX_FEEDS,
        ),
      );
    },
    [],
  );

  const clearAuth = useCallback((): void => {
    setEntries([]);
  }, []);

  const value = useMemo(
    () => ({ entries, setAuth, clearAuth }),
    [entries, setAuth, clearAuth],
  );

  return (
    <GbfsAuthContext.Provider value={value}>
      {children}
    </GbfsAuthContext.Provider>
  );
}

/** The credentials entered for `feedUrl`, if any. */
export function authForFeed(
  entries: FeedAuth[],
  feedUrl: string | null,
): GbfsAuthDetails {
  return entries.find((e) => e.feedUrl === feedUrl)?.auth;
}

/**
 * `auth` is the credentials of the feed this page is for (its
 * `AutoDiscoveryUrl`). Credentials set for another feed, just before moving
 * to it, never show up here, so nothing on this page can send them.
 */
export function useGbfsAuth(): {
  auth: GbfsAuthDetails;
  setAuth: GbfsAuthContextValue['setAuth'];
  clearAuth: GbfsAuthContextValue['clearAuth'];
} {
  const ctx = useContext(GbfsAuthContext);
  const feedUrl = useSearchParams().get('AutoDiscoveryUrl');
  if (ctx == null) {
    throw new Error('useGbfsAuth must be used within GbfsAuthProvider');
  }
  return {
    auth: authForFeed(ctx.entries, feedUrl),
    setAuth: ctx.setAuth,
    clearAuth: ctx.clearAuth,
  };
}
