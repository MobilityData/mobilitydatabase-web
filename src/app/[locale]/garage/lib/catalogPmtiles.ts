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

/**
 * The PMTiles the viewer draws a dataset's map from, or undefined to draw it
 * from the dataset's own data.
 *
 * Only a catalog dataset that is its feed's visualization dataset gets them:
 * that is the one build the catalog points at. Tiles built from another
 * dataset can carry other route and stop IDs, which would break the viewer's
 * highlighting and filtering.
 */
export function garagePmtiles(
  kind: GarageDatasetKind,
  datasetId: string,
  visualizationDatasetId: string | null | undefined,
  filesBaseUrl: string = getFeedFilesBaseUrl(),
): NetworkTiles | undefined {
  if (kind !== 'catalog' || visualizationDatasetId !== datasetId) {
    return undefined;
  }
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

/**
 * The PMTiles for a catalog dataset opened under a feed's URL, from that
 * feed as the API returned it.
 *
 * None unless the dataset belongs to that very feed: the tiles must be looked
 * up on the dataset's own feed, and the Garage links always open a dataset
 * under it, so a mismatched URL draws from the data instead.
 */
export function catalogFeedPmtiles(
  feedId: string,
  datasetId: string,
  feed: AllFeedType | undefined,
  filesBaseUrl: string = getFeedFilesBaseUrl(),
): NetworkTiles | undefined {
  if (feed == undefined || feedIdOfDataset(datasetId) !== feedId) {
    return undefined;
  }
  // Fetched as a GTFS feed, so read like the feed page does: `data_type` is
  // optional in the API types and must not decide this.
  const visualizationDatasetId = (feed as GTFSFeedType)
    ?.visualization_dataset_id;
  return garagePmtiles(
    'catalog',
    datasetId,
    visualizationDatasetId,
    filesBaseUrl,
  );
}
