'use client';

import { Box } from '@mui/material';
import React, { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import GbfsValidatorLanding from './GbfsValidatorLanding';
import ValidationState from './ValidationState';
import { useGbfsAuth } from '../../context/GbfsAuthProvider';

export default function GbfsValidator(): React.ReactElement {
  const { clearAuth } = useGbfsAuth();
  const searchParams = useSearchParams();
  const isInSearchState = searchParams.has('AutoDiscoveryUrl');

  useEffect(() => {
    if (!isInSearchState) {
      clearAuth();
    }
  }, [isInSearchState, clearAuth]);

  return (
    <Box>
      {isInSearchState ? <ValidationState /> : <GbfsValidatorLanding />}
    </Box>
  );
}
