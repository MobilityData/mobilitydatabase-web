import type { PersistedState } from 'redux-persist';
import { persistMigrations } from './persist-migrations';

describe('persistMigrations', () => {
  it('drops the saved validator state, credentials included', () => {
    const saved = {
      _persist: { version: 1, rehydrated: true },
      userProfile: { status: 'registered' },
      gbfsValidator: {
        loading: true,
        lastParams: {
          feedUrl: 'https://example.com/gbfs.json',
          auth: { authType: 'BEARER', token: 'test-token' },
        },
      },
    } as unknown as PersistedState;

    const migrated = persistMigrations[2](saved) as unknown as Record<
      string,
      unknown
    >;

    expect(migrated).not.toHaveProperty('gbfsValidator');
    expect(migrated.userProfile).toEqual({ status: 'registered' });
    expect(migrated._persist).toEqual({ version: 1, rehydrated: true });
  });

  it('leaves empty storage alone', () => {
    expect(persistMigrations[2](undefined)).toBeUndefined();
  });
});
