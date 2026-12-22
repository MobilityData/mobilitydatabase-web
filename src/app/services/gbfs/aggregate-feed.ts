/** A file as listed by auto-discovery or by the validator's report. */
interface ListedFile {
  name?: string;
  url?: string;
}

/**
 * Whether `files` (of one language) describe several systems. Every system
 * must publish system_information, so a feed that lists it at more than one
 * URL aggregates systems, e.g. one per city.
 */
export function isAggregateFeed(files: ListedFile[]): boolean {
  let first: string | undefined;
  for (const { name, url } of files) {
    if (name !== 'system_information' || url == null) continue;
    if (first != null && url !== first) return true;
    first = url;
  }
  return false;
}
