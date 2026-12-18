import { type ReactElement } from 'react';
import { formatProvidersSorted } from '../../../../../screens/Feed/Feed.functions';
import { type AllFeedType } from '../../../../../services/feeds/utils';
import { fetchGuestFeedData } from '../../../../feeds/[feedDataType]/[feedId]/lib/guest-feed-data';
import GarageCatalogBrowser from '../../../GarageCatalogBrowser';
import { catalogFeedPmtiles } from '../../../lib/catalogPmtiles';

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
  const feed = await guestFeed(feedId);
  const provider = formatProvidersSorted(feed?.provider ?? '')[0];
  return (
    <GarageCatalogBrowser
      feedId={feedId}
      datasetId={datasetId}
      provider={provider}
      pmtiles={catalogFeedPmtiles(feedId, datasetId, feed)}
    />
  );
}
