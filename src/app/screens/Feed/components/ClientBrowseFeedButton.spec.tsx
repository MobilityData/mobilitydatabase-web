import * as React from 'react';
import { render, screen } from '@testing-library/react';
import ClientBrowseFeedButton from './ClientBrowseFeedButton';

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

jest.mock('../../../../i18n/navigation', () => ({
  Link: React.forwardRef<
    HTMLAnchorElement,
    React.PropsWithChildren<{ href: string }>
  >(function Link({ children, href, ...rest }, ref) {
    return (
      <a ref={ref} href={href} {...rest}>
        {children}
      </a>
    );
  }),
}));

const mockAuth = { isAuthenticated: true };
jest.mock('../../../components/AuthSessionProvider', () => ({
  useAuthSession: () => mockAuth,
}));

const mockFlags = { isResolved: true, isGarageEnabled: true };
jest.mock('../../../hooks/useUserFeatureFlags', () => ({
  useUserFeatureFlags: () => ({
    flags: { isGarageEnabled: mockFlags.isGarageEnabled },
    isResolved: mockFlags.isResolved,
  }),
}));

function renderButton(): void {
  render(<ClientBrowseFeedButton feedId='mdb-1' datasetId='mdb-1-2026' />);
}

describe('ClientBrowseFeedButton', () => {
  beforeEach(() => {
    mockAuth.isAuthenticated = true;
    mockFlags.isResolved = true;
    mockFlags.isGarageEnabled = true;
  });

  it('links a signed-in user with the Garage to the dataset viewer', () => {
    renderButton();
    expect(screen.getByRole('link', { name: 'browseFeed' })).toHaveAttribute(
      'href',
      '/garage/feeds/mdb-1/mdb-1-2026',
    );
  });

  it('is hidden from guests and signed-out visitors, even with the flag on', () => {
    mockAuth.isAuthenticated = false;
    renderButton();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('is hidden until the flags resolve', () => {
    mockFlags.isResolved = false;
    renderButton();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('is hidden without the Garage flag', () => {
    mockFlags.isGarageEnabled = false;
    renderButton();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
