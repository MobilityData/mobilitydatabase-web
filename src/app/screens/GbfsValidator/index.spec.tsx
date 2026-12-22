import { fireEvent, render, screen } from '@testing-library/react';
import { useSearchParams } from 'next/navigation';
import GbfsValidator from '.';
import {
  AuthTypeEnum,
  GbfsAuthProvider,
  useGbfsAuth,
} from '../../context/GbfsAuthProvider';

jest.mock('next/navigation', () => ({ useSearchParams: jest.fn() }));

const AuthProbe = (): React.ReactElement => {
  const { auth } = useGbfsAuth();
  return <div data-testid='auth'>{auth?.authType ?? 'none'}</div>;
};

jest.mock('./GbfsValidatorLanding', () => ({
  __esModule: true,
  default: function LandingStub() {
    const { setAuth } = useGbfsAuth();
    return (
      <button
        onClick={() => {
          setAuth('https://feed.example/gbfs.json', {
            authType: AuthTypeEnum.BEARER,
            token: 'test-token',
          });
        }}
      >
        submit
      </button>
    );
  },
}));
jest.mock('./ValidationState', () => ({
  __esModule: true,
  default: () => <div>report</div>,
}));

const setQuery = (query: string): void => {
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams(query));
};

const tree = (): React.ReactElement => (
  <GbfsAuthProvider>
    <GbfsValidator />
    <AuthProbe />
  </GbfsAuthProvider>
);

describe('GbfsValidator credentials', () => {
  it('keeps the credentials submitted on the landing page', () => {
    setQuery('');
    const { rerender } = render(tree());
    fireEvent.click(screen.getByText('submit'));
    setQuery('AutoDiscoveryUrl=https://feed.example/gbfs.json');
    rerender(tree());
    expect(screen.getByText('report')).toBeTruthy();
    expect(screen.getByTestId('auth').textContent).toBe(AuthTypeEnum.BEARER);
  });

  it('clears the credentials when returning to the landing page', () => {
    setQuery('');
    const { rerender } = render(tree());
    fireEvent.click(screen.getByText('submit'));
    setQuery('AutoDiscoveryUrl=https://feed.example/gbfs.json');
    rerender(tree());

    setQuery('');
    rerender(tree());
    // Opening the same feed again must not bring them back.
    setQuery('AutoDiscoveryUrl=https://feed.example/gbfs.json');
    rerender(tree());
    expect(screen.getByTestId('auth').textContent).toBe('none');
  });
});
