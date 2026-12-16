import { type ReactElement } from 'react';
import { formatProvidersSorted } from '../../../../../screens/Feed/Feed.functions';
import { fetchGuestFeedData } from '../../../../feeds/[feedDataType]/[feedId]/lib/guest-feed-data';
import GarageCatalogBrowser from '../../../GarageCatalogBrowser';

interface PageProps {
  params: Promise<{ feedId: string; datasetId: string }>;
}

/** The feed's main provider, as the feed page titles it, or undefined. */
async function feedProvider(feedId: string): Promise<string | undefined> {
  try {
    const { feed } = await fetchGuestFeedData('gtfs', feedId);
    return formatProvidersSorted(feed?.provider ?? '')[0];
  } catch {
    // The title is a nicety: the dataset ID still names the dataset.
    return undefined;
  }
}

export default async function GarageCatalogBrowsePage({
  params,
}: PageProps): Promise<ReactElement> {
  const { feedId, datasetId } = await params;
  const provider = await feedProvider(feedId);
  return (
    <GarageCatalogBrowser
      feedId={feedId}
      datasetId={datasetId}
      provider={provider}
    />
  );
}
