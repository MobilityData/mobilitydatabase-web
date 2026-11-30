import { badgeTargetLayer } from '../GbfsVisualizationMap.layers';
import { errorsByCoordinate, withErrorCounts } from './errorBadges';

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
  it('gives each marker the errors at its position, 0 when clean', () => {
    const errors = errorsByCoordinate({
      type: 'FeatureCollection',
      features: [point(-73.5, 45.5, { errorCount: 10 })],
    });
    const markers = withErrorCounts(
      {
        type: 'FeatureCollection',
        features: [point(-73.5, 45.5, { id: 'a' }), point(-73.6, 45.5)],
      },
      errors,
    );
    expect(markers.features.map((f) => f.properties?.error_count)).toEqual([
      10, 0,
    ]);
    expect(markers.features[0].properties?.id).toBe('a');
    // Found again on click from the marker's own properties, not its
    // (tile-rounded) clicked geometry.
    expect(
      errors.get(String(markers.features[0].properties?.error_key)),
    ).toEqual({ errorCount: 10 });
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
