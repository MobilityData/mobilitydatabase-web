'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import useSWR from 'swr';
import { useTranslations } from 'next-intl';
import { Alert, Box, Button, Skeleton, Typography } from '@mui/material';
import { ArrowBack } from '@mui/icons-material';
import { Link as LocaleLink } from '../../../i18n/navigation';
import { useAuthSession } from '../../components/AuthSessionProvider';
import { AccountSectionContainer } from '../account/AccountSectionContainer';
import {
  GARAGE_DATASET_SWR_KEY,
  getUserDataset,
} from '../../services/garage-service';
import { GARAGE_TARGET } from '../../constants/Navigation';
import { datasetBaseUrl, datasetRefreshInterval } from './lib/garageDatasets';

const GarageViewer = dynamic(
  async () => await import('./components/GarageViewer'),
  {
    ssr: false,
    loading: () => <Skeleton variant='rounded' height='75vh' />,
  },
);

export default function GarageDatasetBrowser({
  datasetId,
}: {
  datasetId: string;
}): React.ReactElement {
  const t = useTranslations('garage');
  const { isAuthenticated, uid } = useAuthSession();
  const datasetPath = `${GARAGE_TARGET}/${encodeURIComponent(datasetId)}`;

  const {
    data: dataset,
    error: loadError,
    isLoading,
  } = useSWR(
    isAuthenticated && uid != null
      ? [GARAGE_DATASET_SWR_KEY, uid, datasetId]
      : null,
    async ([, , id]: [string, string, string]) => await getUserDataset(id),
    { refreshInterval: datasetRefreshInterval },
  );

  const backButton = (
    <Button
      component={LocaleLink}
      href={datasetPath}
      startIcon={<ArrowBack />}
      sx={{ mb: 2 }}
    >
      {t('browse.back')}
    </Button>
  );

  const files = dataset?.status === 'ready' ? dataset.files : undefined;

  if (dataset == null || files == null) {
    let message: React.ReactNode = (
      <>
        <Skeleton variant='text' width='40%' height={40} />
        <Skeleton variant='rounded' height={240} sx={{ mt: 2 }} />
      </>
    );
    if (loadError !== undefined) {
      message = <Alert severity='error'>{t('detail.loadError')}</Alert>;
    } else if (dataset === null) {
      message = <Alert severity='warning'>{t('detail.notFound')}</Alert>;
    } else if (dataset !== undefined) {
      message = <Alert severity='info'>{t('browse.notReady')}</Alert>;
    }
    return (
      <Box>
        {backButton}
        <AccountSectionContainer loading={isLoading}>
          {message}
        </AccountSectionContainer>
      </Box>
    );
  }

  return (
    <Box>
      {backButton}
      <Typography
        variant='sectionTitle'
        component='h2'
        gutterBottom
        sx={{ overflowWrap: 'anywhere' }}
      >
        {dataset.filename}
      </Typography>
      <GarageViewer
        baseUrl={datasetBaseUrl(files.manifest_url)}
        name={dataset.filename}
      />
    </Box>
  );
}
