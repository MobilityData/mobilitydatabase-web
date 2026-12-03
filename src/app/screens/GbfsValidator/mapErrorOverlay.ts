import type { ValidationResult } from '../../store/gbfs-validator-reducer';
import type {
  GbfsFeedData,
  GbfsStationWithStatus,
  GbfsVehicle,
} from '../../services/gbfs/gbfs-feed-types';
import { hasPosition } from '../../services/gbfs/gbfs-feed-parser';
import { withoutLanguageRepeats, type GbfsFile } from './errorGrouping';

/**
 * The files whose errors can be placed on the map: those of the language it
 * loaded. Errors point at indices in their own file, and another language's
 * copy can list records in another order. When the map's language is not
 * among the files' (labels differ), all are kept rather than none.
 */
export function filesOnMap(
  files: GbfsFile[],
  feedData: GbfsFeedData,
): GbfsFile[] {
  const language = feedData.language;
  if (language == null || !files.some((f) => f.language === language)) {
    return files;
  }
  return files.filter((f) => f.language == null || f.language === language);
}

/**
 * Maps validation errors to geographic locations (stations/vehicles) so
 * they can be displayed as an overlay on the GBFS map.
 *
 * Parses instancePath from errors like `/data/stations/3/name` to find
 * the affected station at index 3 and create an error marker at its location.
 */
export function buildErrorGeoJSON(
  validationResult: ValidationResult,
  feedData: GbfsFeedData,
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const errorsByLocation = new Map<
    string,
    {
      lat: number;
      lon: number;
      errors: Array<{
        keyword: string;
        message: string;
        instancePath: string;
        fileName: string;
        fileUrl: string;
        /** The marker the error belongs to (see recordKey). */
        recordKey: string;
      }>;
    }
  >();

  // Each distinct error once, not once per language copy of its file.
  const files = withoutLanguageRepeats(
    filesOnMap(validationResult.summary?.files ?? [], feedData),
  );

  for (const file of files) {
    if (file.errors == null || file.errors.length === 0) continue;

    for (const error of file.errors) {
      const path = error.instancePath ?? '';
      const location = resolveErrorLocation(path, file.name ?? '', feedData);
      if (location == null) continue;

      const key = `${location.lat.toFixed(6)},${location.lon.toFixed(6)}`;
      const entry = {
        keyword: error.keyword ?? '',
        message: error.message ?? '',
        instancePath: path,
        fileName: file.name ?? '',
        fileUrl: file.url ?? '',
        recordKey: location.recordKey,
      };
      const existing = errorsByLocation.get(key);
      if (existing != null) {
        existing.errors.push(entry);
      } else {
        errorsByLocation.set(key, {
          lat: location.lat,
          lon: location.lon,
          errors: [entry],
        });
      }
    }
  }

  const features: Array<GeoJSON.Feature<GeoJSON.Point>> = [];
  errorsByLocation.forEach((loc) => {
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [loc.lon, loc.lat],
      },
      properties: {
        errorCount: loc.errors.length,
        _errors: JSON.stringify(loc.errors),
        _raw: JSON.stringify({ errors: loc.errors }),
      },
    });
  });

  return { type: 'FeatureCollection', features };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

interface ErrorLocation {
  lat: number;
  lon: number;
  /** The marker the error belongs to (see recordKey). */
  recordKey: string;
}

/**
 * The key a map marker and its errors share: the record's index in
 * feedData.stations or feedData.vehicles, so co-located records stay apart.
 */
export function recordKey(kind: 'station' | 'vehicle', index: number): string {
  return `${kind}:${index}`;
}

// station_id → index in feedData.stations, built once per parsed feed.
const stationIndexCache = new WeakMap<GbfsFeedData, Map<string, number>>();

function stationIndexById(feedData: GbfsFeedData): Map<string, number> {
  let byId = stationIndexCache.get(feedData);
  if (byId == null) {
    byId = new Map(feedData.stations.map((s, i) => [s.station_id, i]));
    stationIndexCache.set(feedData, byId);
  }
  return byId;
}

/**
 * The station a file index points at. station_information indices are
 * feedData.stations indices; station_status can list stations in another
 * order, so its indices go through the station_id at that index.
 */
export function stationAtFileIndex(
  fileName: string,
  index: number,
  feedData: GbfsFeedData,
): { station: GbfsStationWithStatus; index: number } | null {
  let i: number | undefined = index;
  if (fileName === 'station_status' && feedData.stationStatusIds != null) {
    const id = feedData.stationStatusIds[index];
    i = id != null ? stationIndexById(feedData).get(id) : undefined;
  } else if (
    fileName !== 'station_status' &&
    fileName !== 'station_information'
  ) {
    return null;
  }
  const station = i != null ? feedData.stations[i] : undefined;
  return station != null && i != null ? { station, index: i } : null;
}

/** The vehicle a free_bike_status / vehicle_status index points at. */
export function vehicleAtFileIndex(
  fileName: string,
  index: number,
  feedData: GbfsFeedData,
): GbfsVehicle | null {
  if (fileName !== 'free_bike_status' && fileName !== 'vehicle_status') {
    return null;
  }
  return feedData.vehicles[index] ?? null;
}

/**
 * Check whether a validation error can be located on the map.
 * Returns the lat/lon if resolvable, null otherwise.
 */
export function getErrorLocation(
  instancePath: string,
  fileName: string,
  feedData: GbfsFeedData,
): ErrorLocation | null {
  return resolveErrorLocation(instancePath, fileName, feedData);
}

/**
 * Attempt to resolve an error's instancePath to a geographic location.
 * Handles paths like:
 *   /data/stations/3/name → station index 3
 *   /data/bikes/5/lat → vehicle index 5
 *   /data/vehicles/2/vehicle_type_id → vehicle index 2
 */
function resolveErrorLocation(
  instancePath: string,
  fileName: string,
  feedData: GbfsFeedData,
): ErrorLocation | null {
  // Match patterns like /data/stations/N/... or /stations/N/...
  const stationMatch = instancePath.match(/\/?(?:data\/)?stations\/(\d+)/);
  if (stationMatch != null) {
    const hit = stationAtFileIndex(
      fileName,
      parseInt(stationMatch[1], 10),
      feedData,
    );
    if (hit != null && hasPosition(hit.station)) {
      return {
        lat: hit.station.lat,
        lon: hit.station.lon,
        recordKey: recordKey('station', hit.index),
      };
    }
  }

  // Match patterns like /data/bikes/N/... or /data/vehicles/N/...
  const vehicleMatch = instancePath.match(
    /\/?(?:data\/)?(?:bikes|vehicles)\/(\d+)/,
  );
  if (vehicleMatch != null) {
    const idx = parseInt(vehicleMatch[1], 10);
    const vehicle = vehicleAtFileIndex(fileName, idx, feedData);
    if (vehicle != null && hasPosition(vehicle)) {
      return {
        lat: vehicle.lat,
        lon: vehicle.lon,
        recordKey: recordKey('vehicle', idx),
      };
    }
  }

  return null;
}
