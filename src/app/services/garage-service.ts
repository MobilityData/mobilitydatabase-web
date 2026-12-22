import createClient from 'openapi-fetch';
import type { components, paths } from './garage-api-types';
import { getDatasetGtfs } from './feeds';
import { getUserAccessToken } from './profile-service';

export type UserDataset = components['schemas']['UserDataset'];

export type UserDatasetStatus = components['schemas']['UserDatasetStatus'];

export type UserDatasetFile = components['schemas']['UserDatasetFile'];

export type SignedUpload = components['schemas']['SignedUpload'];

export type UploadUserDatasetResponse =
  components['schemas']['UploadUserDatasetResponse'];

export type GtfsDatasetParquet = components['schemas']['GtfsDatasetParquet'];

export type UserDatasetValidation =
  components['schemas']['UserDatasetValidation'];

export type UserDatasetValidationStatus =
  components['schemas']['UserDatasetValidationStatus'];

export type GaragePreferences = components['schemas']['GaragePreferences'];

/**
 * SWR cache key prefix for the current user's Garage datasets, followed by the
 * user's uid so another user signing in on the same tab never sees them.
 */
export const GARAGE_DATASETS_SWR_KEY = 'garage-datasets';

/** SWR cache key prefix for a single Garage dataset, followed by the uid and the dataset ID. */
export const GARAGE_DATASET_SWR_KEY = 'garage-dataset';

/** SWR cache key prefix for the current user's Garage preferences, followed by the uid. */
export const GARAGE_PREFERENCES_SWR_KEY = 'garage-preferences';

/** A failed Garage API call, with the HTTP status the API answered. */
export class GarageApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'GarageApiError';
    this.status = status;
  }
}

const garageClient = createClient<paths>({
  baseUrl: String(process.env.NEXT_PUBLIC_FEED_API_BASE_URL),
});

/**
 * The current user's token, set on each request: calls overlap (the dataset
 * list, a dataset and the viewer all poll), so a middleware added to and
 * removed from the shared client could leave one of them without it.
 */
const authHeaders = async (): Promise<{ Authorization: string }> => ({
  Authorization: `Bearer ${await getUserAccessToken()}`,
});

/**
 * Retrieve the current user's datasets, newest first. Expired datasets are
 * not returned.
 */
export const getUserDatasets = async (): Promise<UserDataset[]> => {
  const headers = await authHeaders();
  const { data, error, response } = await garageClient.GET(
    '/v1/garage/datasets',
    { headers },
  );
  if (error !== undefined) {
    throw new GarageApiError('Failed to retrieve datasets', response.status);
  }
  return data ?? [];
};

/**
 * Retrieve one of the current user's datasets. Resolves to null when it does
 * not exist, belongs to someone else, or has expired.
 */
export const getUserDataset = async (
  id: string,
): Promise<UserDataset | null> => {
  const headers = await authHeaders();
  const { data, error, response } = await garageClient.GET(
    '/v1/garage/datasets/{id}',
    {
      params: { path: { id } },
      headers,
    },
  );
  if (response.status === 404) {
    return null;
  }
  if (error !== undefined || data === undefined) {
    throw new GarageApiError('Failed to retrieve dataset', response.status);
  }
  return data;
};

/**
 * Create a dataset for a file and get the signed URL to upload it to. The
 * dataset stays `pending_upload` until `uploadDatasetFile` finishes. With
 * `validate` left out, the user's `auto_validate` preference decides whether
 * it is also validated.
 */
export const createUserDatasetUpload = async (
  filename: string,
  sizeBytes: number,
  validate?: boolean,
): Promise<UploadUserDatasetResponse> => {
  const headers = await authHeaders();
  const { data, error, response } = await garageClient.POST(
    '/v1/garage/datasets:upload',
    {
      body: { filename, size_bytes: sizeBytes, validate },
      headers,
    },
  );
  if (error !== undefined || data === undefined) {
    throw new GarageApiError('Failed to create dataset', response.status);
  }
  return data;
};

/**
 * Validate one of the current user's datasets with the GTFS validator, in the
 * background, and resolve to the dataset with its `validation`. Does nothing
 * when it is being validated, or already has a report from the current
 * validator version.
 */
export const validateUserDataset = async (id: string): Promise<UserDataset> => {
  const headers = await authHeaders();
  const { data, error, response } = await garageClient.POST(
    '/v1/garage/datasets/{id}:validate',
    {
      params: { path: { id } },
      headers,
    },
  );
  if (error !== undefined || data === undefined) {
    throw new GarageApiError('Failed to validate dataset', response.status);
  }
  return data;
};

