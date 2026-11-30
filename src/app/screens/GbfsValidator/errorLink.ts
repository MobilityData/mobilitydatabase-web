import {
  normalizeInstancePath,
  type FileError,
  type FileGroupedErrors,
} from './errorGrouping';

/**
 * The part of the validator URL that points at one error, so a shared link
 * opens the page on it:
 *
 *   ?AutoDiscoveryUrl=…&lang=fr&file=station_status
 *     &group=/data/stations/*\/is_installed    (an expanded error row)
 *     &error=/data/stations/12/is_installed   (one occurrence: opens details)
 *     &map=1                                  (…shown on the map instead)
 *
 * Paths are stored without the validator's leading `#`.
 */
export interface ErrorLink {
  file: string;
  group?: string;
  error?: string;
  map?: boolean;
}

const LINK_PARAMS = ['file', 'group', 'error', 'map'] as const;

const stripHash = (path: string): string => path.replace(/^#/, '');

/** The row path (`group`) an occurrence path belongs to. */
export function groupPathOf(errorPath: string): string {
  return normalizeInstancePath(stripHash(errorPath));
}

export function readErrorLink(params: {
  get: (key: string) => string | null;
}): ErrorLink | null {
  const file = params.get('file');
  if (file == null || file === '') return null;
  const error = params.get('error') ?? undefined;
  const group =
    params.get('group') ?? (error != null ? groupPathOf(error) : undefined);
  return { file, group, error, map: params.get('map') === '1' };
}

/**
 * `search` with the error link replaced by `link` (or removed when null).
 * Every other parameter, `AutoDiscoveryUrl` and `lang` included, is kept.
 */
export function withErrorLink(
  search: string,
  link: ErrorLink | null,
  lang?: string | null,
): string {
  const params = new URLSearchParams(search);
  LINK_PARAMS.forEach((key) => {
    params.delete(key);
  });
  if (lang === null) params.delete('lang');
  else if (lang != null && lang !== '') params.set('lang', lang);
  if (link != null) {
    params.set('file', link.file);
    if (link.group != null) params.set('group', stripHash(link.group));
    if (link.error != null) params.set('error', stripHash(link.error));
    if (link.map === true) params.set('map', '1');
  }
  const qs = params.toString();
  return qs === '' ? '' : `?${qs}`;
}

/**
 * Point the address bar at `link` without navigating or adding a history
 * entry. Next keeps useSearchParams() in sync with history.replaceState.
 */
export function replaceErrorLink(
  link: ErrorLink | null,
  lang?: string | null,
): void {
  const search = withErrorLink(window.location.search, link, lang);
  // `null` state, as in the Next docs: Next only syncs replaceState calls that
  // do not carry its own router state.
  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}${search}${window.location.hash}`,
  );
}

export interface ResolvedErrorLink {
  fileName: string;
  fileUrl?: string;
  /** Rows to expand. Several when rows share a path but differ in message. */
  groupKeys: string[];
  /** The linked occurrence, when the link names one that still exists. */
  error?: FileError;
}

/** Find what a link points at in the current results, if it still exists. */
export function resolveErrorLink(
  files: FileGroupedErrors[],
  link: ErrorLink,
): ResolvedErrorLink | null {
  const fg = files.find((f) => f.fileName === link.file);
  if (fg == null) return null;
  if (link.error != null) {
    for (const group of fg.groups) {
      const occ = group.occurrences.find(
        (o) => stripHash(o.error.instancePath ?? '') === link.error,
      );
      if (occ != null) {
        return {
          fileName: fg.fileName,
          fileUrl: fg.fileUrl,
          groupKeys: [group.key],
          error: occ.error,
        };
      }
    }
  }
  const groupKeys =
    link.group == null
      ? []
      : fg.groups
          .filter((g) => stripHash(g.normalizedPath) === link.group)
          .map((g) => g.key);
  return { fileName: fg.fileName, fileUrl: fg.fileUrl, groupKeys };
}
