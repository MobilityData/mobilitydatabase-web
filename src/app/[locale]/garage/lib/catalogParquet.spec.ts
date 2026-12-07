import type { ViewerSource } from 'gtfs-garage-web';
import { catalogDatasetState } from './catalogParquet';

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
