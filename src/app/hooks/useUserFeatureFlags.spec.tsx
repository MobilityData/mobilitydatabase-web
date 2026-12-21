import React, { type ReactElement, type ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { useUserFeatureFlags } from './useUserFeatureFlags';
import { useAuthSession } from '../components/AuthSessionProvider';
import { DefaultUserFeatureFlagsProvider } from '../context/DefaultUserFeatureFlagsProvider';
import { fetchUserFeatureFlags } from '../services/user-feature-flag-service';
import { defaultUserFeatureFlags } from '../interface/UserFeatureFlags';

jest.mock('../components/AuthSessionProvider', () => ({
  useAuthSession: jest.fn(),
}));

// Mocked so the spec doesn't load the real Firebase client.
jest.mock('../services/user-feature-flag-service', () => ({
  USER_FEATURE_FLAGS_SWR_KEY: 'user-feature-flags',
  fetchUserFeatureFlags: jest.fn(),
}));

const GLOBAL_DEFAULTS = { ...defaultUserFeatureFlags, isSealEnabled: true };

const AUTH_PENDING = { isAuthResolved: false, isAuthenticated: false };
const ANONYMOUS = {
  isAuthResolved: true,
  isAuthenticated: false,
  uid: 'guest-1',
};
const SIGNED_IN = {
  isAuthResolved: true,
  isAuthenticated: true,
  uid: 'user-1',
};

function wrapper({ children }: { children: ReactNode }): ReactElement {
  return (
    <SWRConfig value={{ provider: () => new Map(), shouldRetryOnError: false }}>
      <DefaultUserFeatureFlagsProvider flags={GLOBAL_DEFAULTS}>
        {children}
      </DefaultUserFeatureFlagsProvider>
    </SWRConfig>
  );
}

function mockSession(session: object): void {
  (useAuthSession as jest.Mock).mockReturnValue(session);
}

describe('useUserFeatureFlags', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('exposes the global defaults before auth resolves', () => {
    mockSession(AUTH_PENDING);

    const { result } = renderHook(() => useUserFeatureFlags(), { wrapper });

    expect(result.current).toEqual({
      flags: GLOBAL_DEFAULTS,
      isResolved: false,
    });
  });

  it('resolves anonymous visitors to the global defaults without fetching', () => {
    mockSession(ANONYMOUS);

    const { result } = renderHook(() => useUserFeatureFlags(), { wrapper });

    expect(result.current).toEqual({
      flags: GLOBAL_DEFAULTS,
      isResolved: true,
    });
    expect(fetchUserFeatureFlags).not.toHaveBeenCalled();
  });

  it("replaces the global defaults with the signed-in user's own flags", async () => {
    mockSession(SIGNED_IN);
    const userFlags = {
      ...defaultUserFeatureFlags,
      isSealEnabled: false,
      isNotificationsEnabled: true,
    };
    (fetchUserFeatureFlags as jest.Mock).mockResolvedValue(userFlags);

    const { result } = renderHook(() => useUserFeatureFlags(), { wrapper });

    expect(result.current).toEqual({
      flags: GLOBAL_DEFAULTS,
      isResolved: false,
    });
    await waitFor(() => {
      expect(result.current).toEqual({ flags: userFlags, isResolved: true });
    });
  });

  it("settles on the global defaults when the user's flags fail to load", async () => {
    mockSession(SIGNED_IN);
    (fetchUserFeatureFlags as jest.Mock).mockRejectedValue(new Error('500'));

    const { result } = renderHook(() => useUserFeatureFlags(), { wrapper });

    await waitFor(() => {
      expect(result.current.isResolved).toBe(true);
    });
    expect(result.current.flags).toEqual(GLOBAL_DEFAULTS);
  });

  it('uses the in-code defaults when no provider is mounted', () => {
    mockSession(ANONYMOUS);

    const { result } = renderHook(() => useUserFeatureFlags());

    expect(result.current.flags).toEqual(defaultUserFeatureFlags);
  });
});
