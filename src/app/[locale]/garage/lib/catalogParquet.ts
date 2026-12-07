import type { DatasetState } from 'gtfs-garage-web/dataset';
import type { LoadProgress, ViewerSource } from 'gtfs-garage-web';
import type { GtfsDatasetParquet } from '../../../services/garage-service';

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
