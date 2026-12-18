import type { AllFeedType } from '../../../services/feeds/utils';
import {
  catalogFeedPmtiles,
  feedIdOfDataset,
  garagePmtiles,
} from './catalogPmtiles';

const BASE = 'https://files.example.org';
const DATASET = 'mdb-2154-202610090030';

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

describe('garagePmtiles', () => {
  it("gives the dataset's tiles when it is the feed's visualization dataset", () => {
    expect(garagePmtiles('catalog', DATASET, DATASET, BASE)).toEqual({
      routes: `${BASE}/mdb-2154/${DATASET}/pmtiles/routes.pmtiles`,
      stops: `${BASE}/mdb-2154/${DATASET}/pmtiles/stops.pmtiles`,
    });
  });

  it('gives none when the visualization dataset is another one', () => {
    expect(
      garagePmtiles('catalog', DATASET, 'mdb-2154-202609010030', BASE),
    ).toBeUndefined();
  });

  it('gives none when the feed has no visualization dataset', () => {
    expect(garagePmtiles('catalog', DATASET, undefined, BASE)).toBeUndefined();
    expect(garagePmtiles('catalog', DATASET, null, BASE)).toBeUndefined();
    expect(garagePmtiles('catalog', DATASET, '', BASE)).toBeUndefined();
  });

  it('gives none for a user dataset', () => {
    expect(garagePmtiles('user', DATASET, DATASET, BASE)).toBeUndefined();
  });

  it('defaults to the catalog files host', () => {
    expect(garagePmtiles('catalog', DATASET, DATASET)?.routes).toMatch(
      /^https:\/\/([a-z]+-)?files\.mobilitydatabase\.org\/mdb-2154\//,
    );
  });
});

describe('catalogFeedPmtiles', () => {
  const feed = (visualizationDatasetId?: string): AllFeedType =>
    ({
      id: 'mdb-2154',
      visualization_dataset_id: visualizationDatasetId,
    }) as AllFeedType;

  it("reads the feed's visualization dataset even without data_type", () => {
    expect(
      catalogFeedPmtiles('mdb-2154', DATASET, feed(DATASET), BASE)?.stops,
    ).toBe(`${BASE}/mdb-2154/${DATASET}/pmtiles/stops.pmtiles`);
  });

  it('gives none when the feed points at another dataset or none', () => {
    expect(
      catalogFeedPmtiles('mdb-2154', DATASET, feed('mdb-2154-1'), BASE),
    ).toBeUndefined();
    expect(
      catalogFeedPmtiles('mdb-2154', DATASET, feed(), BASE),
    ).toBeUndefined();
  });

  it('gives none when the feed could not be read', () => {
    expect(
      catalogFeedPmtiles('mdb-2154', DATASET, undefined, BASE),
    ).toBeUndefined();
  });

  it("gives none when the dataset is not the URL feed's", () => {
    expect(
      catalogFeedPmtiles('mdb-1', DATASET, feed(DATASET), BASE),
    ).toBeUndefined();
  });
});
