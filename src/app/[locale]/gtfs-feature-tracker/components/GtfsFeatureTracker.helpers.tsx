import type { ReactElement } from 'react';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import ContrastIcon from '@mui/icons-material/Contrast';
import ScheduleIcon from '@mui/icons-material/Schedule';
import RemoveCircleOutlineIcon from '@mui/icons-material/RemoveCircleOutline';
import type {
  GtfsFieldMeta,
  MdLinkToken,
  UrlToken,
  FileToken,
  FieldToken,
  TextToken,
  Token,
} from './types';
import { getStatusLevel, type StatusLevel } from '../lib/status';

// Many of these helper functions are based on parsing freeform text from the CSV, so they include some normalization and best-effort handling of unexpected values
// Once the data will come from the database with a well-defined schema, some of these parsing/normalization functions can be simplified or removed

export { getStatusText } from '../lib/status';

/**
 * One distinct icon per level, so the matrix reads without any text:
 * a filled check, a half-filled circle, a clock, a cross, a dash.
 */
export function getLevelIcon(level: StatusLevel, size = 20): ReactElement {
  switch (level) {
    case 'full':
      return <CheckCircleIcon color='success' sx={{ fontSize: size }} />;
    case 'partial':
      return <ContrastIcon color='warning' sx={{ fontSize: size }} />;
    case 'planned':
      return <ScheduleIcon color='info' sx={{ fontSize: size }} />;
    case 'none':
      return <CancelIcon color='error' sx={{ fontSize: size }} />;
    default:
      return (
        <RemoveCircleOutlineIcon
          sx={{ fontSize: size, color: 'text.disabled' }}
        />
      );
  }
}

export function getStatusIcon(raw: string, size = 20): ReactElement {
  return getLevelIcon(getStatusLevel(raw), size);
}

export function formatDate(dateStr: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function tokenizeDetail(
  text: string,
  knownFields: ReadonlyMap<string, GtfsFieldMeta>,
): Token[] {
  if (!text) return [];
  const tokens: Array<MdLinkToken | UrlToken | FileToken | FieldToken> = [];

  // 1. Markdown links [label](url)
  const mdRe = /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = mdRe.exec(text)) !== null) {
    tokens.push({
      type: 'mdlink',
      label: m[1],
      url: m[2],
      start: m.index,
      end: m.index + m[0].length,
    });
  }

  // 2. Bare URLs
  const urlRe = /https?:\/\/[^\s,)]+/g;
  while ((m = urlRe.exec(text)) !== null) {
    const overlaps = tokens.some(
      (t) => m!.index >= t.start && m!.index < t.end,
    );
    if (!overlaps)
      tokens.push({
        type: 'url',
        value: m[0],
        start: m.index,
        end: m.index + m[0].length,
      });
  }

  // 3. .txt file names
  const fileRe = /\b[a-z_]+\.txt\b/g;
  while ((m = fileRe.exec(text)) !== null) {
    const overlaps = tokens.some(
      (t) => m!.index >= t.start && m!.index < t.end,
    );
    if (!overlaps)
      tokens.push({
        type: 'file',
        value: m[0],
        start: m.index,
        end: m.index + m[0].length,
      });
  }

  // 4. Known GTFS field names
  const fieldRe = /\b[a-z][a-z0-9_]*[a-z0-9]\b|\b[a-z]{2,}\b/g;
  while ((m = fieldRe.exec(text)) !== null) {
    if (!knownFields.has(m[0])) continue;
    const overlaps = tokens.some(
      (t) => m!.index >= t.start && m!.index < t.end,
    );
    if (!overlaps)
      tokens.push({
        type: 'field',
        value: m[0],
        start: m.index,
        end: m.index + m[0].length,
      });
  }

  tokens.sort((a, b) => a.start - b.start);

  const segments: Token[] = [];
  let cursor = 0;
  for (const tok of tokens) {
    if (tok.start > cursor)
      segments.push({ type: 'text', value: text.slice(cursor, tok.start) });
    segments.push(tok);
    cursor = tok.end;
  }
  if (cursor < text.length)
    segments.push({ type: 'text', value: text.slice(cursor) });
  return segments;
}

/** "Learn more:", "see", "(", ... left dangling once a bare URL is lifted out. */
const LINK_LEAD_IN =
  /\s*(?:(?:learn more|more info(?:rmation)?|see more|see)\s*(?:here|at|in)?\s*)?[:(]?\s*$/i;

/**
 * Lifts bare URLs out of a consumer note so they render as clearly labelled
 * buttons to the consumer's own documentation, instead of inline "Learn more"
 * links. Markdown links stay inline: their label already says where they go.
 */
export function splitDocLinks(segments: Token[]): {
  inline: Token[];
  links: string[];
} {
  const inline: Token[] = [];
  const links: string[] = [];
  // Set when a lifted URL sat inside parentheses, so the ")" after it goes too.
  let dropCloseParen = false;

  for (const segment of segments) {
    if (segment.type !== 'url') {
      let current: Token = segment;
      if (segment.type === 'text') {
        current = {
          type: 'text',
          value: dropCloseParen
            ? segment.value.replace(/^\s*\)/, '')
            : segment.value,
        };
      }
      dropCloseParen = false;
      const previous = inline[inline.length - 1];
      if (current.type === 'text' && previous?.type === 'text') {
        previous.value += current.value;
      } else {
        inline.push(current);
      }
      continue;
    }

    const url = segment.value.replace(/[.;:]+$/, '');
    if (!links.includes(url)) links.push(url);
    const previous = inline[inline.length - 1];
    if (previous?.type === 'text') {
      dropCloseParen = /\(\s*$/.test(previous.value);
      previous.value = previous.value.replace(LINK_LEAD_IN, '');
    }
  }

  const cleaned: Token[] = [];
  for (const segment of inline) {
    if (segment.type !== 'text') {
      cleaned.push(segment);
      continue;
    }
    const value = (segment as TextToken).value.replace(/[ \t]+([.,;:])/g, '$1');
    if (value.trim() !== '') cleaned.push({ type: 'text', value });
  }
  const last = cleaned[cleaned.length - 1];
  if (last?.type === 'text') last.value = last.value.replace(/[\s:]+$/, '');
  return { inline: cleaned, links };
}

/** "https://www.example.org/docs" -> "example.org". */
export function linkLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
