import type { UserDataset } from '../../../services/garage-service';
import { STALE_RESULT_GRACE_MS, userValidationPort } from './validationPort';

const MESSAGES = {
  queued: 'queued',
  validating: 'validating',
  notAvailable: 'not available',
  failed: 'failed',
  latestVersion: 'latest',
};

const dataset = (validation: UserDataset['validation']): UserDataset => ({
  id: 'dataset-1',
  filename: 'feed.zip',
  status: 'ready',
  size_bytes: 1024,
  created_at: '2026-12-01T10:00:00Z',
  validation,
});

const COMPLETED = dataset({
  status: 'completed',
  validator_version: '7.1.0',
  report_json_url: 'https://x/report_7.1.0.json',
  report_html_url: 'https://x/report_7.1.0.html',
});

/** A port over a dataset that reads as each of `states` in turn, then the last. */
function port(
  states: Array<UserDataset | null>,
  overrides: Partial<Parameters<typeof userValidationPort>[0]> = {},
) {
  let index = 0;
  let clock = 0;
  const getDataset = jest.fn(async () => {
    const state = states[Math.min(index, states.length - 1)];
    index += 1;
    return state;
  });
  const validate = jest.fn(async () => {
    const state = states[Math.min(index, states.length - 1)];
    index += 1;
    return state as UserDataset;
  });
  return {
    getDataset,
    validate,
    port: userValidationPort({
      getDataset,
      validate,
      available: async () => true,
      messages: MESSAGES,
      pollMs: 0,
      now: () => (clock += 1000),
      ...overrides,
    }),
  };
}

describe('userValidationPort', () => {
  it('is not available to users who cannot validate', async () => {
    const { port: subject } = port([dataset(null)], {
      available: async () => false,
    });
    await expect(subject.status()).resolves.toEqual({
      state: 'not-available',
      reason: 'not available',
    });
  });

  it('names the version of the report the dataset has', async () => {
    const { port: subject } = port([COMPLETED]);
    await expect(subject.status()).resolves.toEqual({
      state: 'ready',
      validatorVersion: '7.1.0',
    });
  });

  it('follows a run until it completes, reporting its progress', async () => {
    const onProgress = jest.fn();
    const { port: subject } = port([
      dataset(null),
      dataset({ status: 'pending' }),
      dataset({ status: 'running' }),
      COMPLETED,
    ]);
    const run = await subject.run({}, { onProgress });
    expect(run).toMatchObject({
      status: 'success',
      validatorVersion: '7.1.0',
      backend: 'mobility-database',
    });
    expect(onProgress.mock.calls.map(([p]) => p.phase)).toEqual([
      'queued',
      'validating',
    ]);
  });

  it('resolves a failed run with its error', async () => {
    const { port: subject } = port([
      dataset(null),
      dataset({ status: 'running' }),
      dataset({ status: 'failed', error: 'Out of memory' }),
    ]);
    await expect(subject.run({})).resolves.toMatchObject({
      status: 'error',
      error: 'Out of memory',
    });
  });

  it('does not take the failure it replaces for its result', async () => {
    const failed = dataset({ status: 'failed' });
    const { port: subject } = port([
      failed,
      failed,
      failed,
      dataset({ status: 'running' }),
      COMPLETED,
    ]);
    await expect(subject.run({})).resolves.toMatchObject({
      status: 'success',
    });
  });

  it('accepts the result it replaces once the backend had time', async () => {
    let clock = 0;
    const { port: subject } = port([COMPLETED], {
      now: () => (clock += STALE_RESULT_GRACE_MS / 2),
    });
    await expect(subject.run({})).resolves.toMatchObject({
      status: 'success',
    });
  });

  it('rejects when the run cannot be started', async () => {
    const { port: subject } = port([dataset(null)], {
      validate: async () => {
        throw new Error('403');
      },
    });
    await expect(subject.run({})).rejects.toThrow('403');
  });

  it('stops following the run when cancelled', async () => {
    const controller = new AbortController();
    const { port: subject } = port(
      [dataset(null), dataset({ status: 'running' })],
      { pollMs: 10_000 },
    );
    const run = subject.run({}, { signal: controller.signal });
    await Promise.resolve();
    controller.abort();
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('lists the latest finished run only', async () => {
    await expect(port([COMPLETED]).port.runs?.()).resolves.toHaveLength(1);
    await expect(
      port([dataset({ status: 'running' })]).port.runs?.(),
    ).resolves.toEqual([]);
  });

  it('reads the report the API links to', async () => {
    const fetchReport = jest.fn(async () => ({
      ok: true,
      json: async () => ({ notices: [] }),
    })) as unknown as typeof fetch;
    const { port: subject } = port([COMPLETED], { fetchReport });
    await expect(subject.report('dataset-1:7.1.0')).resolves.toEqual({
      report: { notices: [] },
      htmlUrl: 'https://x/report_7.1.0.html',
    });
    expect(fetchReport).toHaveBeenCalledWith('https://x/report_7.1.0.json');
  });
});
