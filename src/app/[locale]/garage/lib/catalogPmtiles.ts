import type { NetworkTiles } from 'gtfs-garage-web';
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
