'use client';

import * as React from 'react';
import { Box } from '@mui/material';
import { useTranslations } from 'next-intl';
import { type Viewer } from 'gtfs-garage-web';
import { mountDataset } from 'gtfs-garage-web/dataset';
import { mapPart } from 'gtfs-garage-web/map';
import { ParquetSource } from 'gtfs-garage-web/parquet';
import 'gtfs-garage-web/style.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  convertGtfsDatasetToParquet,
  getGtfsDatasetParquet,
} from '../../../services/garage-service';
import { catalogDatasetState } from '../lib/catalogParquet';

interface GarageCatalogViewerProps {
  /** The catalog GTFS dataset's stable ID. */
  datasetId: string;
}

/**
 * The GTFS Garage viewer over a catalog dataset. The dataset is converted to
 * Parquet on demand: the viewer asks for the conversion when there is none,
 * shows its progress, and opens the dataset once it is ready.
 */
export default function GarageCatalogViewer({
  datasetId,
}: GarageCatalogViewerProps): React.ReactElement {
  const t = useTranslations('garage');
  const container = React.useRef<HTMLDivElement>(null);
  const notFoundMessage = t('catalog.notFound');

  React.useEffect(() => {
    const host = container.current;
    if (host == null) {
      return;
    }
    // Each run gets its own element and closes its own sources: under
    // StrictMode the discarded first run would otherwise clear the second
    // run's markup (see GarageViewer).
    const root = document.createElement('div');
    root.style.height = '100%';
    host.appendChild(root);
    const sources: ParquetSource[] = [];
    let viewer: Viewer | undefined;
    let cancelled = false;

    mountDataset(root, {
      description: datasetId,
      map: mapPart,
      dataset: {
        status: async (signal) =>
          catalogDatasetState(
            await getGtfsDatasetParquet(datasetId, signal),
            notFoundMessage,
            (baseUrl) => {
              const source = new ParquetSource({ baseUrl, name: datasetId });
              sources.push(source);
              return source;
            },
          ),
        prepare: async (signal) => {
          await convertGtfsDatasetToParquet(datasetId, signal);
        },
      },
    }).then(
      (mounted) => {
        if (cancelled) {
          mounted.destroy();
        } else {
          viewer = mounted;
        }
      },
      (error: unknown) => {
        console.error('GTFS Garage failed to mount:', error);
      },
    );

    return () => {
      cancelled = true;
      viewer?.destroy();
      root.remove();
      sources.forEach((source) => {
        void source.close();
      });
    };
  }, [datasetId, notFoundMessage]);

  return (
    <Box
      ref={container}
      sx={{
        height: { xs: '70vh', md: '75vh' },
        borderRadius: 1,
        overflow: 'hidden',
        border: 1,
        borderColor: 'divider',
      }}
    />
  );
}
