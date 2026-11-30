// Pure helpers for the error details dialog: pretty-print a GBFS file into
// addressable lines (each knows its JSON pointer), find the lines an error
// points at, and turn the validator's message into structured facts.

import {
  getMissingKeyFromMessage,
  getPointerSegments,
  resolveJsonPointer,
  type JSONValue,
} from '../../errorDetailsUtils';
import { removePathFromMessage, type FileError } from '../../errorGrouping';

import {
  allowedValuesAt,
  parseSchema,
  suggestValue,
  type AllowedValues,
} from './schemaEnum';

export type { JSONValue };

export type TokenKind =
  | 'key'
  | 'str'
  | 'num'
  | 'bool'
  | 'null'
  | 'punct'
  | 'summary'
  | 'missing';

export interface Token {
  kind: TokenKind;
  text: string;
}

export interface JsonLine {
  depth: number;
  /** Pointer of the value this line shows, opens or closes ('' = root). */
  pointer: string;
  role: 'value' | 'open' | 'close' | 'missing';
  tokens: Token[];
}

const escapeSegment = (s: string): string =>
  s.replace(/~/g, '~0').replace(/\//g, '~1');

/** `#/data/stations/3` → `/data/stations/3`; `#` → ''. */
export const toPointer = (instancePath: string | undefined): string =>
  (instancePath ?? '').replace(/^#/, '').replace(/\/$/, '');

const isAncestorOrSelf = (pointer: string, target: string): boolean =>
  pointer === target || target.startsWith(`${pointer}/`);

const isInside = (pointer: string, target: string): boolean =>
  pointer.startsWith(`${target}/`);

function scalarToken(v: JSONValue): Token {
  if (v === null) return { kind: 'null', text: 'null' };
  if (typeof v === 'string') return { kind: 'str', text: JSON.stringify(v) };
  if (typeof v === 'number') return { kind: 'num', text: String(v) };
  return { kind: 'bool', text: v === true ? 'true' : 'false' };
}

/** A short human label for a collapsed object, e.g. `station 12 · Berri`. */
function objectHint(obj: Record<string, JSONValue>): string | null {
  const id =
    obj.station_id ??
    obj.vehicle_id ??
    obj.bike_id ??
    obj.alert_id ??
    obj.plan_id ??
    obj.vehicle_type_id ??
    obj.region_id ??
    obj.id;
  const name = displayName(obj.name);
  const parts = [
    typeof id === 'string' || typeof id === 'number' ? String(id) : null,
    name,
  ].filter((p): p is string => p != null && p !== '');
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** GBFS names are strings (v2) or localized arrays (v3). */
export function displayName(name: JSONValue | undefined): string | null {
  if (typeof name === 'string') return name;
  if (Array.isArray(name)) {
    const first = name[0];
    if (first != null && typeof first === 'object' && !Array.isArray(first)) {
      const text = first.text;
      return typeof text === 'string' ? text : null;
    }
  }
  return null;
}

export interface FormatOptions {
  /** The error's pointer: containers on its path are never collapsed. */
  focus?: string;
  /** Collapse other containers with more entries than this. */
  collapseOver?: number;
  /** For `required` errors: a ghost line for the absent key. */
  missingKey?: string | null;
  /** Pointer prefix of `root` when formatting a subtree. */
  basePointer?: string;
}

export function formatJsonLines(
  root: JSONValue,
  options: FormatOptions = {},
): JsonLine[] {
  const {
    focus,
    collapseOver = Number.POSITIVE_INFINITY,
    missingKey,
    basePointer = '',
  } = options;
  const lines: JsonLine[] = [];

  const emit = (
    value: JSONValue,
    pointer: string,
    depth: number,
    prefix: Token[],
    comma: boolean,
  ): void => {
    const tail: Token[] = comma ? [{ kind: 'punct', text: ',' }] : [];
    if (value === null || typeof value !== 'object') {
      lines.push({
        depth,
        pointer,
        role: 'value',
        tokens: [...prefix, scalarToken(value), ...tail],
      });
      return;
    }
    const isArr = Array.isArray(value);
    const entries: Array<[string, JSONValue]> = isArr
      ? value.map((v, i) => [String(i), v])
      : Object.entries(value);
    const [open, close] = isArr ? ['[', ']'] : ['{', '}'];
    const onPath =
      focus != null &&
      (isAncestorOrSelf(pointer, focus) || isInside(pointer, focus));
    const ghost =
      missingKey != null && focus === pointer && !isArr ? missingKey : null;

    if (entries.length === 0 && ghost == null) {
      lines.push({
        depth,
        pointer,
        role: 'value',
        tokens: [...prefix, { kind: 'punct', text: open + close }, ...tail],
      });
      return;
    }
    if (!onPath && entries.length > collapseOver) {
      const hint = isArr ? null : objectHint(value);
      lines.push({
        depth,
        pointer,
        role: 'value',
        tokens: [
          ...prefix,
          { kind: 'punct', text: open },
          {
            kind: 'summary',
            text: isArr
              ? ` … ${entries.length.toLocaleString('en')} items `
              : ` … ${hint ?? `${entries.length} keys`} `,
          },
          { kind: 'punct', text: close },
          ...tail,
        ],
      });
      return;
    }
    lines.push({
      depth,
      pointer,
      role: 'open',
      tokens: [...prefix, { kind: 'punct', text: open }],
    });
    entries.forEach(([k, v], i) => {
      const child = `${pointer}/${escapeSegment(k)}`;
      const keyTokens: Token[] = isArr
        ? []
        : [
            { kind: 'key', text: JSON.stringify(k) },
            { kind: 'punct', text: ': ' },
          ];
      emit(v, child, depth + 1, keyTokens, i < entries.length - 1 || !!ghost);
    });
    if (ghost != null) {
      lines.push({
        depth: depth + 1,
        pointer: `${pointer}/${escapeSegment(ghost)}`,
        role: 'missing',
        tokens: [
          { kind: 'key', text: JSON.stringify(ghost) },
          { kind: 'punct', text: ': ' },
          { kind: 'missing', text: 'missing' },
        ],
      });
    }
    lines.push({
      depth,
      pointer,
      role: 'close',
      tokens: [{ kind: 'punct', text: close }, ...tail],
    });
  };

  emit(root, basePointer, 0, [], false);
  return lines;
}

export interface LineRange {
  start: number;
  end: number;
}

/** The lines showing `pointer`: one line, or an open…close block. */
export function lineRange(
  lines: JsonLine[],
  pointer: string,
): LineRange | null {
  const start = lines.findIndex(
    (l) => l.pointer === pointer && l.role !== 'close',
  );
  if (start < 0) return null;
  if (lines[start].role !== 'open') return { start, end: start };
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].pointer === pointer && lines[i].role === 'close') {
      return { start, end: i };
    }
  }
  return { start, end: start };
}

