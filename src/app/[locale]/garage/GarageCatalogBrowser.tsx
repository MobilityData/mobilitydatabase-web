'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { type NetworkTiles } from 'gtfs-garage-web';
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
  provider,
  pmtiles,
}: {
  feedId: string;
  datasetId: string;
  /** The feed's main provider, as the feed page titles it. */
  provider?: string;
  /** The catalog PMTiles built for this dataset, if any. */
  pmtiles?: NetworkTiles;
}): React.ReactElement {
  const t = useTranslations('garage');
  const title =
    provider != undefined && provider !== ''
      ? `${provider} - ${datasetId}`
      : datasetId;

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
        component='h1'
        variant='h5'
        color='primary'
        gutterBottom
        sx={{ fontWeight: 'bold', overflowWrap: 'anywhere' }}
      >
        {title}
      </Typography>
      <GarageDatasetViewer
        kind='catalog'
        datasetId={datasetId}
        description={title}
        pmtiles={pmtiles}
      />
    </Box>
  );
}
