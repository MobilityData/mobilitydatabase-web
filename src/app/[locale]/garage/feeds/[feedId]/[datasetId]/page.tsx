import { type ReactElement } from 'react';
import { formatProvidersSorted } from '../../../../../screens/Feed/Feed.functions';
import {
  type AllFeedType,
  isGtfsFeedType,
} from '../../../../../services/feeds/utils';
import { fetchGuestFeedData } from '../../../../feeds/[feedDataType]/[feedId]/lib/guest-feed-data';
import GarageCatalogBrowser from '../../../GarageCatalogBrowser';
import { feedIdOfDataset, garagePmtiles } from '../../../lib/catalogPmtiles';

interface PageProps {
  params: Promise<{ feedId: string; datasetId: string }>;
}

/** The feed, or undefined when it can't be read. */
async function guestFeed(feedId: string): Promise<AllFeedType | undefined> {
  try {
    const { feed } = await fetchGuestFeedData('gtfs', feedId);
    return feed;
  } catch {
    // The title and the tiles are niceties: without them the dataset ID
    // still names the dataset, and the map is drawn from its data.
    return undefined;
  }
}

export default async function GarageCatalogBrowsePage({
  params,
}: PageProps): Promise<ReactElement> {
  const { feedId, datasetId } = await params;
  // The tiles are looked up on the dataset's own feed, not the one in the
  // URL. The two are usually the same, and then this is one cached fetch.
  const datasetFeedId = feedIdOfDataset(datasetId);
  const [feed, datasetFeed] = await Promise.all([
    guestFeed(feedId),
    datasetFeedId != undefined ? guestFeed(datasetFeedId) : undefined,
  ]);
  const provider = formatProvidersSorted(feed?.provider ?? '')[0];
  const visualizationDatasetId =
    datasetFeed != undefined && isGtfsFeedType(datasetFeed)
      ? datasetFeed.visualization_dataset_id
      : undefined;
  return (
    <GarageCatalogBrowser
      feedId={feedId}
      datasetId={datasetId}
      provider={provider}
      pmtiles={garagePmtiles('catalog', datasetId, visualizationDatasetId)}
    />
  );
}