/** The lines an error should light up (the missing-key ghost wins). */
export function targetRange(
  lines: JsonLine[],
  pointer: string,
  missingKey: string | null,
): LineRange | null {
  if (missingKey != null) {
    const ghost = lines.findIndex((l) => l.role === 'missing');
    if (ghost >= 0) return { start: ghost, end: ghost };
  }
  return lineRange(lines, pointer);
}

/**
 * The record an error belongs to — the first array item on its path
 * (`/data/stations/12` for `/data/stations/12/is_installed`), or its parent
 * object when there is none.
 */
export function recordPointer(pointer: string): string {
  const segs = getPointerSegments(pointer);
  const idx = segs.findIndex((s) => /^\d+$/.test(s));
  if (idx >= 0) return `/${segs.slice(0, idx + 1).join('/')}`;
  return segs.length <= 1 ? '' : `/${segs.slice(0, -1).join('/')}`;
}

export interface RecordInfo {
  pointer: string;
  /** e.g. `Station 12` */
  title: string;
  /** e.g. `Berri / Ontario` */
  name: string | null;
  id: string | null;
}

const singular = (collection: string): string => {
  const s = collection.replace(/_/g, ' ');
  if (s.endsWith('ies')) return `${s.slice(0, -3)}y`;
  if (s.endsWith('s')) return s.slice(0, -1);
  return s;
};

export function recordInfo(
  json: JSONValue,
  pointer: string,
  fileName: string,
): RecordInfo {
  const rec = recordPointer(pointer);
  const segs = getPointerSegments(rec);
  const last = segs.at(-1);
  const value = resolveJsonPointer(json, rec);
  const obj =
    value != null && typeof value === 'object' && !Array.isArray(value)
      ? value
      : null;
  if (last != null && /^\d+$/.test(last) && segs.length >= 2) {
    const collection = singular(segs[segs.length - 2]);
    const idRaw =
      obj?.station_id ??
      obj?.vehicle_id ??
      obj?.bike_id ??
      obj?.alert_id ??
      obj?.plan_id ??
      obj?.vehicle_type_id ??
      obj?.region_id;
    return {
      pointer: rec,
      title: `${collection.charAt(0).toUpperCase()}${collection.slice(1)} #${last}`,
      name: displayName(obj?.name ?? undefined),
      id:
        typeof idRaw === 'string' || typeof idRaw === 'number'
          ? String(idRaw)
          : null,
    };
  }
  return {
    pointer: rec,
    // Not inside a record (e.g. `/data`): the file is the clearest name.
    title: `${fileName}.json`,
    name: null,
    id: null,
  };
}

// ─── Error facts ─────────────────────────────────────────────────────────────

export interface ErrorFacts {
  keyword: string;
  pointer: string;
  schemaPath: string;
  /** The field at fault (`is_installed`), or the missing key. */
  field: string | null;
  /** The validator's message without the path prefix. */
  problem: string;
  found?: string;
  foundNote?: string;
  expected?: string;
  expectedNote?: string;
  missingKey: string | null;
  /** A concrete replacement for the offending value, when one is obvious. */
  suggestion?: string;
  /**
   * Set when the live file no longer matches what the validator saw at this
   * path (the dialog fetches the file again). Says what changed.
   */
  drift?: string;
  /** For enum errors: the allowed values, from the file's schema. */
  allowed?: AllowedValues;
}

