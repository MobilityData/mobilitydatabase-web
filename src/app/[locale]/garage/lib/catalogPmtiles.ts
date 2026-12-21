import type { NetworkTiles } from 'gtfs-garage-web';
import type { AllFeedType, GTFSFeedType } from '../../../services/feeds/utils';
import { getFeedFilesBaseUrl } from '../../../utils/config';
import type { GarageDatasetKind } from '../components/GarageDatasetViewer';

/**
 * The feed a catalog dataset belongs to: its stable ID less the last `-` part,
 * so `mdb-2154-202610090030` belongs to `mdb-2154`. Undefined when the ID has
 * no such part.
 */
export function feedIdOfDataset(datasetId: string): string | undefined {
  const cut = datasetId.lastIndexOf('-');
  return cut > 0 ? datasetId.slice(0, cut) : undefined;
}

/** The PMTiles a catalog build made for a dataset, by its stable ID. */
export function datasetPmtiles(
  datasetId: string,
  filesBaseUrl: string = getFeedFilesBaseUrl(),
): NetworkTiles | undefined {
  const feedId = feedIdOfDataset(datasetId);
  if (feedId == undefined) {
    return undefined;
  }
  const base = `${filesBaseUrl}/${feedId}/${datasetId}/pmtiles`;
  return {
    routes: `${base}/routes.pmtiles`,
    stops: `${base}/stops.pmtiles`,
  };
}

/** The tiles a dataset's map is drawn from, and the dataset they were built for. */
export interface GarageTiles {
  pmtiles: NetworkTiles;
  /** The feed's visualization dataset, which may not be the one viewed. */
  tilesDatasetId: string;
}

/**
 * The tiles a dataset's map is drawn from, or undefined to draw it from the
 * dataset's own data.
 *
 * Tiles already built come first: every catalog dataset of a feed is drawn
 * from the tiles of the feed's visualization dataset, even when it is another
 * dataset of the feed. User datasets have none.
 */
export function garageTiles(
  kind: GarageDatasetKind,
  datasetId: string,
  visualizationDatasetId: string | null | undefined,
  filesBaseUrl: string = getFeedFilesBaseUrl(),
): GarageTiles | undefined {
  if (
    kind !== 'catalog' ||
    visualizationDatasetId == undefined ||
    visualizationDatasetId === '' ||
    feedIdOfDataset(visualizationDatasetId) !== feedIdOfDataset(datasetId)
  ) {
    return undefined;
  }
  const pmtiles = datasetPmtiles(visualizationDatasetId, filesBaseUrl);
  return pmtiles == undefined
    ? undefined
    : { pmtiles, tilesDatasetId: visualizationDatasetId };
}

/**
 * The tiles for a catalog dataset opened under a feed's URL, from that feed
 * as the API returned it.
 *
 * None unless the dataset belongs to that very feed: the tiles must be looked
 * up on the dataset's own feed, and the Garage links always open a dataset
 * under it, so a mismatched URL draws from the data instead.
 */
export function catalogFeedTiles(
  feedId: string,
  datasetId: string,
  feed: AllFeedType | undefined,
  filesBaseUrl: string = getFeedFilesBaseUrl(),
): GarageTiles | undefined {
  if (feed == undefined || feedIdOfDataset(datasetId) !== feedId) {
    return undefined;
  }
  // Fetched as a GTFS feed, so read like the feed page does: `data_type` is
  // optional in the API types and must not decide this.
  const visualizationDatasetId = (feed as GTFSFeedType)
    ?.visualization_dataset_id;
  return garageTiles(
    'catalog',
    datasetId,
    visualizationDatasetId,
    filesBaseUrl,
  );
}
