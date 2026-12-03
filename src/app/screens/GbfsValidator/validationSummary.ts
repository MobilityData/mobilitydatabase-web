import type { GbfsFeedData } from '../../services/gbfs/gbfs-feed-types';
import {
  distinctFiles,
  groupErrorsByFile,
  withoutLanguageRepeats,
  type GbfsFile,
} from './errorGrouping';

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
  // A file is valid when its own copy has no errors, so validity is judged
  // before errors repeated across language copies are counted once.
  const validFileCount = groupErrorsByFile(distinctFiles(files)).filter(
    (f) => f.total === 0 && f.systemErrors.length === 0,
  ).length;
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
    // A problem found in several language copies of a file (at different
    // records) is still one kind of error.
    uniqueErrorCount: new Set(
      grouped.flatMap((f) => f.groups.map((g) => `${f.fileName}|${g.key}`)),
    ).size,
    isValidFeed: numberOfErrors + numberOfSystemErrors === 0,
    validatorVersion: validatorVersion ?? 'N/A',
    fileCount: grouped.length,
    validFileCount,
  };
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
