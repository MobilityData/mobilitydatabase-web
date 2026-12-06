'use client';

import * as React from 'react';
import { Chip } from '@mui/material';
import { useTranslations } from 'next-intl';
import type { UserDataset } from '../../../../services/garage-service';
import { DATASET_STATUS_DISPLAY } from '../lib/garageDatasets';

export default function DatasetStatusChip({
  dataset,
}: {
  dataset: Pick<UserDataset, 'status' | 'progress'>;
}): React.ReactElement {
  const t = useTranslations('account.garage.status');
  const { labelKey, color } = DATASET_STATUS_DISPLAY[dataset.status];
  const label =
    dataset.status === 'running' && dataset.progress != null
      ? `${t(labelKey)} ${dataset.progress}%`
      : t(labelKey);
  return (
    <Chip
      label={label}
      color={color}
      size='small'
      variant='outlined'
      data-testid='garageDatasetStatus'
    />
  );
}
