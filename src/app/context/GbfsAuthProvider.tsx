'use client';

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

interface GbfsAuthContextValue {
  auth: GbfsAuthDetails;
  setAuth: (details: GbfsAuthDetails) => void;
  clearAuth: () => void;
}

const GbfsAuthContext = createContext<GbfsAuthContextValue | undefined>(
  undefined,
);

const defaultAuth: GbfsAuthDetails = undefined;

export function GbfsAuthProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const [auth, setAuthState] = useState<GbfsAuthDetails>(defaultAuth);

  // Stable identities: the validator page clears credentials in an effect that
  // depends on clearAuth. A new function per render would re-run it right after
  // setAuth, wiping the credentials before the report page can use them.
  const setAuth = useCallback((details: GbfsAuthDetails): void => {
    setAuthState(details);
  }, []);

  const clearAuth = useCallback((): void => {
    setAuthState(defaultAuth);
  }, []);

  const value = useMemo(
    () => ({ auth, setAuth, clearAuth }),
    [auth, setAuth, clearAuth],
  );

  return (
    <GbfsAuthContext.Provider value={value}>
      {children}
    </GbfsAuthContext.Provider>
  );
}

export function useGbfsAuth(): GbfsAuthContextValue {
  const ctx = useContext(GbfsAuthContext);
  if (ctx == null) {
    throw new Error('useGbfsAuth must be used within GbfsAuthProvider');
  }
  return ctx;
}
