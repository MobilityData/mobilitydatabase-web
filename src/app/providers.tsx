'use client';

import * as React from 'react';
import ContextProviders from './components/Context';
import { RemoteConfigProvider } from './context/RemoteConfigProvider';
import { DefaultUserFeatureFlagsProvider } from './context/DefaultUserFeatureFlagsProvider';
import { type RemoteConfigValues } from './interface/RemoteConfig';
import { type UserFeatureFlags } from './interface/UserFeatureFlags';

// Look into this provider and see if it's client blocking. Niche provider might be able to isolate for single use
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { AuthSessionProvider } from './components/AuthSessionProvider';
import { AuthBroadcastChannelSync } from './components/AuthBroadcastChannelSync';
import { UserFeatureFlagsSync } from './components/UserFeatureFlagsSync';
import { polyfillCountryFlagEmojis } from 'country-flag-emoji-polyfill';

interface ProvidersProps {
  children: React.ReactNode;
  remoteConfig: RemoteConfigValues;
  defaultUserFeatureFlags: UserFeatureFlags;
}

/// To revisit which providers are needed at this level
export function Providers({
  children,
  remoteConfig,
  defaultUserFeatureFlags,
}: ProvidersProps): React.ReactElement {
  // Polyfill country flag emojis for browsers that don't support them natively
  // (e.g. Microsoft Edge / Chrome on Windows)
  React.useEffect(() => {
    polyfillCountryFlagEmojis(
      'Twemoji Country Flags',
      '/fonts/TwemojiCountryFlags.woff2',
    );
  }, []);

  // Start MSW in mock mode to intercept API calls client-side
  React.useEffect(() => {
    if (process.env.NEXT_PUBLIC_API_MOCKING === 'enabled') {
      // Lazy-load the worker to avoid bundling in prod
      import('../mocks/browser')
        .then(async ({ worker }) => await worker.start())
        .catch((err) => {
          console.warn('MSW mock worker failed to start:', err);
        });
    }
  }, []);

  return (
    <ContextProviders>
      <AuthBroadcastChannelSync />
      <AuthSessionProvider>
        <DefaultUserFeatureFlagsProvider flags={defaultUserFeatureFlags}>
          <UserFeatureFlagsSync />
          <RemoteConfigProvider config={remoteConfig}>
            <LocalizationProvider dateAdapter={AdapterDayjs}>
              {children}
            </LocalizationProvider>
          </RemoteConfigProvider>
        </DefaultUserFeatureFlagsProvider>
      </AuthSessionProvider>
    </ContextProviders>
  );
}
