'use client';

import { type ReactElement, type ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Box, Container, Skeleton, Typography } from '@mui/material';
import { useTranslations } from 'next-intl';
import { useUserFeatureFlags } from '../../hooks/useUserFeatureFlags';
import { ProtectedPageWrapper } from '../../components/ProtectedPageWrapper';
import { ReduxGateWrapper } from '../../components/ReduxGateWrapper';
import { AccountSectionContainer } from '../account/AccountSectionContainer';

interface Props {
  children: ReactNode;
}

/**
 * Entitlement gate for the Garage pages. `isGarageEnabled` is a per-user flag
 * resolved on the client only (see docs/user-feature-flags.md). This is a UX
 * gate: the Garage API enforces the same flag on every call.
 */
function GarageLayoutContent({ children }: Props): ReactElement {
  const t = useTranslations('garage');
  const {
    flags: { isGarageEnabled },
    isResolved,
  } = useUserFeatureFlags();

  // Pending is not the same as not-entitled: until the flags resolve the
  // value is a placeholder, so render the loading state rather than a 404.
  if (isResolved && !isGarageEnabled) {
    notFound();
  }

  return (
    <Container component='main' maxWidth='xl' sx={{ mx: 'auto' }}>
      <Typography
        component='h1'
        variant='h4'
        color='primary'
        sx={{ fontWeight: 'bold' }}
      >
        {t('title')}
      </Typography>
      <Box sx={{ mt: 2 }}>
        {isResolved ? (
          children
        ) : (
          <AccountSectionContainer loading>
            <Skeleton variant='text' width='70%' />
            <Skeleton variant='rounded' height={160} sx={{ mt: 2 }} />
          </AccountSectionContainer>
        )}
      </Box>
    </Container>
  );
}

export default function GarageLayout({ children }: Props): ReactElement {
  return (
    <ReduxGateWrapper>
      <ProtectedPageWrapper>
        <GarageLayoutContent>{children}</GarageLayoutContent>
      </ProtectedPageWrapper>
    </ReduxGateWrapper>
  );
}
