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
 *     &issue=type-1k9x2m                      (which error at that path)
 *     &map=1                                  (…shown on the map instead)
 *
 * Paths are stored without the validator's leading `#`. Several errors can
 * share a path (a station missing both `name` and `lat`), so `issue` names
 * the error: its keyword, readable, plus a short hash of its message.
 */
export interface ErrorLink {
  file: string;
  group?: string;
  error?: string;
  issue?: string;
  map?: boolean;
}

const LINK_PARAMS = ['file', 'group', 'error', 'issue', 'map'] as const;

/** 32-bit FNV-1a, as 6 base-36 characters: short, stable, not secret. */
function shortHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36).padStart(7, '0').slice(-6);
}

/**
 * The `issue` id of an error, e.g. `required-0k3f9a`: its keyword, so the
 * link says what kind of problem it is, and a hash of its message, so two
 * errors at the same path get different ids.
 */
export function errorIssueId(
  error: Pick<FileError, 'keyword' | 'message'>,
): string {
  const kind =
    (error.keyword ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'error';
  return `${kind}-${shortHash(`${error.keyword ?? ''}|${error.message ?? ''}`)}`;
}

/**
 * Whether `error` is the occurrence `link` names. Links from before `issue`
 * existed match on the path alone.
 */
export function matchesErrorLink(error: FileError, link: ErrorLink): boolean {
  if (link.error == null) return false;
  if (stripHash(error.instancePath ?? '') !== link.error) return false;
  return link.issue == null || errorIssueId(error) === link.issue;
}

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
  const issue = params.get('issue') ?? undefined;
  return {
    file,
    group,
    error,
    ...(issue != null ? { issue } : {}),
    map: params.get('map') === '1',
  };
}

/**
 * `search` with the error link replaced by `link` (or removed when null).
 * Every other parameter is kept, `AutoDiscoveryUrl`, `lang` and `system` (the
 * open system of an aggregate feed) included.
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
    if (link.issue != null) params.set('issue', link.issue);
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
  replaceSearch(withErrorLink(window.location.search, link, lang));
}

function replaceSearch(search: string): void {
  // `null` state, as in the Next docs: Next only syncs replaceState calls that
  // do not carry its own router state.
  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}${search}${window.location.hash}`,
  );
}

/**
 * `search` showing `system` of an aggregate feed (none when null). The error
 * link goes: it points into the previous system's files.
 */
export function withSystem(search: string, system: string | null): string {
  const params = new URLSearchParams(withErrorLink(search, null));
  if (system == null) params.delete('system');
  else params.set('system', system);
  const qs = params.toString();
  return qs === '' ? '' : `?${qs}`;
}

/** Point the address bar at a system, as replaceErrorLink does at an error. */
export function replaceSystem(system: string | null): void {
  replaceSearch(withSystem(window.location.search, system));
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
      const occ = group.occurrences.find((o) =>
        matchesErrorLink(o.error, link),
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
