// The allowed values behind an `enum` validation error, read from the JSON
// schema the validator returns with each file. Works for every GBFS version
// (1.0 to 3.x): none of the schemas use `$ref`, so the enum is reached by
// walking `properties` / `items` / `patternProperties` along the data path.

import { getPointerSegments, type JSONValue } from '../../errorDetailsUtils';

type SchemaNode = Record<string, unknown>;

const isNode = (v: unknown): v is SchemaNode =>
  v != null && typeof v === 'object' && !Array.isArray(v);

/** The validator sends each file's schema as a JSON string (or null). */
export function parseSchema(raw: unknown): SchemaNode | null {
  if (isNode(raw)) return raw;
  if (typeof raw !== 'string' || raw === '') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isNode(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function child(node: SchemaNode, seg: string): SchemaNode | null {
  const props = node.properties;
  if (isNode(props) && isNode(props[seg])) return props[seg];

  // gbfs.json (1.1 to 2.3) keys its feed lists by language: `data.en`.
  const patterns = node.patternProperties;
  if (isNode(patterns)) {
    for (const [pattern, sub] of Object.entries(patterns)) {
      try {
        if (isNode(sub) && new RegExp(pattern).test(seg)) return sub;
      } catch {
        // An invalid pattern can't match; try the next one.
      }
    }
  }

  const { items } = node;
  if (/^\d+$/.test(seg)) {
    if (isNode(items)) return items;
    if (Array.isArray(items)) {
      const item: unknown = items[Number(seg)];
      return isNode(item) ? item : null;
    }
  }

  if (isNode(node.additionalProperties)) return node.additionalProperties;
  // `if` / `then` / `anyOf` are deliberately not followed: the enum under
  // `vehicle_types[].if.propulsion_type` only decides which other fields are
  // required, not which values are allowed.
  return null;
}

/** The schema node describing the value at `pointer`, if there is one. */
export function schemaAt(
  schema: SchemaNode,
  pointer: string,
): SchemaNode | null {
  let node: SchemaNode | null = schema;
  for (const seg of getPointerSegments(pointer)) {
    if (node == null) return null;
    node = child(node, seg);
  }
  return node;
}

/**
 * ID lists the validator fills in from the feed's other files. The official
 * schemas never constrain these fields; when an enum is present, the
 * validator built it from the file named here.
 */
const ID_SOURCES: Record<string, { file: string; key: string }> = {
  vehicle_type_id: { file: 'vehicle_types.json', key: 'vehicle_type_id' },
  vehicle_type_ids: { file: 'vehicle_types.json', key: 'vehicle_type_id' },
  plan_id: { file: 'system_pricing_plans.json', key: 'plan_id' },
  pricing_plan_ids: { file: 'system_pricing_plans.json', key: 'plan_id' },
  default_pricing_plan_id: {
    file: 'system_pricing_plans.json',
    key: 'plan_id',
  },
  region_id: { file: 'system_regions.json', key: 'region_id' },
};

/**
 * Each station file's station_id list comes from the other one: an ID in
 * station_status must exist in station_information, and the reverse.
 */
function idSource(
  field: string,
  fileName: string | undefined,
): { file: string; key: string } | null {
  if (field === 'station_id') {
    const base = fileName?.replace(/\.json$/, '');
    if (base === 'station_status')
      return { file: 'station_information.json', key: 'station_id' };
    if (base === 'station_information')
      return { file: 'station_status.json', key: 'station_id' };
    return null;
  }
  return ID_SOURCES[field] ?? null;
}

export interface AllowedValues {
  /** Every allowed value, in schema order. */
  values: JSONValue[];
  /** Where the list comes from, for IDs defined in another file. */
  source: { file: string; key: string } | null;
}

export function allowedValuesAt(
  schema: SchemaNode | null,
  pointer: string,
  /** The file the error is in, for IDs whose source depends on it. */
  fileName?: string,
): AllowedValues | null {
  if (schema == null) return null;
  const node = schemaAt(schema, pointer);
  if (node == null || !Array.isArray(node.enum)) return null;
  const field = getPointerSegments(pointer)
    .filter((s) => !/^\d+$/.test(s))
    .at(-1);
  return {
    values: node.enum as JSONValue[],
    source: field != null ? idSource(field, fileName) : null,
  };
}

const label = (v: JSONValue): string =>
  typeof v === 'string' ? v : JSON.stringify(v);
const loose = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const next = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      prev = next;
    }
  }
  return row[b.length];
}

/** How far `found` is from `value`: 0 for a match ignoring case/punctuation. */
function closeness(found: string, value: JSONValue): number {
  const a = loose(found);
  const b = loose(label(value));
  if (a === b) return 0;
  return distance(a, b);
}

/** For ranking only: a value containing what was found (or the reverse)
 * reads as close, e.g. `scooter` → `scooter_seated`. */
function rank(found: string, value: JSONValue): number {
  const d = closeness(found, value);
  if (d === 0) return 0;
  const a = loose(found);
  const b = loose(label(value));
  // Containment only counts for real words: "3" sits inside "40-33" but
  // says nothing about it.
  const shorter = Math.min(a.length, b.length);
  return shorter >= 3 && (b.includes(a) || a.includes(b))
    ? Math.min(d, 1.5)
    : d;
}

/** The `n` allowed values closest to what was found, closest first. */
export function closestValues(
  found: string,
  values: JSONValue[],
  n: number,
): JSONValue[] {
  return values
    .map((v, i) => ({ v, i, d: rank(found, v) }))
    .sort((x, y) => x.d - y.d || x.i - y.i)
    .slice(0, n)
    .map((x) => x.v);
}

/**
 * The allowed value the producer most likely meant: the same value in a
 * different case (`KEY` → `key`, the 2.0 → 2.1 change), or a near typo.
 */
export function suggestValue(
  found: string,
  values: JSONValue[],
): JSONValue | null {
  const [best] = closestValues(found, values, 1);
  if (best === undefined || label(best) === found) return null;
  const d = closeness(found, best);
  const len = loose(found).length;
  return d === 0 || (d <= 2 && len >= 4 && d < len / 3) ? best : null;
}
