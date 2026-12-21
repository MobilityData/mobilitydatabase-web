import { act, renderHook } from '@testing-library/react';
import { type ReactElement, type ReactNode } from 'react';
import {
  AuthTypeEnum,
  GbfsAuthProvider,
  useGbfsAuth,
} from './GbfsAuthProvider';

let mockFeedUrl: string | null = null;
jest.mock('next/navigation', () => ({
  useSearchParams: () => ({
    get: (key: string) => (key === 'AutoDiscoveryUrl' ? mockFeedUrl : null),
  }),
}));

const FEED_A = 'https://a.example.com/gbfs.json';
const FEED_B = 'https://b.example.com/gbfs.json';
const FEED_C = 'https://c.example.com/gbfs.json';
const bearer = (token: string): { authType: AuthTypeEnum; token: string } => ({
  authType: AuthTypeEnum.BEARER,
  token,
});

const wrapper = ({ children }: { children: ReactNode }): ReactElement => (
  <GbfsAuthProvider>{children}</GbfsAuthProvider>
);

describe('useGbfsAuth', () => {
  beforeEach(() => {
    mockFeedUrl = FEED_A;
  });

  it("gives a page only its own feed's credentials", () => {
    const { result, rerender } = renderHook(() => useGbfsAuth(), { wrapper });
    const authA = bearer('for-a');
    act(() => {
      result.current.setAuth(FEED_A, authA);
    });
    expect(result.current.auth).toBe(authA);

    // Credentials for the next feed, set while this page still shows A.
    act(() => {
      result.current.setAuth(FEED_B, bearer('for-b'));
    });
    expect(result.current.auth).toBe(authA);

    mockFeedUrl = FEED_B;
    rerender();
    expect(result.current.auth).toEqual(bearer('for-b'));
  });

  it('has no credentials for a feed none were entered for', () => {
    const { result } = renderHook(() => useGbfsAuth(), { wrapper });
    act(() => {
      result.current.setAuth(FEED_B, bearer('for-b'));
    });
    expect(result.current.auth).toBeUndefined();
  });

  it('keeps the last two feeds and forgets everything on clear', () => {
    const { result, rerender } = renderHook(() => useGbfsAuth(), { wrapper });
    act(() => {
      result.current.setAuth(FEED_A, bearer('for-a'));
      result.current.setAuth(FEED_B, bearer('for-b'));
      result.current.setAuth(FEED_C, bearer('for-c'));
    });
    expect(result.current.auth).toBeUndefined();

    mockFeedUrl = FEED_B;
    rerender();
    expect(result.current.auth).toEqual(bearer('for-b'));

    act(() => {
      result.current.clearAuth();
    });
    expect(result.current.auth).toBeUndefined();
  });
});
