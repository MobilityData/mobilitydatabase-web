import type {
  Consumer,
  Feature,
  FeatureSupport,
  GtfsFieldMeta,
  RecentAdoption,
} from '../components/types';

/**
 * Everything in this module is a pure transformation of the published Google
 * Sheet tabs into the shapes the tracker UI renders. No value displayed by the
 * tracker is hardcoded here: adding a consumer, renaming one, swapping a logo
 * or introducing a new consumer category is a sheet edit, not a code change.
 */

/** How far back a history entry still counts as a recent adoption. */
export const RECENT_ADOPTION_WINDOW_MONTHS = 6;

/**
 * Statuses that mean the consumer actually reads the feature. Deliberately
 * wider than `isStatusSupported` (which backs the category progress bars):
 * going from "N/A" to "Some fields are ignored" is still an adoption.
 */
export function isAdoptedStatus(raw: string): boolean {
  const normalized = raw.toLowerCase().trim();
  return (
    normalized.startsWith('yes') ||
    normalized === 'some fields are ignored' ||
    normalized === 'partial integration'
  );
}

/** Normalizes a consumer id so sheet tabs can disagree on case and spacing. */
export function normalizeConsumerKey(id: string): string {
  return id.toLowerCase().replace(/\s+/g, '');
}

/** Fallback display name for a consumer with no `consumer_public_label`. */
function titleCaseFromId(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

export function buildConsumers(
  consumerRows: Array<Record<string, string>>,
): Consumer[] {
  const consumers: Consumer[] = [];
  const seen = new Set<string>();

  for (const row of consumerRows) {
    const id = (row.consumer ?? '').trim();
    if (id === '') continue;

    const key = normalizeConsumerKey(id);
    if (seen.has(key)) continue;
    seen.add(key);

    const label = (row.consumer_public_label ?? '').trim();
    consumers.push({
      id,
      name: label !== '' ? label : titleCaseFromId(id),
      type: (row.type ?? '').trim(),
      lastUpdate: (row.last_update ?? '').trim(),
      logoUrl: (row.logo_url ?? '').trim(),
    });
  }

  return consumers;
}

/** The distinct consumer categories present in the sheet, in sheet order. */
export function collectConsumerTypes(consumers: Consumer[]): string[] {
  const types: string[] = [];
  for (const consumer of consumers) {
    if (consumer.type !== '' && !types.includes(consumer.type)) {
      types.push(consumer.type);
    }
  }
  return types;
}

interface ConsumerColumns {
  use: string;
  details: string | null;
}

/**
 * Resolves the `{consumer}_use` / `{consumer}_details` column pair for one
 * consumer. Matching is case-insensitive, and the details column is taken as
 * the column immediately following the `_use` column so that a typo in the
 * header (the sheet currently ships `Pantorgaph_details`) does not silently
 * drop every detail for that consumer.
 */
export function resolveConsumerColumns(
  headers: string[],
  consumerId: string,
): ConsumerColumns | null {
  const key = normalizeConsumerKey(consumerId);
  const useIndex = headers.findIndex(
    (header) =>
      header.toLowerCase().endsWith('_use') &&
      normalizeConsumerKey(header.slice(0, -'_use'.length)) === key,
  );
  if (useIndex === -1) return null;

  const exactDetails = headers.find(
    (header) =>
      header.toLowerCase().endsWith('_details') &&
      normalizeConsumerKey(header.slice(0, -'_details'.length)) === key,
  );
  if (exactDetails !== undefined) {
    return { use: headers[useIndex], details: exactDetails };
  }

  // No exact match: fall back to the column immediately after `_use`, as long
  // as it is a details column that no other consumer already owns.
  const useColumnKeys = new Set(
    headers
      .filter((header) => header.toLowerCase().endsWith('_use'))
      .map((header) => normalizeConsumerKey(header.slice(0, -'_use'.length))),
  );
  const neighbour = headers[useIndex + 1];
  const neighbourIsOrphanDetails =
    neighbour !== undefined &&
    neighbour.toLowerCase().endsWith('_details') &&
    !useColumnKeys.has(
      normalizeConsumerKey(neighbour.slice(0, -'_details'.length)),
    );

  return {
    use: headers[useIndex],
    details: neighbourIsOrphanDetails ? neighbour : null,
  };
}

/**
 * Consumers in display order: the column order of the features tab first
 * (that is the curated left-to-right order of the matrix), then any consumer
 * declared in the consumers tab that has no columns yet.
 */
export function orderConsumersByFeatureColumns(
  consumers: Consumer[],
  headers: string[],
): Consumer[] {
  const columnOrder = headers
    .filter((header) => header.toLowerCase().endsWith('_use'))
    .map((header) => normalizeConsumerKey(header.slice(0, -'_use'.length)));

  const rank = new Map<string, number>();
  columnOrder.forEach((key, index) => {
    if (!rank.has(key)) rank.set(key, index);
  });

  return [...consumers].sort((a, b) => {
    const rankA =
      rank.get(normalizeConsumerKey(a.id)) ?? Number.MAX_SAFE_INTEGER;
    const rankB =
      rank.get(normalizeConsumerKey(b.id)) ?? Number.MAX_SAFE_INTEGER;
    return rankA - rankB;
  });
}

export function buildFeatures(
  featureRows: Array<Record<string, string>>,
  consumers: Consumer[],
  docsUrlFallback: Record<string, string>,
): Feature[] {
  if (featureRows.length === 0) return [];

  const headers = Object.keys(featureRows[0]);
  const columnsByConsumer = new Map<string, ConsumerColumns | null>();
  for (const consumer of consumers) {
    columnsByConsumer.set(
      consumer.id,
      resolveConsumerColumns(headers, consumer.id),
    );
  }

  return featureRows.map((row) => {
    const support: Record<string, FeatureSupport> = {};
    for (const consumer of consumers) {
      const columns = columnsByConsumer.get(consumer.id) ?? null;
      support[consumer.id] = {
        rawStatus: columns === null ? '' : (row[columns.use] ?? '').trim(),
        details:
          columns?.details == null ? '' : (row[columns.details] ?? '').trim(),
      };
    }

    const name = (row.Feature ?? '').trim();
    // `documentation_url` is optional: add the column to the sheet and it wins
    // over the built-in map, so new features need no code change either.
    const sheetDocsUrl = (row.documentation_url ?? '').trim();

    return {
      name,
      category: (row.Type ?? '').trim() !== '' ? row.Type.trim() : 'Other',
      description: (row.Description ?? '').trim(),
      documentationUrl:
        sheetDocsUrl !== '' ? sheetDocsUrl : (docsUrlFallback[name] ?? null),
      support,
    };
  });
}

export function buildFields(
  fieldRows: Array<Record<string, string>>,
): GtfsFieldMeta[] {
  const fields: GtfsFieldMeta[] = [];
  const seen = new Set<string>();

  for (const row of fieldRows) {
    const name = (row.field_name ?? '').trim();
    if (name === '' || seen.has(name)) continue;
    seen.add(name);

    fields.push({
      name,
      fileName: (row.file_name ?? '').trim(),
      module: (row.gtfs_module ?? '').trim(),
      presence: (row.presence ?? '').trim(),
      description: (row.description ?? '').trim(),
    });
  }

  return fields;
}

function parseSheetDate(value: string): number {
  const time = new Date(`${value.trim()}T00:00:00Z`).getTime();
  return Number.isNaN(time) ? Number.NaN : time;
}

/**
 * Finds the consumer/feature pairs whose support flipped from "not adopted" to
 * "adopted" between the two most recent snapshots of the history tab, within
 * the recency window.
 *
 * A pair with a single snapshot is skipped on purpose: the first snapshot of a
 * consumer is a baseline, not an adoption event, and treating it as one would
 * mark every feature of a newly added consumer as "recently adopted".
 */
export function buildRecentAdoptions(
  historyRows: Array<Record<string, string>>,
  now: Date,
  windowMonths: number = RECENT_ADOPTION_WINDOW_MONTHS,
): RecentAdoption[] {
  const cutoff = new Date(now.getTime());
  cutoff.setUTCMonth(cutoff.getUTCMonth() - windowMonths);
  const cutoffTime = cutoff.getTime();

  const snapshots = new Map<
    string,
    {
      consumerId: string;
      featureName: string;
      entries: Array<{ time: number; date: string; use: string }>;
    }
  >();

  for (const row of historyRows) {
    const consumerId = (row.consumer ?? '').trim();
    const featureName = (row.Feature ?? '').trim();
    const date = (row.date ?? '').trim();
    if (consumerId === '' || featureName === '' || date === '') continue;

    const time = parseSheetDate(date);
    if (Number.isNaN(time)) continue;

    const key = `${normalizeConsumerKey(consumerId)}|${featureName.toLowerCase()}`;
    const bucket = snapshots.get(key);
    if (bucket === undefined) {
      snapshots.set(key, {
        consumerId,
        featureName,
        entries: [{ time, date, use: (row.use ?? '').trim() }],
      });
    } else {
      bucket.entries.push({ time, date, use: (row.use ?? '').trim() });
    }
  }

  const adoptions: RecentAdoption[] = [];
  for (const { consumerId, featureName, entries } of snapshots.values()) {
    if (entries.length < 2) continue;

    entries.sort((a, b) => a.time - b.time);
    const latest = entries[entries.length - 1];
    const previous = entries[entries.length - 2];

    if (latest.time < cutoffTime) continue;
    if (!isAdoptedStatus(latest.use)) continue;
    if (isAdoptedStatus(previous.use)) continue;

    adoptions.push({ consumerId, featureName, date: latest.date });
  }

  return adoptions;
}

/** Key used to look a recent adoption up from a rendered cell. */
export function recentAdoptionKey(
  consumerId: string,
  featureName: string,
): string {
  return `${normalizeConsumerKey(consumerId)}|${featureName.toLowerCase()}`;
}
