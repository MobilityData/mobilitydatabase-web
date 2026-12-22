'use client';

import useSWR from 'swr';
import { useAuthSession } from '../../../components/AuthSessionProvider';
import {
  GARAGE_PREFERENCES_SWR_KEY,
  type GaragePreferences,
  getGaragePreferences,
  updateGaragePreferences,
} from '../../../services/garage-service';

export interface GaragePreferencesState {
  preferences: GaragePreferences | undefined;
  /** Validation is offered only to users who have the `auto_validate` preference. */
  canValidate: boolean;
  /** False until the preferences have loaded or failed to load. */
  isLoaded: boolean;
  /** Set `auto_validate`; rejects when the update failed, leaving the old value shown. */
  setAutoValidate: (value: boolean) => Promise<void>;
}

/** The current user's Garage preferences, shared by every screen through SWR. */
export function useGaragePreferences(): GaragePreferencesState {
  const { isAuthenticated, uid } = useAuthSession();
  const key =
    isAuthenticated && uid != null ? [GARAGE_PREFERENCES_SWR_KEY, uid] : null;
  const { data, error, mutate } = useSWR(key, getGaragePreferences, {
    shouldRetryOnError: false,
  });
  return {
    preferences: data,
    canValidate: data?.auto_validate !== undefined,
    isLoaded: key === null || data !== undefined || error !== undefined,
    setAutoValidate: async (value) => {
      await mutate(updateGaragePreferences({ auto_validate: value }), {
        optimisticData: (current) => ({ ...current, auto_validate: value }),
        rollbackOnError: true,
        revalidate: false,
      });
    },
  };
}
