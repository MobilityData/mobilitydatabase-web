'use client';

import {
  createContext,
  useContext,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  defaultUserFeatureFlags,
  type UserFeatureFlags,
} from '../interface/UserFeatureFlags';

const DefaultUserFeatureFlagsContext = createContext<UserFeatureFlags>(
  defaultUserFeatureFlags,
);

/**
 * Carries the global flag defaults fetched in the root layout to
 * useUserFeatureFlags(). The values are identical for every visitor, so they
 * are safe to bake into statically rendered pages. Per-user values never go
 * through here.
 */
export function DefaultUserFeatureFlagsProvider({
  flags,
  children,
}: {
  flags: UserFeatureFlags;
  children: ReactNode;
}): ReactElement {
  return (
    <DefaultUserFeatureFlagsContext.Provider value={flags}>
      {children}
    </DefaultUserFeatureFlagsContext.Provider>
  );
}

/**
 * Returns the global flag defaults. Components should call
 * useUserFeatureFlags() instead, which applies the user's own values on top.
 */
export function useDefaultUserFeatureFlags(): UserFeatureFlags {
  return useContext(DefaultUserFeatureFlagsContext);
}
