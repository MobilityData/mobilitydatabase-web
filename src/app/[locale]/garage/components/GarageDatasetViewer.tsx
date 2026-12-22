'use client';

import * as React from 'react';
import { Box } from '@mui/material';
import { useTranslations } from 'next-intl';
import { type NetworkTiles, type Viewer } from 'gtfs-garage-web';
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
  type UserDataset,
  validateUserDataset,
} from '../../../services/garage-service';
import {
  catalogDatasetState,
  type UserDatasetMessages,
  userDatasetState,
} from '../lib/datasetState';
import { DATASET_POLL_INTERVAL_MS } from '../lib/garageDatasets';
import { garageQualityOptions } from '../lib/qualityOptions';
import { useGaragePreferences } from '../lib/useGaragePreferences';
import {
  type UserValidationMessages,
  userValidationPort,
} from '../lib/validationPort';

export type GarageDatasetKind = 'user' | 'catalog';

interface GarageDatasetViewerProps {
  /** A Garage upload, or a catalog GTFS dataset converted on demand. */
  kind: GarageDatasetKind;
  /** The Garage dataset ID, or the catalog dataset's stable ID. */
  datasetId: string;
  /** Named in the viewer's waiting line. */
  description: string;
  /**
   * The catalog PMTiles to draw the map from: the feed's visualization
   * dataset's, which may be another dataset of the feed.
   * Omitted, the map is drawn from the dataset's own data.
   */
  pmtiles?: NetworkTiles;
  /**
   * Each state the viewer polls for a user dataset, so the page can show it
   * without polling the same dataset itself.
   */
  onUserDataset?: (dataset: UserDataset | null) => void;
}

function datasetProvider(
  kind: GarageDatasetKind,
  datasetId: string,
  messages: UserDatasetMessages,
  openSource: (baseUrl: string) => ParquetSource,
  onUserDataset: (dataset: UserDataset | null) => void,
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
    status: async () => {
      const dataset = await getUserDataset(datasetId);
      onUserDataset(dataset);
      return userDatasetState(dataset, messages, openSource);
    },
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
  pmtiles,
  onUserDataset,
}: GarageDatasetViewerProps): React.ReactElement {
  const t = useTranslations('garage.viewer');
  const tValidation = useTranslations('garage.validation');
  const validationMessages: UserValidationMessages = React.useMemo(
    () => ({
      queued: tValidation('queued'),
      validating: tValidation('validating'),
      notAvailable: tValidation('notAvailable'),
      failed: tValidation('failed'),
      latestVersion: tValidation('latestVersion'),
    }),
    [tValidation],
  );
  const container = React.useRef<HTMLDivElement>(null);
  const notFound = t('notFound');
  const failed = t('failed');
  const uploadMissing = t('uploadMissing');
  const {
    flags: { isGarageQualityEnabled },
  } = useUserFeatureFlags();
  const { canValidate, isLoaded: preferencesLoaded } = useGaragePreferences();
  // A user's dataset waits for the preferences, so the viewer mounts once,
  // with or without validation.
  const waitForPreferences = kind === 'user' && !preferencesLoaded;
  const { mode } = useTheme();
  // Read at mount only: a later toggle goes through `setTheme` below, so the
  // viewer keeps its state instead of mounting again.
  const modeAtMount = React.useRef(mode);
  modeAtMount.current = mode;
  const viewerRef = React.useRef<Viewer | undefined>(undefined);
  // Compared by value: a new object with the same URLs must not remount.
  const routesTiles = pmtiles?.routes;
  const stopsTiles = pmtiles?.stops;
  // A ref, so a new callback each render doesn't mount the viewer again.
  const onUserDatasetRef = React.useRef(onUserDataset);
  onUserDatasetRef.current = onUserDataset;

  React.useEffect(() => {
    const host = container.current;
    if (host == null || waitForPreferences) {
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
      pollMs: DATASET_POLL_INTERVAL_MS,
      map: mapPart,
      pmtiles:
        routesTiles != undefined && stopsTiles != undefined
          ? { routes: routesTiles, stops: stopsTiles }
          : undefined,
      theme: { mode: modeAtMount.current },
      quality: garageQualityOptions(
        kind,
        isGarageQualityEnabled,
        kind === 'catalog'
          ? async () => await getGtfsDatasetReportUrl(datasetId)
          : async () =>
              (await getUserDataset(datasetId))?.validation?.report_json_url ??
              null,
        fetch,
        kind === 'user' && canValidate
          ? userValidationPort({
              getDataset: async () => await getUserDataset(datasetId),
              validate: async () => await validateUserDataset(datasetId),
              available: async () => true,
              onDataset: (dataset) => {
                if (!cancelled) {
                  onUserDatasetRef.current?.(dataset);
                }
              },
              messages: validationMessages,
            })
          : undefined,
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
        (dataset) => {
          if (!cancelled) {
            onUserDatasetRef.current?.(dataset);
          }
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
    routesTiles,
    stopsTiles,
    notFound,
    failed,
    uploadMissing,
    isGarageQualityEnabled,
    validationMessages,
    waitForPreferences,
    canValidate,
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
