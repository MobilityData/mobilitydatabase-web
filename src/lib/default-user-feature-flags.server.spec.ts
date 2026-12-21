/**
 * @jest-environment node
 */

import { getDefaultUserFeatureFlags } from './default-user-feature-flags.server';
import { defaultUserFeatureFlags } from '../app/interface/UserFeatureFlags';
import { getEnvConfig } from '../app/utils/config';
import { getGuestGcipIdToken } from '../app/utils/auth-server';

jest.mock('server-only', () => ({}));
jest.mock('react', () => ({
  cache: (fn: unknown) => fn,
}));
jest.mock('next/cache', () => ({
  unstable_cache: (fn: unknown) => fn,
}));

const mockGet = jest.fn();
jest.mock('openapi-fetch', () => ({
  __esModule: true,
  default: () => ({ GET: (...args: unknown[]) => mockGet(...args) }),
}));

jest.mock('../app/utils/config', () => ({
  getEnvConfig: jest.fn(),
}));

jest.mock('../app/utils/auth-server', () => ({
  getGuestGcipIdToken: jest.fn(),
}));

describe('getDefaultUserFeatureFlags', () => {
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    (getEnvConfig as jest.Mock).mockReturnValue('');
    (getGuestGcipIdToken as jest.Mock).mockResolvedValue('guest-token');
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it('merges the API defaults over the in-code ones', async () => {
    mockGet.mockResolvedValue({
      data: [
        { id: 'isSealEnabled', value_type: 'boolean', value: true },
        { id: 'unknownFlag', value_type: 'boolean', value: true },
      ],
      response: { status: 200 },
    });

    expect(await getDefaultUserFeatureFlags()).toEqual({
      ...defaultUserFeatureFlags,
      isSealEnabled: true,
    });
  });

  it('calls the endpoint with the guest token', async () => {
    mockGet.mockResolvedValue({ data: [], response: { status: 200 } });

    await getDefaultUserFeatureFlags();

    expect(mockGet).toHaveBeenCalledWith(
      '/v1/feature_flags',
      expect.objectContaining({
        headers: { Authorization: 'Bearer guest-token' },
      }),
    );
  });

  it.each([
    [
      'the API responds with an error',
      () => mockGet.mockResolvedValue({ response: { status: 404 } }),
    ],
    [
      'the request rejects',
      () => mockGet.mockRejectedValue(new Error('timeout')),
    ],
    [
      'no token can be minted',
      () =>
        (getGuestGcipIdToken as jest.Mock).mockRejectedValue(
          new Error('no service account'),
        ),
    ],
  ])('falls back to the in-code defaults when %s', async (_, arrange) => {
    arrange();

    expect(await getDefaultUserFeatureFlags()).toEqual(defaultUserFeatureFlags);
    expect(consoleError).toHaveBeenCalled();
  });

  describe('deadline', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('falls back when minting the guest token hangs', async () => {
      (getGuestGcipIdToken as jest.Mock).mockReturnValue(new Promise(() => {}));

      const result = getDefaultUserFeatureFlags();
      await jest.advanceTimersByTimeAsync(5000);

      expect(await result).toEqual(defaultUserFeatureFlags);
      expect(mockGet).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalled();
    });

    it('aborts the request on the same deadline as the token', async () => {
      let tokenResolved: (token: string) => void = () => {};
      (getGuestGcipIdToken as jest.Mock).mockReturnValue(
        new Promise((resolve) => {
          tokenResolved = resolve;
        }),
      );
      mockGet.mockImplementation(
        async (_path: string, { signal }: { signal: AbortSignal }) =>
          await new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              reject(new Error('aborted'));
            });
          }),
      );

      const result = getDefaultUserFeatureFlags();
      await jest.advanceTimersByTimeAsync(4000);
      tokenResolved('guest-token');
      await jest.advanceTimersByTimeAsync(1000);

      expect(await result).toEqual(defaultUserFeatureFlags);
      expect(mockGet).toHaveBeenCalledTimes(1);
    });
  });

  it.each([
    ['NEXT_PUBLIC_API_MOCKING', 'enabled'],
    ['LOCAL_DEV_NO_ADMIN', '1'],
  ])('skips the API when %s is set', async (key, value) => {
    (getEnvConfig as jest.Mock).mockImplementation((name: string) =>
      name === key ? value : '',
    );

    expect(await getDefaultUserFeatureFlags()).toEqual(defaultUserFeatureFlags);
    expect(getGuestGcipIdToken).not.toHaveBeenCalled();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('keeps the Seal of Reliability off in code', () => {
    expect(defaultUserFeatureFlags.isSealEnabled).toBe(false);
    expect(defaultUserFeatureFlags.isSealFilterEnabled).toBe(false);
  });
});
