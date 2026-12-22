import type {
  ValidationEvents,
  ValidationPort,
  ValidationRun,
  ValidationStatus,
} from 'gtfs-garage-web';
import type {
  UserDataset,
  UserDatasetValidation,
} from '../../../services/garage-service';
import { DATASET_POLL_INTERVAL_MS } from './garageDatasets';

/**
 * How long a run may still read the validation it replaces. The API answers
 * before the backend has picked the request up, so a failed or completed
 * validation can be read once or twice more before it turns pending. Kept
 * short: when the report is already current the backend does nothing, and the
 * run waits out the whole window.
 */
export const STALE_RESULT_GRACE_MS = 15_000;

export interface UserValidationMessages {
  /** Shown while the validation waits for a worker. */
  queued: string;
  /** Shown while the validator runs. */
  validating: string;
  /** Why the dataset cannot be validated by this user. */
  notAvailable: string;
  /** A failed validation, when the API gives no reason. */
  failed: string;
  /** The validator version to show before the first report says which. */
  latestVersion: string;
}

export interface UserValidationDeps {
  /** The dataset, read again; null when it is gone. */
  getDataset: () => Promise<UserDataset | null>;
  /** Ask for the dataset's validation; resolves to the dataset. */
  validate: () => Promise<UserDataset>;
  /** Whether the user can validate datasets. */
  available: () => Promise<boolean>;
  /** Each state the port reads, so the page can show it. */
  onDataset?: (dataset: UserDataset | null) => void;
  messages: UserValidationMessages;
  fetchReport?: typeof fetch;
  pollMs?: number;
  now?: () => number;
}

const isFinished = (validation: UserDatasetValidation | null | undefined) =>
  validation?.status === 'completed' || validation?.status === 'failed';

function toRun(
  dataset: UserDataset,
  validation: UserDatasetValidation,
  messages: UserValidationMessages,
  startedAt: number,
  finishedAt: number,
): ValidationRun {
  const version = validation.validator_version ?? messages.latestVersion;
  const run: ValidationRun = {
    id: `${dataset.id}:${version}`,
    validatorVersion: version,
    backend: 'mobility-database',
    status: validation.status === 'completed' ? 'success' : 'error',
    startedAt: new Date(startedAt).toISOString(),
    durationMs: Math.max(0, finishedAt - startedAt),
  };
  if (run.status === 'error') {
    run.error = validation.error ?? messages.failed;
  }
  return run;
}

async function wait(ms: number, signal?: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new DOMException('Validation cancelled', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort(): void {
      clearTimeout(timer);
      reject(new DOMException('Validation cancelled', 'AbortError'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * The viewer's Validate, for a Garage dataset: the validation runs on the
 * Mobility Database backend, and its report is the one the API links to.
 * There is one validation per dataset, so a run's ID names its report.
 */
export function userValidationPort(deps: UserValidationDeps): ValidationPort {
  const {
    getDataset,
    validate,
    available,
    onDataset,
    messages,
    fetchReport = fetch,
    pollMs = DATASET_POLL_INTERVAL_MS,
    now = Date.now,
  } = deps;

  const read = async (): Promise<UserDataset | null> => {
    const dataset = await getDataset();
    onDataset?.(dataset);
    return dataset;
  };

  return {
    async status(): Promise<ValidationStatus> {
      if (!(await available())) {
        return { state: 'not-available', reason: messages.notAvailable };
      }
      const dataset = await getDataset();
      return {
        state: 'ready',
        validatorVersion:
          dataset?.validation?.validator_version ?? messages.latestVersion,
      };
    },

    async run(_options, events?: ValidationEvents): Promise<ValidationRun> {
      const startedAt = now();
      const before = (await getDataset())?.validation;
      let dataset: UserDataset | null = await validate();
      onDataset?.(dataset);
      let sawUnderWay = false;
      for (;;) {
        if (dataset == null) {
          throw new Error('The dataset no longer exists');
        }
        const validation = dataset.validation;
        // What the request replaces can be read again until the backend
        // takes it up: not the result of this run.
        const stale =
          !sawUnderWay &&
          isFinished(validation) &&
          validation?.status === before?.status &&
          now() - startedAt < STALE_RESULT_GRACE_MS;
        if (validation != null && isFinished(validation) && !stale) {
          return toRun(dataset, validation, messages, startedAt, now());
        }
        if (validation != null && !isFinished(validation)) {
          sawUnderWay = true;
          const running = validation.status === 'running';
          events?.onProgress?.({
            phase: running ? 'validating' : 'queued',
            message: running ? messages.validating : messages.queued,
          });
        }
        await wait(pollMs, events?.signal);
        dataset = await read();
      }
    },

    async runs(): Promise<ValidationRun[]> {
      const dataset = await getDataset();
      const validation = dataset?.validation;
      if (dataset == null || validation == null || !isFinished(validation)) {
        return [];
      }
      const createdAt = new Date(dataset.created_at).getTime();
      return [toRun(dataset, validation, messages, createdAt, createdAt)];
    },

    async report(
      runId: string,
    ): Promise<{ report: unknown; htmlUrl?: string }> {
      const dataset = await getDataset();
      const validation = dataset?.validation;
      const url = validation?.report_json_url;
      if (dataset == null || url == null) {
        throw new Error(`No report for ${runId}`);
      }
      const response = await fetchReport(url);
      if (!response.ok) {
        throw new Error(`Failed to load the report: ${response.status}`);
      }
      return {
        report: (await response.json()) as unknown,
        htmlUrl: validation?.report_html_url ?? undefined,
      };
    },
  };
}
