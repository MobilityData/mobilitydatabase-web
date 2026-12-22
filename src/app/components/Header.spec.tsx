import * as React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import Header from './Header';
import { theme } from '../Theme';
import { defaultRemoteConfigValues } from '../interface/RemoteConfig';
import { defaultUserFeatureFlags } from '../interface/UserFeatureFlags';

jest.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('next/link', () => {
  const MockLink = React.forwardRef<
    HTMLAnchorElement,
    React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }
  >(function MockLink({ href, children, onClick, ...rest }, ref) {
    return (
      <a
        ref={ref}
        href={href}
        {...rest}
        onClick={(e) => {
          e.preventDefault();
          onClick?.(e);
        }}
      >
        {children}
      </a>
    );
  });
  return { __esModule: true, default: MockLink };
});

// The Feeds dropdown links through the locale-aware Link; reuse the plain one.
jest.mock('../../i18n/navigation', () => ({
  Link: (jest.requireMock('next/link') as { default: unknown }).default,
}));

jest.mock('./AuthSessionProvider', () => ({
  useAuthSession: () => ({
    email: 'rider@example.com',
    isAuthenticated: true,
    displayName: 'Rider',
  }),
}));

// One object for every render: Header rebuilds its nav items when config changes.
const mockRemoteConfig = {
  config: {
    ...defaultRemoteConfigValues,
    gtfsFeatureTracker: true,
    isNotificationsEnabled: true,
  },
};

jest.mock('../context/RemoteConfigProvider', () => ({
  useRemoteConfig: () => mockRemoteConfig,
}));

const mockUserFeatureFlags = {
  flags: { ...defaultUserFeatureFlags, isGbfsValidatorEnabled: true },
  isResolved: true,
};

// Mocked so the spec doesn't load the real Firebase client.
jest.mock('../hooks/useUserFeatureFlags', () => ({
  useUserFeatureFlags: () => mockUserFeatureFlags,
}));

jest.mock('./HeaderSearchBar', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('./LogoutConfirmModal', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('./HeaderMobileDrawer', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('./ThemeToggle', () => ({
  __esModule: true,
  default: () => null,
}));

// Await the render so the lazily loaded drawer and logout modal settle inside act.
async function renderHeader(): Promise<void> {
  await act(async () => {
    render(
      <ThemeProvider theme={theme}>
        <Header />
      </ThemeProvider>,
    );
  });
}

describe('Header dropdown menus', () => {
  it('closes the Tools menu when one of its items is clicked', async () => {
    await renderHeader();
    const toolsButton = screen.getByRole('button', { name: 'tools' });
    fireEvent.mouseEnter(toolsButton.parentElement as HTMLElement);
    expect(toolsButton).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(
      screen.getByRole('menuitem', { name: 'gtfsFeatureTracker' }),
    );

    expect(toolsButton).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes the Tools menu when the GBFS validator item is clicked', async () => {
    await renderHeader();
    const toolsButton = screen.getByRole('button', { name: 'tools' });
    fireEvent.mouseEnter(toolsButton.parentElement as HTMLElement);

    fireEvent.click(screen.getByRole('menuitem', { name: 'gbfsValidator' }));

    expect(toolsButton).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes the Feeds menu when one of its items is clicked', async () => {
    await renderHeader();
    const feedsButton = screen.getByRole('link', { name: 'Feeds' });
    fireEvent.mouseEnter(feedsButton.parentElement as HTMLElement);
    expect(feedsButton).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('menuitem', { name: 'locations' }));

    expect(feedsButton).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes the account menu when one of its items is clicked', async () => {
    await renderHeader();
    const accountButton = screen.getByRole('button', { name: 'accountMenu' });
    fireEvent.mouseEnter(accountButton.parentElement as HTMLElement);
    expect(accountButton).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('menuitem', { name: 'Notifications' }));

    expect(accountButton).toHaveAttribute('aria-expanded', 'false');
  });
});
