import { buildGbfsFeedData } from './gbfs-feed-parser';

const systemInfo = (
  version: string,
  data: Record<string, unknown>,
): ReturnType<typeof buildGbfsFeedData>['systemInfo'] =>
  buildGbfsFeedData({
    autoDiscovery: { version, data: {} },
    systemInfo: { version, data },
  }).systemInfo;

describe('buildGbfsFeedData system information', () => {
  it('reads localized names in v3.0', () => {
    const info = systemInfo('3.0', {
      system_id: 'brasilia',
      name: [{ text: 'Bike Brasília', language: 'pt' }],
      operator: [{ text: 'Tembici', language: 'pt' }],
    });
    expect(info?.name).toBe('Bike Brasília');
    expect(info?.operator).toBe('Tembici');
  });

  it('keeps plain string names before v3.0', () => {
    const info = systemInfo('2.2', { name: 'BIXI Montréal', operator: 'BIXI' });
    expect(info?.name).toBe('BIXI Montréal');
    expect(info?.operator).toBe('BIXI');
  });
});

describe('buildGbfsFeedData station status', () => {
  const build = (
    status: Record<string, unknown>,
  ): ReturnType<typeof buildGbfsFeedData> =>
    buildGbfsFeedData({
      autoDiscovery: { version: '3.0', data: { feeds: [] } },
      stationInfo: {
        data: { stations: [{ station_id: 'a', lat: 45.5, lon: -73.5 }] },
      },
      stationStatus: { data: { stations: [{ station_id: 'a', ...status }] } },
    });

  it('reads the v3.0 num_vehicles_available count', () => {
    const [station] = build({ num_vehicles_available: 7 }).stations;
    expect(station.status?.num_bikes_available).toBe(7);
  });

  it('keeps the legacy num_bikes_available count', () => {
    const [station] = build({ num_bikes_available: 3 }).stations;
    expect(station.status?.num_bikes_available).toBe(3);
  });

  it('treats legacy 0/1 flags as booleans', () => {
    const [station] = build({
      is_installed: 0,
      is_renting: 0,
      is_returning: 1,
    }).stations;
    expect(station.status?.is_installed).toBe(false);
    expect(station.status?.is_renting).toBe(false);
    expect(station.status?.is_returning).toBe(true);
  });

  it("keeps station_status's own order of station ids", () => {
    const data = buildGbfsFeedData({
      autoDiscovery: { version: '2.3', data: {} },
      stationInfo: {
        data: {
          stations: [
            { station_id: 'a', lat: 1, lon: 1 },
            { station_id: 'b', lat: 2, lon: 2 },
          ],
        },
      },
      stationStatus: {
        data: { stations: [{ station_id: 'b' }, { station_id: 'a' }] },
      },
    });
    expect(data.stationStatusIds).toEqual(['b', 'a']);
  });
});

describe('buildGbfsFeedData geofencing rules', () => {
  const rules = (
    rule: Record<string, unknown>,
  ): Array<Record<string, unknown>> =>
    buildGbfsFeedData({
      autoDiscovery: { version: '2.2', data: {} },
      geofencingZones: {
        data: {
          geofencing_zones: {
            type: 'FeatureCollection',
            features: [{ type: 'Feature', properties: { rules: [rule] } }],
          },
        },
      },
    }).geofencingZones?.features[0].properties.rules as unknown as Array<
      Record<string, unknown>
    >;

  it('falls back to the v2.2 ride_allowed', () => {
    const [rule] = rules({ ride_allowed: false, ride_through_allowed: true });
    expect(rule.ride_start_allowed).toBe(false);
    expect(rule.ride_end_allowed).toBe(false);
  });

  it('prefers the v2.3+ split fields', () => {
    const [rule] = rules({
      ride_allowed: false,
      ride_start_allowed: true,
      ride_end_allowed: false,
    });
    expect(rule.ride_start_allowed).toBe(true);
    expect(rule.ride_end_allowed).toBe(false);
  });
});
