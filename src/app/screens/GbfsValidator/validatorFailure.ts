/**
 * A plain-language reading of a failed validation, from the saga's error text
 * ("Validator error 429 Too Many Requests: {...}"). The raw text stays
 * available as the details; this is the sentence shown first.
 */
export function describeValidatorFailure(text: string): string {
  const status = /^Validator error (\d{3})/.exec(text)?.[1];
  const detail = (() => {
    const json = text.slice(text.indexOf('{'));
    try {
      const parsed = JSON.parse(json) as Record<string, unknown>;
      const d = parsed.details ?? parsed.message ?? parsed.error;
      return typeof d === 'string' ? d : null;
    } catch {
      return null;
    }
  })();
  const code = status != null ? Number(status) : null;
  if (code === 429) {
    return 'The validator is busy right now (too many requests). Wait a minute, then retry.';
  }
  if (code === 401 || code === 403) {
    return `The feed refused access (HTTP ${code}). If it needs credentials, use "Validate another feed" and tick "Requires Authentication".`;
  }
  if (code === 404 || code === 410) {
    return `The feed's gbfs.json could not be found (HTTP ${code}). Check the URL.`;
  }
  if (code != null && code >= 500) {
    return `The validator ran into an internal error on this feed (HTTP ${code}).${
      detail != null ? ` ${detail}` : ''
    }`;
  }
  if (/system errors/i.test(text)) {
    return 'None of the feed’s files could be loaded, so there is nothing to validate.';
  }
  return detail ?? 'We couldn’t validate the feed at the URL above.';
}
