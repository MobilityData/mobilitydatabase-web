'use client';

import * as React from 'react';
import { Chip } from '@mui/material';
import { useTranslations } from 'next-intl';
import type { UserDatasetValidation } from '../../../services/garage-service';
import { VALIDATION_STATUS_DISPLAY } from '../lib/garageDatasets';

export default function ValidationStatusChip({
  validation,
}: {
  validation: Pick<UserDatasetValidation, 'status'>;
}): React.ReactElement {
  const t = useTranslations('garage.validation.status');
  const { labelKey, color } = VALIDATION_STATUS_DISPLAY[validation.status];
  return (
    <Chip
      label={t(labelKey)}
      color={color}
      size='small'
      variant='outlined'
      data-testid='garageValidationStatus'
    />
  );
}
