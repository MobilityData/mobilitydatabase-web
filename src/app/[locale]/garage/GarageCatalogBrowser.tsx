'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { Box, Button, Skeleton, Typography } from '@mui/material';
import { ArrowBack } from '@mui/icons-material';
import { Link as LocaleLink } from '../../../i18n/navigation';
import { WarningContentBox } from '../../components/WarningContentBox';
import { type GarageTiles } from './lib/catalogPmtiles';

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
  tiles,
}: {
  feedId: string;
  datasetId: string;
  /** The feed's main provider, as the feed page titles it. */
  provider?: string;
  /** The catalog tiles the map is drawn from, if the feed has any. */
  tiles?: GarageTiles;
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
      {tiles != undefined && tiles.tilesDatasetId !== datasetId && (
        <WarningContentBox>
          {t('viewer.otherDatasetTiles', { datasetId: tiles.tilesDatasetId })}{' '}
          <LocaleLink
            href={`/garage/feeds/${encodeURIComponent(
              feedId,
            )}/${encodeURIComponent(tiles.tilesDatasetId)}`}
          >
            {t('viewer.openTilesDataset')}
          </LocaleLink>
        </WarningContentBox>
      )}
      <GarageDatasetViewer
        kind='catalog'
        datasetId={datasetId}
        description={title}
        pmtiles={tiles?.pmtiles}
      />
    </Box>
  );
}
