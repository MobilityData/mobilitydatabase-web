import type {
  UserDataset,
  UserDatasetStatus,
  UserDatasetValidation,
  UserDatasetValidationStatus,
} from '../../../services/garage-service';

/** How often the viewer refreshes a dataset while it is being uploaded or converted. */
export const DATASET_POLL_INTERVAL_MS = 3000;

/** How often to refresh the dataset list while any of them is in progress. */
export const DATASETS_POLL_INTERVAL_MS = 5000;

/** Longest file name the API accepts. */
export const MAX_FILENAME_LENGTH = 200;

type ChipColor = 'default' | 'info' | 'success' | 'error';

/** Translation key (under `garage.status`) and chip color per status. */
export const DATASET_STATUS_DISPLAY: Record<
  UserDatasetStatus,
  { labelKey: string; color: ChipColor }
> = {
  pending_upload: { labelKey: 'pendingUpload', color: 'default' },
  running: { labelKey: 'running', color: 'info' },
  ready: { labelKey: 'ready', color: 'success' },
  failed: { labelKey: 'failed', color: 'error' },
};

/** Translation key (under `garage.validation.status`) and chip color per validation status. */
export const VALIDATION_STATUS_DISPLAY: Record<
  UserDatasetValidationStatus,
  { labelKey: string; color: ChipColor }
> = {
  pending: { labelKey: 'pending', color: 'default' },
  running: { labelKey: 'running', color: 'info' },
  completed: { labelKey: 'completed', color: 'success' },
  failed: { labelKey: 'failed', color: 'error' },
};

/**
 * How long a dataset can wait for its upload: the signed upload URL expires
 * after 15 minutes, and a dataset still waiting after that never moves on.
 */
export const UPLOAD_WINDOW_MS = 15 * 60 * 1000;

/** Whether the dataset can still change on its own: being converted, or waiting for an upload that can still arrive. */
export function isDatasetInProgress(
  dataset: Pick<UserDataset, 'status' | 'created_at'>,
  now: number = Date.now(),
): boolean {
  if (dataset.status === 'running') {
    return true;
  }
  return (
    dataset.status === 'pending_upload' &&
    now - new Date(dataset.created_at).getTime() < UPLOAD_WINDOW_MS
  );
}

/**
 * Whether the dataset's validation can still change on its own: waiting or
 * running. A validation waiting for an upload that can no longer arrive never
 * starts.
 */
export function isValidationInProgress(
  dataset: Pick<UserDataset, 'status' | 'created_at' | 'validation'>,
  now: number = Date.now(),
): boolean {
  const status = dataset.validation?.status;
  if (status !== 'pending' && status !== 'running') {
    return false;
  }
  return (
    dataset.status !== 'pending_upload' || isDatasetInProgress(dataset, now)
  );
}

/**
 * Whether the user can ask for the dataset's validation: never asked for, or
 * failed. A completed one keeps its report; one under way finishes on its own.
 */
export function canRequestValidation(
  validation: UserDatasetValidation | null | undefined,
): boolean {
  return validation == null || validation.status === 'failed';
}

/** SWR refresh interval for the dataset list: poll while any dataset or its validation is in progress. */
export function datasetsRefreshInterval(
  datasets: UserDataset[] | undefined,
): number {
  return datasets?.some(
    (dataset) =>
      isDatasetInProgress(dataset) || isValidationInProgress(dataset),
  ) === true
    ? DATASETS_POLL_INTERVAL_MS
    : 0;
}

/**
 * SWR refresh interval for an open dataset: poll while its validation is in
 * progress once it is converted. While it is converting, the viewer polls it.
 */
export function datasetRefreshInterval(
  dataset: UserDataset | null | undefined,
): number {
  return dataset != null &&
    !isDatasetInProgress(dataset) &&
    isValidationInProgress(dataset)
    ? DATASET_POLL_INTERVAL_MS
    : 0;
}

/** A size in bytes for display, in the largest unit that keeps it at or above 1. */
export function formatFileSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const digits = unitIndex === 0 || value >= 100 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unitIndex]}`;
}

export type FileValidationError = 'notZip' | 'empty' | 'nameTooLong';

/**
 * Why a file can't be uploaded to the Garage, or null if it can. The key is a
 * translation key under `garage.upload.errors`.
 */
export function validateDatasetFile(file: {
  name: string;
  size: number;
}): FileValidationError | null {
  if (!file.name.toLowerCase().endsWith('.zip')) {
    return 'notZip';
  }
  if (file.size === 0) {
    return 'empty';
  }
  if (file.name.length > MAX_FILENAME_LENGTH) {
    return 'nameTooLong';
  }
  return null;
}

export type UploadErrorKey =
  | 'tooLarge'
  | 'forbidden'
  | 'uploadFailed'
  | 'createFailed';

/**
 * Translation key (under `garage.upload.errors`) for a failed upload,
 * from the HTTP status of the call that failed and the step it failed at.
 */
export function uploadErrorKey(
  status: number | undefined,
  step: 'create' | 'upload',
): UploadErrorKey {
  if (status === 413) {
    return 'tooLarge';
  }
  if (status === 403) {
    return 'forbidden';
  }
  return step === 'create' ? 'createFailed' : 'uploadFailed';
}

/**
 * The folder a converted dataset's files live in, from its manifest URL. The
 * viewer reads `{folder}/manifest.json` and `{folder}/{table}.parquet`.
 */
export function datasetBaseUrl(manifestUrl: string): string {
  return manifestUrl.slice(0, manifestUrl.lastIndexOf('/'));
}