/**
 * The current user's Garage preferences. A preference not available to the
 * user is left out: without `auto_validate`, validation is not offered.
 */
export const getGaragePreferences = async (): Promise<GaragePreferences> => {
  const headers = await authHeaders();
  const { data, error, response } = await garageClient.GET(
    '/v1/garage/preferences',
    { headers },
  );
  if (error !== undefined || data === undefined) {
    throw new GarageApiError('Failed to retrieve preferences', response.status);
  }
  return data;
};

/** Set the Garage preferences given, and resolve to all of them. */
export const updateGaragePreferences = async (
  preferences: GaragePreferences,
): Promise<GaragePreferences> => {
  const headers = await authHeaders();
  const { data, error, response } = await garageClient.PATCH(
    '/v1/garage/preferences',
    { body: preferences, headers },
  );
  if (error !== undefined || data === undefined) {
    throw new GarageApiError('Failed to update preferences', response.status);
  }
  return data;
};

/**
 * Delete one of the current user's datasets and its files. A dataset that is
 * already gone counts as deleted.
 */
export const deleteUserDataset = async (id: string): Promise<void> => {
  const headers = await authHeaders();
  const { error, response } = await garageClient.DELETE(
    '/v1/garage/datasets/{id}',
    {
      params: { path: { id } },
      headers,
    },
  );
  if (error !== undefined && response.status !== 404) {
    throw new GarageApiError('Failed to delete dataset', response.status);
  }
};

/**
 * Upload a dataset's file straight to its signed URL, reporting progress as a
 * percentage. Uses XMLHttpRequest because fetch cannot report upload
 * progress. `412 Precondition Failed` means an earlier attempt already
 * uploaded the file, so it counts as success.
 */
export const uploadDatasetFile = async (
  upload: SignedUpload,
  file: File,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new DOMException('Upload cancelled', 'AbortError'));
      return;
    }
    const request = new XMLHttpRequest();
    request.open(upload.method, upload.signed_url);
    Object.entries(upload.headers).forEach(([name, value]) => {
      request.setRequestHeader(name, value);
    });
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      if (
        (request.status >= 200 && request.status < 300) ||
        request.status === 412
      ) {
        onProgress(100);
        resolve();
      } else {
        reject(new GarageApiError('Failed to upload file', request.status));
      }
    };
    request.onerror = () => {
      reject(new GarageApiError('Failed to upload file', 0));
    };
    request.onabort = () => {
      reject(new DOMException('Upload cancelled', 'AbortError'));
    };
    signal?.addEventListener(
      'abort',
      () => {
        request.abort();
      },
      { once: true },
    );
    request.send(file);
  });
};

/**
 * Where the Parquet conversion of a catalog GTFS dataset stands. Resolves to
 * null when the dataset does not exist.
 */
export const getGtfsDatasetParquet = async (
  id: string,
  signal?: AbortSignal,
): Promise<GtfsDatasetParquet | null> => {
  const headers = await authHeaders();
  const { data, error, response } = await garageClient.GET(
    '/v1/garage/gtfs_datasets/{id}/parquet',
    { params: { path: { id } }, headers, signal },
  );
  if (response.status === 404) {
    return null;
  }
  if (error !== undefined || data === undefined) {
    throw new GarageApiError(
      'Failed to retrieve the dataset conversion',
      response.status,
    );
  }
  return data;
};

/**
 * Start converting a catalog GTFS dataset to Parquet. Does nothing when it is
 * already converted or being converted, and resolves to where it stands.
 */
export const convertGtfsDatasetToParquet = async (
  id: string,
  signal?: AbortSignal,
): Promise<GtfsDatasetParquet> => {
  const headers = await authHeaders();
  const { data, error, response } = await garageClient.POST(
    '/v1/garage/gtfs_datasets/{id}/parquet',
    { params: { path: { id } }, headers, signal },
  );
  if (error !== undefined || data === undefined) {
    throw new GarageApiError(
      'Failed to start the dataset conversion',
      response.status,
    );
  }
  return data;
};

/**
 * The JSON validation report URL of a catalog GTFS dataset. Resolves to null
 * when the dataset does not exist or has no report.
 */
export const getGtfsDatasetReportUrl = async (
  id: string,
): Promise<string | null> => {
  const accessToken = await getUserAccessToken();
  const dataset = await getDatasetGtfs(id, accessToken);
  return dataset?.validation_report?.url_json ?? null;
};
