import type { UserDataset } from '../../../services/garage-service';
import {
  datasetBaseUrl,
  DATASET_POLL_INTERVAL_MS,
  DATASETS_POLL_INTERVAL_MS,
  datasetRefreshInterval,
  datasetsRefreshInterval,
  formatFileSize,
  isDatasetInProgress,
  UPLOAD_WINDOW_MS,
  uploadErrorKey,
  validateDatasetFile,
} from './garageDatasets';

const dataset = (status: UserDataset['status']): UserDataset => ({
  id: 'dataset-1',
  filename: 'feed.zip',
  status,
  size_bytes: 1024,
  created_at: '2026-12-01T10:00:00Z',
});

describe('isDatasetInProgress', () => {
  const created = new Date('2026-12-01T10:00:00Z').getTime();

  it('is true while converting', () => {
    expect(isDatasetInProgress(dataset('running'), created)).toBe(true);
  });

  it('is true while the upload can still arrive', () => {
    expect(
      isDatasetInProgress(
        dataset('pending_upload'),
        created + UPLOAD_WINDOW_MS - 1,
      ),
    ).toBe(true);
  });

  it('is false for an upload whose URL has expired', () => {
    expect(
      isDatasetInProgress(
        dataset('pending_upload'),
        created + UPLOAD_WINDOW_MS,
      ),
    ).toBe(false);
  });

  it('is false once the dataset settles', () => {
    expect(isDatasetInProgress(dataset('ready'), created)).toBe(false);
    expect(isDatasetInProgress(dataset('failed'), created)).toBe(false);
  });
});

describe('datasetRefreshInterval', () => {
  it('polls a dataset in progress', () => {
    expect(datasetRefreshInterval(dataset('running'))).toBe(
      DATASET_POLL_INTERVAL_MS,
    );
  });

  it('stops polling a settled, missing or unloaded dataset', () => {
    expect(datasetRefreshInterval(dataset('ready'))).toBe(0);
    expect(datasetRefreshInterval(null)).toBe(0);
    expect(datasetRefreshInterval(undefined)).toBe(0);
  });
});

describe('datasetsRefreshInterval', () => {
  it('polls while any dataset is in progress', () => {
    expect(
      datasetsRefreshInterval([dataset('ready'), dataset('running')]),
    ).toBe(DATASETS_POLL_INTERVAL_MS);
  });

  it('stops polling when every dataset has settled', () => {
    expect(datasetsRefreshInterval([dataset('ready'), dataset('failed')])).toBe(
      0,
    );
    expect(datasetsRefreshInterval([])).toBe(0);
    expect(datasetsRefreshInterval(undefined)).toBe(0);
  });
});

describe('formatFileSize', () => {
  it('formats bytes without decimals', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
  });

  it('uses the largest unit that keeps the value at or above 1', () => {
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(10 * 1024 * 1024)).toBe('10.0 MB');
    expect(formatFileSize(250 * 1024 * 1024)).toBe('250 MB');
    expect(formatFileSize(3 * 1024 ** 3)).toBe('3.0 GB');
  });
});

describe('validateDatasetFile', () => {
  it('accepts a non-empty zip file, whatever the extension case', () => {
    expect(validateDatasetFile({ name: 'feed.zip', size: 10 })).toBeNull();
    expect(validateDatasetFile({ name: 'FEED.ZIP', size: 10 })).toBeNull();
  });

  it('rejects other files', () => {
    expect(validateDatasetFile({ name: 'stops.txt', size: 10 })).toBe('notZip');
  });

  it('rejects an empty file', () => {
    expect(validateDatasetFile({ name: 'feed.zip', size: 0 })).toBe('empty');
  });

  it('rejects a name longer than the API accepts', () => {
    expect(
      validateDatasetFile({ name: `${'a'.repeat(197)}.zip`, size: 10 }),
    ).toBe('nameTooLong');
  });
});

describe('uploadErrorKey', () => {
  it('reports a file the API refuses as too large', () => {
    expect(uploadErrorKey(413, 'create')).toBe('tooLarge');
  });

  it('reports a user without access', () => {
    expect(uploadErrorKey(403, 'create')).toBe('forbidden');
  });

  it('falls back to the step that failed', () => {
    expect(uploadErrorKey(500, 'create')).toBe('createFailed');
    expect(uploadErrorKey(undefined, 'upload')).toBe('uploadFailed');
  });
});

describe('datasetBaseUrl', () => {
  it('drops the manifest file name', () => {
    expect(
      datasetBaseUrl(
        'https://storage.googleapis.com/outputs/u1/tasks/t1/manifest.json',
      ),
    ).toBe('https://storage.googleapis.com/outputs/u1/tasks/t1');
  });
});
