import { isAggregateFeed } from '../../services/gbfs/aggregate-feed';
import type { GbfsFile } from './errorGrouping';

/** The `system` id of the files that belong to no system in particular. */
export const SHARED_FILES_ID = '_shared';

export interface FeedSystem {
  /** What sets the system's URLs apart, e.g. `hannover`. */
  id: string;
  /** Where the system's own gbfs.json would be. It may not exist. */
  feedUrl: string;
  files: GbfsFile[];
}

export interface AggregateFeed {
  systems: FeedSystem[];
  /** gbfs.json, gbfs_versions.json and anything else not per system. */
  sharedFiles: GbfsFile[];
}

/**
 * The URL of the gbfs.json next to `file`: its URL with the file's name
 * swapped. Files of one system share it, whether systems are told apart by
 * folder (`/oslo/station_status.json`) or query (`/station_status?city=oslo`).
 */
function siblingFeedUrl({ name, url }: GbfsFile): string | undefined {
  if (name == null || url == null) return undefined;
  const at = url.lastIndexOf(name);
  if (at === -1) return url;
  return `${url.slice(0, at)}gbfs${url.slice(at + name.length)}`;
}

/** The part of each URL that differs from the others. */
function distinctParts(urls: string[]): string[] {
  const split = urls.map((u) => u.split(/[/?&=]/));
  const shortest = Math.min(...split.map((p) => p.length));
  const allShare = (at: (parts: string[]) => string): boolean =>
    split.every((parts) => at(parts) === at(split[0]));
  let start = 0;
  while (start < shortest && allShare((p) => p[start])) start++;
  let end = 0;
  while (end < shortest - start && allShare((p) => p[p.length - 1 - end])) {
    end++;
  }
  return split.map(
    (parts, i) => parts.slice(start, parts.length - end).join('/') || urls[i],
  );
}

/**
 * The files of an aggregate feed by system, or null for a regular feed.
 * Pass one language's files: copies of a file per language are not systems.
 */
export function splitBySystem(files: GbfsFile[]): AggregateFeed | null {
  if (!isAggregateFeed(files)) return null;
  const byFeedUrl = new Map<string, GbfsFile[]>();
  for (const file of files) {
    const feedUrl = siblingFeedUrl(file);
    if (file.name === 'system_information' && feedUrl != null) {
      byFeedUrl.set(feedUrl, []);
    }
  }
  const sharedFiles: GbfsFile[] = [];
  for (const file of files) {
    (byFeedUrl.get(siblingFeedUrl(file) ?? '') ?? sharedFiles).push(file);
  }
  const feedUrls = Array.from(byFeedUrl.keys());
  const ids = distinctParts(feedUrls);
  const systems = feedUrls
    .map((feedUrl, i) => ({
      id: ids[i],
      feedUrl,
      files: byFeedUrl.get(feedUrl) ?? [],
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return { systems, sharedFiles };
}
