// Validation errors are drawn as badges on the station or vehicle marker
// they belong to. The error overlay (buildErrorGeoJSON) groups errors by
// coordinate for the popup, and tags each with its record; these helpers
// hand each marker its own count and the errors at its position.

type PointCollection = GeoJSON.FeatureCollection<GeoJSON.Point>;

/** The key shared by a marker and the errors at its position. */
export function coordinateKey(coordinates: GeoJSON.Position): string {
  return `${coordinates[0].toFixed(6)},${coordinates[1].toFixed(6)}`;
}

/** Each error location's properties (errorCount, _errors), by coordinate. */
export function errorsByCoordinate(
  errors: PointCollection | null,
): Map<string, Record<string, unknown>> {
  const byKey = new Map<string, Record<string, unknown>>();
  for (const f of errors?.features ?? []) {
    byKey.set(coordinateKey(f.geometry.coordinates), f.properties ?? {});
  }
  return byKey;
}

/**
 * How many errors each record has, by record key (see recordKey in
 * mapErrorOverlay). Counted per record, not per coordinate, so co-located
 * stations or vehicles each show only their own errors.
 */
export function errorCountsByRecord(
  errors: PointCollection | null,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const f of errors?.features ?? []) {
    const raw = f.properties?._errors;
    if (typeof raw !== 'string') continue;
    let list: unknown;
    try {
      list = JSON.parse(raw);
    } catch {
      continue;
    }
    if (!Array.isArray(list)) continue;
    for (const e of list as Array<{ recordKey?: unknown }>) {
      if (typeof e.recordKey !== 'string') continue;
      counts.set(e.recordKey, (counts.get(e.recordKey) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * The markers with an `error_count` each (0 when clean), which their badge
 * shows and their cluster sums, and an `error_key` for finding the errors at
 * their position on click. The key is kept as a property because the geometry
 * MapLibre returns for a clicked feature is rounded to its tile grid, so it
 * no longer matches the error's coordinates.
 */
export function withErrorCounts(
  markers: PointCollection,
  counts: Map<string, number>,
): PointCollection {
  return {
    ...markers,
    features: markers.features.map((f) => {
      const count = counts.get(String(f.properties?.record_key)) ?? 0;
      return {
        ...f,
        properties: {
          ...f.properties,
          error_count: count,
          error_key: count > 0 ? coordinateKey(f.geometry.coordinates) : '',
        },
      };
    }),
  };
}
