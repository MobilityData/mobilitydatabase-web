import type { MigrationManifest, PersistedState } from 'redux-persist';

/**
 * Slices that are never saved to localStorage.
 *
 * gbfsValidator holds the credentials a feed was validated with
 * (lastParams.auth) and a `loading` flag that, restored after a reload
 * mid-validation, would stop the page from ever validating again.
 */
export const NOT_PERSISTED = ['gbfsValidator'] as const;

/**
 * Data saved by earlier versions. A blacklist only stops future writes:
 * rehydration still restores whatever is already saved, so version 2 drops
 * the validator state (and the credentials in it) from existing storage.
 */
export const persistMigrations: MigrationManifest = {
  2: (state: PersistedState): PersistedState => {
    if (state == null) return state;
    const { gbfsValidator: _dropped, ...rest } = state as PersistedState &
      Record<string, unknown>;
    return rest as PersistedState;
  },
};
