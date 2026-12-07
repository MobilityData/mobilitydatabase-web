import type { ViewerSource } from 'gtfs-garage-web';
import type { UserDataset } from '../../../services/garage-service';
import { catalogDatasetState, userDatasetState } from './datasetState';

const source = {} as unknown as ViewerSource;
const openSource = jest.fn(() => source);

describe('catalogDatasetState', () => {
  beforeEach(() => {
    openSource.mockClear();
  });

  it('fails with the not-found message when the dataset does not exist', () => {
    expect(catalogDatasetState(null, 'Not found', openSource)).toEqual({
      state: 'failed',
      message: 'Not found',
    });
  });

  it('opens a ready conversion from its base URL', () => {
    const state = catalogDatasetState(
      { id: 'd', status: 'ready', base_url: 'https://x/parquet' },
      '',
      openSource,
    );
    expect(state).toEqual({ state: 'ready', source });
    expect(openSource).toHaveBeenCalledWith('https://x/parquet');
  });

  it('treats a ready conversion without a base URL as absent', () => {
    expect(
      catalogDatasetState({ id: 'd', status: 'ready' }, '', openSource),
    ).toEqual({ state: 'absent' });
    expect(openSource).not.toHaveBeenCalled();
  });

  it('reports progress for a known phase', () => {
    expect(
      catalogDatasetState(
        {
          id: 'd',
          status: 'preparing',
          phase: 'convert',
          done: 3,
          total: 10,
          detail: 'stop_times',
        },
        '',
        openSource,
      ),
    ).toEqual({
      state: 'preparing',
      progress: {
        phase: 'convert',
        done: 3,
        total: 10,
        detail: 'stop_times',
        running: true,
      },
    });
  });

  it('reports preparing without progress for an unknown phase', () => {
    expect(
      catalogDatasetState(
        { id: 'd', status: 'preparing', phase: 'queued' },
        '',
        openSource,
      ),
    ).toEqual({ state: 'preparing' });
  });

  it('passes a failure message through', () => {
    expect(
      catalogDatasetState(
        { id: 'd', status: 'failed', message: 'Not a GTFS feed' },
        '',
        openSource,
      ),
    ).toEqual({ state: 'failed', message: 'Not a GTFS feed' });
  });

  it('maps absent to absent', () => {
    expect(
      catalogDatasetState({ id: 'd', status: 'absent' }, '', openSource),
    ).toEqual({ state: 'absent' });
  });
});

describe('userDatasetState', () => {
  const messages = {
    notFound: 'Not found',
    failed: 'Failed',
    uploadMissing: 'No upload',
  };
  const now = Date.parse('2026-12-07T12:00:00Z');
  const base: UserDataset = {
    id: 'u',
    filename: 'a.zip',
    status: 'running',
    size_bytes: 1,
    created_at: '2026-12-07T11:59:00Z',
  };

  beforeEach(() => {
    openSource.mockClear();
  });

  it('fails with the not-found message when the dataset is gone', () => {
    expect(userDatasetState(null, messages, openSource, now)).toEqual({
      state: 'failed',
      message: 'Not found',
    });
  });

  it('opens a ready dataset from its manifest folder', () => {
    const state = userDatasetState(
      {
        ...base,
        status: 'ready',
        files: {
          manifest_url: 'https://x/u/manifest.json',
          files: [],
        },
      },
      messages,
      openSource,
      now,
    );
    expect(state).toEqual({ state: 'ready', source });
    expect(openSource).toHaveBeenCalledWith('https://x/u');
  });

  it('reports a conversion in a known phase', () => {
    expect(
      userDatasetState(
        { ...base, phase: 'convert' },
        messages,
        openSource,
        now,
      ),
    ).toEqual({
      state: 'preparing',
      progress: {
        phase: 'convert',
        done: 0,
        total: 0,
        detail: '',
        running: true,
      },
    });
  });

  it('reports which table it is converting, as a catalog conversion does', () => {
    expect(
      userDatasetState(
        { ...base, phase: 'convert', done: 3, total: 12, detail: 'stop_times' },
        messages,
        openSource,
        now,
      ),
    ).toEqual({
      state: 'preparing',
      progress: {
        phase: 'convert',
        done: 3,
        total: 12,
        detail: 'stop_times',
        running: true,
      },
    });
  });

  it('waits for an upload that can still arrive', () => {
    expect(
      userDatasetState(
        { ...base, status: 'pending_upload' },
        messages,
        openSource,
        now,
      ),
    ).toEqual({ state: 'preparing' });
  });

  it('fails when the upload never arrived', () => {
    expect(
      userDatasetState(
        {
          ...base,
          status: 'pending_upload',
          created_at: '2026-12-07T10:00:00Z',
        },
        messages,
        openSource,
        now,
      ),
    ).toEqual({ state: 'failed', message: 'No upload' });
  });

  it('passes the conversion error through', () => {
    expect(
      userDatasetState(
        { ...base, status: 'failed', error: 'Not a GTFS feed' },
        messages,
        openSource,
        now,
      ),
    ).toEqual({ state: 'failed', message: 'Not a GTFS feed' });
  });
});
