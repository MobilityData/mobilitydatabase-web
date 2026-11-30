import { hasPosition } from '../../services/gbfs/gbfs-feed-parser';
import type { GbfsFeedData } from '../../services/gbfs/gbfs-feed-types';
import {
  groupErrorsByFile,
  withoutLanguageRepeats,
  type GbfsFile,
} from './errorGrouping';
import { getErrorLocation } from './mapErrorOverlay';

export interface ValidationSummary {
  gbfsVersion: string;
  numberOfErrors: number;
  numberOfSystemErrors: number;
  uniqueErrorCount: number;
  isValidFeed: boolean;
  validatorVersion: string;
  fileCount: number;
  validFileCount: number;
}

export function summarizeValidation(
  files: GbfsFile[],
  validatorVersion: string | undefined,
): ValidationSummary {
  // Each distinct error once, not once per language copy of its file.
  files = withoutLanguageRepeats(files);
  const grouped = groupErrorsByFile(files);
  const numberOfErrors = files.reduce(
    (acc, f) => acc + (f.errors?.length ?? 0),
    0,
  );
  const numberOfSystemErrors = files.reduce(
    (acc, f) => acc + (f.systemErrors?.length ?? 0),
    0,
  );
  return {
    gbfsVersion: files.find((f) => f.version != null)?.version ?? 'N/A',
    numberOfErrors,
    numberOfSystemErrors,
    uniqueErrorCount: grouped.reduce((acc, f) => acc + f.groups.length, 0),
    isValidFeed: numberOfErrors + numberOfSystemErrors === 0,
    validatorVersion: validatorVersion ?? 'N/A',
    fileCount: grouped.length,
    validFileCount: grouped.filter(
      (f) => f.total === 0 && f.systemErrors.length === 0,
    ).length,
  };
}

/**
 * Distinct map coordinates that at least one error resolves to, keyed the same
 * way as the map's error overlay (buildErrorGeoJSON). Counting coordinates
 * rather than errors keeps per-language copies of a file from counting twice.
 */
export function countErrorLocations(
  files: GbfsFile[],
  feedData: GbfsFeedData | null | undefined,
): number {
  if (feedData == null) return 0;
  const seen = new Set<string>();
  for (const file of files) {
    for (const error of file.errors ?? []) {
      const loc = getErrorLocation(
        error.instancePath ?? '',
        file.name ?? '',
        feedData,
      );
      if (loc != null) {
        seen.add(`${loc.lat.toFixed(6)},${loc.lon.toFixed(6)}`);
      }
    }
  }
  return seen.size;
}

export function describeMapData(
  feedData: GbfsFeedData | null | undefined,
  loading: boolean,
): string {
  const stations = feedData?.stations.length ?? 0;
  const vehicles = feedData?.vehicles.filter(hasPosition).length ?? 0;
  const zones = feedData?.geofencingZones?.features.length ?? 0;
  const parts = [
    stations > 0 ? `${stations.toLocaleString('en')} stations` : null,
    vehicles > 0 ? `${vehicles.toLocaleString('en')} vehicles` : null,
    zones > 0 ? `${zones.toLocaleString('en')} zones` : null,
  ].filter((p): p is string => p != null);
  if (parts.length === 0) {
    return loading ? 'Loading feed data…' : 'No mappable data';
  }
  return parts.join(' · ');
}

/** The system name from system_information, else the URL's host. */
export function feedDisplayName(
  feedData: GbfsFeedData | null | undefined,
  feedUrl: string,
): string {
  const name = feedData?.systemInfo?.name;
  if (name != null && name !== '') return name;
  try {
    return new URL(feedUrl).host;
  } catch {
    return feedUrl;
  }
}
