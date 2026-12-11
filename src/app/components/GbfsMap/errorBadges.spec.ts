import { badgeTargetLayer } from '../GbfsVisualizationMap.layers';
import {
  errorCountsByRecord,
  errorsByCoordinate,
  withErrorCounts,
} from './errorBadges';

const point = (
  lon: number,
  lat: number,
  properties: Record<string, unknown> = {},
): GeoJSON.Feature<GeoJSON.Point> => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lon, lat] },
  properties,
});

describe('errorBadges', () => {
  it('gives each marker its own error count, 0 when clean', () => {
    const errorsGeoJSON = {
      type: 'FeatureCollection' as const,
      features: [
        point(-73.5, 45.5, {
          errorCount: 1,
          _errors: JSON.stringify([{ recordKey: 'vehicle:0' }]),
        }),
      ],
    };
    const errors = errorsByCoordinate(errorsGeoJSON);
    const markers = withErrorCounts(
      {
        type: 'FeatureCollection',
        features: [
          point(-73.5, 45.5, { id: 'a', record_key: 'vehicle:0' }),
          // Same position, no errors of its own: no badge.
          point(-73.5, 45.5, { id: 'b', record_key: 'vehicle:1' }),
          point(-73.6, 45.5, { record_key: 'vehicle:2' }),
        ],
      },
      errorCountsByRecord(errorsGeoJSON),
    );
    expect(markers.features.map((f) => f.properties?.error_count)).toEqual([
      1, 0, 0,
    ]);
    expect(markers.features[0].properties?.id).toBe('a');
    expect(markers.features[1].properties?.error_key).toBe('');
    // Found again on click from the marker's own properties, not its
    // (tile-rounded) clicked geometry.
    expect(
      errors.get(String(markers.features[0].properties?.error_key))?.errorCount,
    ).toBe(1);
  });

  it('treats a click on a badge as a click on what it sits on', () => {
    expect(badgeTargetLayer('stations-physical-error-badge')).toBe(
      'stations-physical-unclustered',
    );
    expect(badgeTargetLayer('stations-virtual-error-badge-c2-count')).toBe(
      'stations-virtual-cluster',
    );
    expect(badgeTargetLayer('vehicles-cargo_bicycle-error-badge-c1')).toBe(
      'vehicles-cluster-cargo_bicycle',
    );
    expect(badgeTargetLayer('geofencing-fill')).toBe('geofencing-fill');
  });
});