const formatValue = (v: JSONValue | undefined): string =>
  v === undefined ? '—' : JSON.stringify(v);

export function errorFacts(
  error: FileError,
  json: JSONValue | null,
  /** The file's JSON schema, as the validator returns it (a string). */
  schema: unknown = null,
  /** The file the error is in (e.g. `station_status`). */
  fileName?: string,
): ErrorFacts {
  const pointer = toPointer(error.instancePath);
  const problem = removePathFromMessage(
    error.message ?? '',
    error.instancePath ?? '',
  )
    .replace(/^[#\s:]+/, '')
    .trim();
  const missingKey = getMissingKeyFromMessage(error.message ?? '');
  const segs = getPointerSegments(pointer).filter((s) => !/^\d+$/.test(s));
  const facts: ErrorFacts = {
    keyword: error.keyword ?? '',
    pointer,
    schemaPath: error.schemaPath ?? '',
    field: missingKey ?? segs.at(-1) ?? null,
    problem,
    missingKey,
  };
  const value = json != null ? resolveJsonPointer(json, pointer) : undefined;

  const type = problem.match(/expected type: (\w+), found: (\w+)/i);
  if (type != null) {
    facts.found = formatValue(value);
    facts.foundNote = type[2];
    facts.expected = type[1];
    if (/boolean/i.test(type[1]) && (value === 0 || value === 1)) {
      facts.suggestion = value === 1 ? 'true' : 'false';
      facts.expectedNote = 'true or false';
    } else if (/string/i.test(type[1]) && typeof value === 'number') {
      facts.suggestion = JSON.stringify(String(value));
    } else if (
      /(number|integer)/i.test(type[1]) &&
      typeof value === 'string' &&
      value.trim() !== '' &&
      !Number.isNaN(Number(value))
    ) {
      facts.suggestion = String(Number(value));
    }
    return facts;
  }
  // The value may be empty: `: is not a valid enum value` for "".
  const enumMatch = problem.match(/^\s*(.*?)\s*is not a valid enum value/i);
  if (enumMatch != null) {
    // The validator's own value wins: the live file may have changed since.
    const reported = enumMatch[1];
    facts.found = JSON.stringify(reported);
    facts.foundNote = 'Not in the allowed list';
    const isReported = (v: JSONValue | undefined): boolean =>
      v !== undefined &&
      (typeof v === 'string' ? v : JSON.stringify(v)) === reported;
    if (json != null && value !== undefined && !isReported(value)) {
      // Arrays can be reordered between fetches (BIXI's rental_methods):
      // point at the reported value among its siblings when it is there.
      const cut = pointer.lastIndexOf('/');
      const parentPointer = pointer.slice(0, Math.max(0, cut));
      const index = pointer.slice(cut + 1);
      const parent = resolveJsonPointer(json, parentPointer);
      const moved =
        Array.isArray(parent) && /^\d+$/.test(index)
          ? parent.findIndex(isReported)
          : -1;
      if (moved >= 0) {
        facts.pointer = `${parentPointer}/${moved}`;
        facts.drift = `The file has changed since it was validated: ${facts.found} has moved from [${index}] to [${moved}].`;
      } else {
        facts.drift = `The file has changed since it was validated: this spot now holds ${formatValue(value)}, not ${facts.found}.`;
      }
    }
    const allowed = allowedValuesAt(parseSchema(schema), pointer, fileName);
    if (allowed != null) {
      facts.allowed = allowed;
      const suggestion = suggestValue(reported, allowed.values);
      if (suggestion != null) facts.suggestion = JSON.stringify(suggestion);
    } else {
      facts.expected = 'one of the allowed values';
      facts.expectedNote = 'listed in the GBFS spec for this field';
    }
    return facts;
  }
  const min = problem.match(/^(\S+) is not greater or equal to (\S+)/i);
  if (min != null) {
    facts.found = min[1];
    facts.expected = `≥ ${min[2]}`;
    const ts = Number(min[2]);
    if (/last_reported|last_updated|time/i.test(pointer) && ts > 1e9) {
      facts.expectedNote = `a Unix timestamp after ${new Date(ts * 1000)
        .toISOString()
        .slice(0, 10)}`;
      facts.foundNote = 'Looks like a duration, not a timestamp';
    }
    return facts;
  }
  const max = problem.match(/^(\S+) is not less or equal to (\S+)/i);
  if (max != null) {
    facts.found = max[1];
    facts.expected = `≤ ${max[2]}`;
    return facts;
  }
  if (missingKey != null) {
    facts.found = 'Not present';
    facts.expected = `"${missingKey}"`;
    facts.expectedNote = 'required by the GBFS spec';
    return facts;
  }
  const pattern = problem.match(/string \[(.*)\] does not match pattern (.+)/i);
  if (pattern != null) {
    facts.found = JSON.stringify(pattern[1]);
    facts.expected = `a string matching ${pattern[2]}`;
    return facts;
  }
  if (value !== undefined) facts.found = formatValue(value);
  return facts;
}
