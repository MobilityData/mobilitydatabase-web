import type { DatasetState } from 'gtfs-garage-web/dataset';
import type { LoadProgress, ViewerSource } from 'gtfs-garage-web';
import type {
  GtfsDatasetParquet,
  UserDataset,
} from '../../../services/garage-service';
import { datasetBaseUrl, isDatasetInProgress } from './garageDatasets';

const LOAD_PHASES: ReadonlyArray<LoadProgress['phase']> = [
  'start',
  'download',
  'upload',
  'extract',
  'convert',
  'summarise',
  'done',
];

/**
 * The viewer's state for a catalog dataset's conversion. `parquet` is null
 * when the dataset does not exist; `openSource` reads a ready dataset.
 */
export function catalogDatasetState(
  parquet: GtfsDatasetParquet | null,
  notFoundMessage: string,
  openSource: (baseUrl: string) => ViewerSource,
): DatasetState {
  if (parquet == null) {
    return { state: 'failed', message: notFoundMessage };
  }
  switch (parquet.status) {
    case 'ready':
      // A ready conversion always records where its files are; without it
      // there is nothing to open, so ask for a new one.
      return parquet.base_url != null && parquet.base_url.length > 0
        ? { state: 'ready', source: openSource(parquet.base_url) }
        : { state: 'absent' };
    case 'failed':
      return { state: 'failed', message: parquet.message ?? '' };
    case 'preparing': {
      const phase = LOAD_PHASES.find((known) => known === parquet.phase);
      return phase === undefined
        ? { state: 'preparing' }
        : {
            state: 'preparing',
            progress: {
              phase,
              done: parquet.done ?? 0,
              total: parquet.total ?? 0,
              detail: parquet.detail ?? '',
              running: true,
            },
          };
    }
    default:
      return { state: 'absent' };
  }
}

/** What the viewer says about a user dataset that cannot be opened. */
export interface UserDatasetMessages {
  notFound: string;
  failed: string;
  uploadMissing: string;
}

/**
 * The viewer's state for one of the user's Garage datasets. `dataset` is null
 * when it does not exist or has expired. The conversion starts on its own once
 * the upload arrives, so there is nothing for the viewer to ask for.
 */
export function userDatasetState(
  dataset: UserDataset | null,
  messages: UserDatasetMessages,
  openSource: (baseUrl: string) => ViewerSource,
  now: number = Date.now(),
): DatasetState {
  if (dataset == null) {
    return { state: 'failed', message: messages.notFound };
  }
  switch (dataset.status) {
    case 'ready':
      return dataset.files != null
        ? {
            state: 'ready',
            source: openSource(datasetBaseUrl(dataset.files.manifest_url)),
          }
        : { state: 'failed', message: messages.failed };
    case 'failed':
      return { state: 'failed', message: dataset.error ?? messages.failed };
    case 'running': {
      const phase = LOAD_PHASES.find((known) => known === dataset.phase);
      return phase === undefined
        ? { state: 'preparing' }
        : {
            state: 'preparing',
            progress: { phase, done: 0, total: 0, detail: '', running: true },
          };
    }
    default:
      return isDatasetInProgress(dataset, now)
        ? { state: 'preparing' }
        : { state: 'failed', message: messages.uploadMissing };
  }
}
