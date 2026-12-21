import FeedReliabilityView from '../../../../../../screens/Feed/components/FeedReliabilityView';
import { type ReactElement } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata, ResolvingMetadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { fetchGuestFeedData } from '../../lib/guest-feed-data';
import { generateSealFeedMetadata } from '../../lib/generate-feed-metadata';
import { fetchGuestSealAnalysisData } from '../../lib/seal-analysis-data';
import { getLatestDataset } from '../../../../../../screens/Feed/Feed.functions';
import { getDefaultUserFeatureFlags } from '../../../../../../../lib/default-user-feature-flags.server';

interface Props {
  params: Promise<{ feedDataType: string; feedId: string }>;
}

/**
 * Opts this page out of the ISR page cache its layout sets up with
 * `dynamic = 'force-static'`. The nested-most segment config wins, so this
 * overrides the layout, and with PPR disabled Next excludes the route from
 * prerendering and renders it per request.
 *
 * WHY: The data coming from this page needs to be 24 hour fresh.
 * Including a complicated caching mechanism would be overkill
 * If performance or SEO scores need improving, might be worth revisiting
 *
 */
export const dynamic = 'force-dynamic';

export async function generateMetadata(
  { params }: Props,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { feedId, feedDataType } = await params;

  const [t, feedData] = await Promise.all([
    getTranslations(),
    fetchGuestFeedData(feedDataType, feedId),
  ]);

  return generateSealFeedMetadata({
    feed: feedData.feed,
    t,
  });
}

/**
 * Seal of Reliability breakdown page (GUEST version).
 *
 * IMPORTANT: This page does NOT call cookies() or headers(). It is reached
 * via proxy rewrite for users without a session, and has no user identity to
 * read even though it renders dynamically.
 */
export default async function StaticFeedReliabilityPage({
  params,
}: Props): Promise<ReactElement> {
  // This tree has no per-user flags to read, so the page is live for guests only
  // once the flag's global default is on.
  const { isSealEnabled } = await getDefaultUserFeatureFlags();
  if (!isSealEnabled) {
    notFound();
  }

  const { feedId, feedDataType } = await params;

  // Seal of Reliability only exists for GTFS Schedule feeds (see
  // isSealAnalysisApplicable in lib/seal-analysis-data.ts).
  if (feedDataType !== 'gtfs') {
    throw new Error(
      `Seal of Reliability is not available for data type ${feedDataType}`,
    );
  }

  // Settled rather than all-or-nothing: the two requests fail for unrelated
  // reasons and need unrelated responses. A missing feed is a 404; a seal
  // loader that can't mint a token or reach its cache is a reliability error
  // on a page that does exist.
  const [feedResult, sealResult] = await Promise.allSettled([
    fetchGuestFeedData(feedDataType, feedId),
    fetchGuestSealAnalysisData(feedDataType, feedId),
  ]);

  if (feedResult.status === 'rejected') {
    // Layout should have caught non-existent feeds, but handle edge case
    console.error(
      `[StaticFeedReliabilityPage] Failed to fetch feed ${feedId}:`,
      feedResult.reason,
    );
    notFound();
  }

  // Rethrown as-is so this segment's error.tsx renders the full-page
  // reliability error, and the original cause keeps its stack.
  if (sealResult.status === 'rejected') {
    throw sealResult.reason;
  }

  const sealAnalysis = sealResult.value;

  if (sealAnalysis?.reliabilityError === true) {
    throw new Error(
      `Failed to load Seal of Reliability data for feed ${feedId}`,
    );
  }

  const { feed, initialDatasets } = feedResult.value;

  return (
    <FeedReliabilityView
      feed={feed}
      latestDataset={getLatestDataset(feed, initialDatasets)}
      sealAnalysis={sealAnalysis}
    />
  );
}
