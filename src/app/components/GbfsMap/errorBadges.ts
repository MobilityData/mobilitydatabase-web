// Validation errors are drawn as badges on the station or vehicle marker
// they belong to. The error overlay (buildErrorGeoJSON) groups errors by
// coordinate; these helpers hand each marker its count and errors.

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
 * The markers with an `error_count` each (0 when clean), which their badge
 * shows and their cluster sums, and an `error_key` for finding their errors
 * on click. The key is kept as a property because the geometry MapLibre
 * returns for a clicked feature is rounded to its tile grid, so it no longer
 * matches the error's coordinates.
 */
export function withErrorCounts(
  markers: PointCollection,
  errors: Map<string, Record<string, unknown>>,
): PointCollection {
  return {
    ...markers,
    features: markers.features.map((f) => {
      const key = coordinateKey(f.geometry.coordinates);
      const count = Number(errors.get(key)?.errorCount) || 0;
      return {
        ...f,
        properties: {
          ...f.properties,
          error_count: count,
          error_key: count > 0 ? key : '',
        },
      };
    }),
  };
}
