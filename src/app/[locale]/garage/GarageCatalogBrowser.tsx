'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { Box, Button, Skeleton, Typography } from '@mui/material';
import { ArrowBack } from '@mui/icons-material';
import { Link as LocaleLink } from '../../../i18n/navigation';

const GarageDatasetViewer = dynamic(
  async () => await import('./components/GarageDatasetViewer'),
  {
    ssr: false,
    loading: () => <Skeleton variant='rounded' height='75vh' />,
  },
);

export default function GarageCatalogBrowser({
  feedId,
  datasetId,
}: {
  feedId: string;
  datasetId: string;
}): React.ReactElement {
  const t = useTranslations('garage');

  return (
    <Box>
      <Button
        component={LocaleLink}
        href={`/feeds/gtfs/${encodeURIComponent(feedId)}`}
        startIcon={<ArrowBack />}
        sx={{ mb: 2 }}
      >
        {t('viewer.backToFeed')}
      </Button>
      <Typography
        variant='sectionTitle'
        component='h2'
        gutterBottom
        sx={{ overflowWrap: 'anywhere' }}
      >
        {datasetId}
      </Typography>
      <GarageDatasetViewer
        kind='catalog'
        datasetId={datasetId}
        description={datasetId}
      />
    </Box>
  );
}
