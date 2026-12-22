import { act, renderHook } from '@testing-library/react';
import { useSearchParams } from 'next/navigation';
import {
  AuthTypeEnum,
  GbfsAuthProvider,
  useGbfsAuth,
} from '../../../context/GbfsAuthProvider';
import { useGbfsCacheScope, useGbfsFetchJson } from './useGbfsFetchJson';

jest.mock('next/navigation', () => ({ useSearchParams: jest.fn() }));
jest.mock('../../../services/session-service', () => ({
  ensureUserCookieSession: jest.fn(),
}));

const FEED_A = 'https://a.example/gbfs.json';
const FEED_B = 'https://b.example/gbfs.json';
const headersFor = (value: string): Array<{ key: string; value: string }> => [
  { key: 'X-API-Key', value },
];

const openFeed = (feedUrl: string): void => {
  (useSearchParams as jest.Mock).mockReturnValue(
    new URLSearchParams({ AutoDiscoveryUrl: feedUrl }),
  );
};

const setup = () =>
  renderHook(
    () => ({
      ...useGbfsAuth(),
      fetchJson: useGbfsFetchJson(),
      scope: useGbfsCacheScope(),
    }),
    { wrapper: GbfsAuthProvider },
  );

describe('credentials are bound to the feed they were entered for', () => {
  const fetchMock = global.fetch as jest.Mock;

  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => await Promise.resolve({}),
    });
    openFeed(FEED_A);
  });

  const submitB = (result: ReturnType<typeof setup>['result']): void => {
    act(() => {
      result.current.setAuth(FEED_B, {
        authType: AuthTypeEnum.CUSTOM_HEADERS,
        headers: headersFor('secret-b'),
      });
    });
  };

  const expectNoSecretSentTo = async (
    result: ReturnType<typeof setup>['result'],
    url: string,
  ): Promise<void> => {
    expect(result.current.auth).toBeUndefined();
    expect(result.current.scope).toBe('public');
    await result.current.fetchJson(url, new AbortController().signal);
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain('secret-b');
  };

  it('does not use them on the current report while navigating away', async () => {
    const { result } = setup();
    submitB(result);
    await expectNoSecretSentTo(result, FEED_A);
  });

  it('does not use them on the previous feed after Back', async () => {
    const { result, rerender } = setup();
    submitB(result);
    openFeed(FEED_B);
    rerender();
    expect(result.current.auth?.authType).toBe(AuthTypeEnum.CUSTOM_HEADERS);

    openFeed(FEED_A);
    rerender();
    await expectNoSecretSentTo(result, FEED_A);
  });

  it("sends them with the feed's files, even on another domain", async () => {
    const { result, rerender } = setup();
    submitB(result);
    openFeed(FEED_B);
    rerender();
    const file = 'https://files.example/station_status.json';
    await result.current.fetchJson(file, new AbortController().signal);

    const [url, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    expect(url).toBe('/api/gbfs-proxy');
    expect(JSON.parse(init.body)).toEqual({
      url: file,
      auth: { type: 'headers', headers: headersFor('secret-b') },
    });
  });
});
