/**
 * Rules for user-supplied HTTP headers sent with GBFS feed requests ("custom
 * headers" authentication, e.g. an API key). They mirror the GBFS validator's
 * own checks (gbfs-validator-java CustomHeadersAuth), so the form flags a
 * header before the validator would reject the request with a 400, and the
 * map proxy applies the same rules server-side.
 */

export interface CustomHeader {
  key: string;
  value: string;
}

export type CustomHeaderError =
  | 'invalidName'
  | 'restrictedName'
  | 'invalidValue';

/** RFC 9110 token characters: the only ones allowed in a header name. */
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/** Anything but tab, printable ASCII and U+0080-U+00FF: Fetch refuses it. */
const INVALID_VALUE = /[^\t\x20-\x7e\x80-\xff]/;

/** Connection and framing headers the HTTP client manages itself. */
const RESTRICTED_HEADERS = new Set([
  'host',
  'content-length',
  'transfer-encoding',
  'connection',
  'keep-alive',
  'proxy-connection',
  'upgrade',
  'te',
  'trailer',
  'expect',
]);

/**
 * Why a header would be rejected, or undefined when it is valid. A row whose
 * key is empty is not an error: it is skipped (see `toRequestHeaders`).
 */
export function getCustomHeaderError(
  header: CustomHeader,
): CustomHeaderError | undefined {
  const key = header.key.trim();
  if (key === '') return undefined;
  if (!HEADER_NAME.test(key)) return 'invalidName';
  if (RESTRICTED_HEADERS.has(key.toLowerCase())) {
    return 'restrictedName';
  }
  if (INVALID_VALUE.test(header.value)) return 'invalidValue';
  return undefined;
}

/**
 * The rows to send: those with a key, keys trimmed. Header names are
 * case-insensitive, so when a name is repeated only its last row is kept, as
 * the validator does. Fetch would join their values with a comma instead.
 */
export function toRequestHeaders(headers: CustomHeader[]): CustomHeader[] {
  const byName = new Map<string, CustomHeader>();
  for (const header of headers) {
    const key = header.key.trim();
    if (key !== '') {
      byName.set(key.toLowerCase(), { key, value: header.value });
    }
  }
  return [...byName.values()];
}

/**
 * Whether the headers can be sent: at least one row has a key, and every
 * such row is valid.
 */
export function areCustomHeadersValid(headers: CustomHeader[]): boolean {
  return (
    toRequestHeaders(headers).length > 0 &&
    headers.every((h) => getCustomHeaderError(h) === undefined)
  );
}

/**
 * `base` with `overrides` applied, header names compared case-insensitively,
 * so a custom header replaces a default one (e.g. Accept) instead of being
 * sent alongside it.
 */
export function mergeHeaders(
  base: Record<string, string>,
  overrides: Record<string, string>,
): Record<string, string> {
  const overridden = new Set(
    Object.keys(overrides).map((name) => name.toLowerCase()),
  );
  return {
    ...Object.fromEntries(
      Object.entries(base).filter(
        ([name]) => !overridden.has(name.toLowerCase()),
      ),
    ),
    ...overrides,
  };
}
