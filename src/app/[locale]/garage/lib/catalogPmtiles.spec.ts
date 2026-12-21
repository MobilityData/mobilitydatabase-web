import type { AllFeedType } from '../../../services/feeds/utils';
import {
  catalogFeedTiles,
  datasetPmtiles,
  feedIdOfDataset,
  garageTiles,
} from './catalogPmtiles';

const BASE = 'https://files.example.org';
const DATASET = 'mdb-2154-202610090030';
const OLDER = 'mdb-2154-202609010030';

const tilesOf = (datasetId: string): { routes: string; stops: string } => ({
  routes: `${BASE}/mdb-2154/${datasetId}/pmtiles/routes.pmtiles`,
  stops: `${BASE}/mdb-2154/${datasetId}/pmtiles/stops.pmtiles`,
});

describe('feedIdOfDataset', () => {
  it('drops the last part of the dataset ID', () => {
    expect(feedIdOfDataset(DATASET)).toBe('mdb-2154');
    expect(feedIdOfDataset('tld-12-a-202601010000')).toBe('tld-12-a');
  });

  it('is undefined when there is no part to drop', () => {
    expect(feedIdOfDataset('mdb2154')).toBeUndefined();
    expect(feedIdOfDataset('-202610090030')).toBeUndefined();
  });
});

describe('datasetPmtiles', () => {
  it("builds the dataset's tile URLs", () => {
    expect(datasetPmtiles(DATASET, BASE)).toEqual(tilesOf(DATASET));
  });

  it('defaults to the catalog files host', () => {
    expect(datasetPmtiles(DATASET)?.routes).toMatch(
      /^https:\/\/([a-z]+-)?files\.mobilitydatabase\.org\/mdb-2154\//,
    );
  });
});

describe('garageTiles', () => {
  it('uses the dataset tiles when it is the visualization dataset', () => {
    expect(garageTiles('catalog', DATASET, DATASET, BASE)).toEqual({
      pmtiles: tilesOf(DATASET),
      tilesDatasetId: DATASET,
    });
  });

  it("uses the visualization dataset's tiles for another dataset", () => {
    expect(garageTiles('catalog', OLDER, DATASET, BASE)).toEqual({
      pmtiles: tilesOf(DATASET),
      tilesDatasetId: DATASET,
    });
  });

  it('gives none when the feed has no visualization dataset', () => {
    expect(garageTiles('catalog', DATASET, undefined, BASE)).toBeUndefined();
    expect(garageTiles('catalog', DATASET, null, BASE)).toBeUndefined();
    expect(garageTiles('catalog', DATASET, '', BASE)).toBeUndefined();
  });

  it('gives none when the visualization dataset is of another feed', () => {
    expect(
      garageTiles('catalog', DATASET, 'mdb-1-202610090030', BASE),
    ).toBeUndefined();
  });

  it('gives none for a user dataset', () => {
    expect(garageTiles('user', DATASET, DATASET, BASE)).toBeUndefined();
  });
});

describe('catalogFeedTiles', () => {
  const feed = (visualizationDatasetId?: string): AllFeedType =>
    ({
      id: 'mdb-2154',
      visualization_dataset_id: visualizationDatasetId,
    }) as AllFeedType;

  it("reads the feed's visualization dataset even without data_type", () => {
    expect(catalogFeedTiles('mdb-2154', OLDER, feed(DATASET), BASE)).toEqual({
      pmtiles: tilesOf(DATASET),
      tilesDatasetId: DATASET,
    });
  });

  it('gives none when the feed has no visualization dataset', () => {
    expect(catalogFeedTiles('mdb-2154', DATASET, feed(), BASE)).toBeUndefined();
  });

  it('gives none when the feed could not be read', () => {
    expect(
      catalogFeedTiles('mdb-2154', DATASET, undefined, BASE),
    ).toBeUndefined();
  });

  it("gives none when the dataset is not the URL feed's", () => {
    expect(
      catalogFeedTiles('mdb-1', DATASET, feed(DATASET), BASE),
    ).toBeUndefined();
  });
});
