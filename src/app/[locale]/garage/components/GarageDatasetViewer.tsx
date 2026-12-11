'use client';

import * as React from 'react';
import { Box } from '@mui/material';
import { useTranslations } from 'next-intl';
import { type Viewer } from 'gtfs-garage-web';
import { type DatasetProvider, mountDataset } from 'gtfs-garage-web/dataset';
import { mapPart } from 'gtfs-garage-web/map';
import { ParquetSource } from 'gtfs-garage-web/parquet';
import 'gtfs-garage-web/style.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useTheme } from '../../../context/ThemeProvider';
import { useUserFeatureFlags } from '../../../hooks/useUserFeatureFlags';
import {
  convertGtfsDatasetToParquet,
  getGtfsDatasetParquet,
  getGtfsDatasetReportUrl,
  getUserDataset,
} from '../../../services/garage-service';
import {
  catalogDatasetState,
  type UserDatasetMessages,
  userDatasetState,
} from '../lib/datasetState';
import { garageQualityOptions } from '../lib/qualityOptions';

export type GarageDatasetKind = 'user' | 'catalog';

interface GarageDatasetViewerProps {
  /** A Garage upload, or a catalog GTFS dataset converted on demand. */
  kind: GarageDatasetKind;
  /** The Garage dataset ID, or the catalog dataset's stable ID. */
  datasetId: string;
  /** Named in the viewer's waiting line. */
  description: string;
}

function datasetProvider(
  kind: GarageDatasetKind,
  datasetId: string,
  messages: UserDatasetMessages,
  openSource: (baseUrl: string) => ParquetSource,
): DatasetProvider {
  if (kind === 'catalog') {
    return {
      status: async (signal) =>
        catalogDatasetState(
          await getGtfsDatasetParquet(datasetId, signal),
          messages.notFound,
          openSource,
        ),
      prepare: async (signal) => {
        await convertGtfsDatasetToParquet(datasetId, signal);
      },
    };
  }
  return {
    status: async () =>
      userDatasetState(await getUserDataset(datasetId), messages, openSource),
  };
}

/**
 * The GTFS Garage viewer over a dataset that may still be converting: it shows
 * the conversion's progress in its own design and opens the dataset once it is
 * ready. Client-only: it needs a worker and the DOM.
 */
export default function GarageDatasetViewer({
  kind,
  datasetId,
  description,
}: GarageDatasetViewerProps): React.ReactElement {
  const t = useTranslations('garage.viewer');
  const container = React.useRef<HTMLDivElement>(null);
  const notFound = t('notFound');
  const failed = t('failed');
  const uploadMissing = t('uploadMissing');
  const {
    flags: { isGarageQualityEnabled },
  } = useUserFeatureFlags();
  const { mode } = useTheme();
  // Read at mount only: a later toggle goes through `setTheme` below, so the
  // viewer keeps its state instead of mounting again.
  const modeAtMount = React.useRef(mode);
  modeAtMount.current = mode;
  const viewerRef = React.useRef<Viewer | undefined>(undefined);

  React.useEffect(() => {
    const host = container.current;
    if (host == null) {
      return;
    }
    // `mountDataset` clears its root on destroy. Under StrictMode the
    // discarded first run would wipe a shared root, so each run gets its own
    // element and closes its own sources: `destroy` does not close them.
    const root = document.createElement('div');
    root.style.height = '100%';
    host.appendChild(root);
    const sources: ParquetSource[] = [];
    let viewer: Viewer | undefined;
    let cancelled = false;

    mountDataset(root, {
      description,
      map: mapPart,
      theme: { mode: modeAtMount.current },
      quality: garageQualityOptions(
        kind,
        isGarageQualityEnabled,
        async () => await getGtfsDatasetReportUrl(datasetId),
      ),
      dataset: datasetProvider(
        kind,
        datasetId,
        { notFound, failed, uploadMissing },
        (baseUrl) => {
          const source = new ParquetSource({ baseUrl, name: description });
          sources.push(source);
          return source;
        },
      ),
    }).then(
      (mounted) => {
        if (cancelled) {
          mounted.destroy();
        } else {
          viewer = mounted;
          viewerRef.current = mounted;
          mounted.setTheme({ mode: modeAtMount.current });
        }
      },
      (error: unknown) => {
        console.error('GTFS Garage failed to mount:', error);
      },
    );

    return () => {
      cancelled = true;
      viewer?.destroy();
      if (viewerRef.current === viewer) {
        viewerRef.current = undefined;
      }
      root.remove();
      sources.forEach((source) => {
        void source.close();
      });
    };
  }, [
    kind,
    datasetId,
    description,
    notFound,
    failed,
    uploadMissing,
    isGarageQualityEnabled,
  ]);

  React.useEffect(() => {
    viewerRef.current?.setTheme({ mode });
  }, [mode]);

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
