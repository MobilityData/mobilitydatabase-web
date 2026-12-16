import type { GroupedError } from './errorGrouping';

export interface ErrorRowLabel {
  /** The field the error is about, e.g. `is_installed`; null at the root. */
  field: string | null;
  /** What is wrong with it, without the path prefix. */
  message: string;
  /** The normalized data path without the leading `#/`, e.g. `data/stations/*`. */
  path: string;
}

// Messages that name the offending key themselves, because the error's path
// points at the parent object (e.g. `#/data/stations/3: required key [name]
// not found`).
const KEY_IN_MESSAGE = /^(?:required key|extraneous key) \[([^\]]+)\]/;

/** The validator's message, trimmed and phrased for people. */
export function cleanMessage(message: string): string {
  return message
    .replace(/^[#\s:]+/, '')
    .replace(/^expected type: (.+?), found: (.+)$/, 'expected $1, found $2')
    .trim();
}

/**
 * How one grouped validation error is labelled in the results list: the field
 * first (it is what tells otherwise identical messages apart), then the
 * message, then the full path for reference.
 */
export function errorRowLabel(
  group: Pick<GroupedError, 'normalizedPath' | 'message'>,
): ErrorRowLabel {
  const message = cleanMessage(group.message);
  const path = group.normalizedPath.replace(/^#?\/?/, '');
  const keyInMessage = message.match(KEY_IN_MESSAGE);
  if (keyInMessage != null) {
    return { field: keyInMessage[1], message, path };
  }
  const segments = path
    .split('/')
    .filter((s) => s !== '' && s !== '*' && s !== 'data');
  return { field: segments.at(-1) ?? null, message, path };
}
