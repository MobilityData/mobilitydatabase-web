import type { GbfsVehicleType } from '../../services/gbfs/gbfs-feed-types';
import {
  groupErrors,
  parseErrors,
  rawData,
  stationFacts,
  vehicleFacts,
  vehicleNoun,
  zoneVerdict,
} from './popupFacts';

const types: GbfsVehicleType[] = [
  { vehicle_type_id: '1', form_factor: 'bicycle', _raw: {} },
  {
    vehicle_type_id: '2',
    form_factor: 'bicycle',
    propulsion_type: 'electric_assist',
    _raw: {},
  },
];

const error = (path: string, message: string): Record<string, string> => ({
  keyword: 'type',
  instancePath: path,
  message: `${path}: ${message}`,
  fileName: 'station_status',
  fileUrl: '',
});

describe('popupFacts', () => {
  it('groups a spot’s errors by field and problem, most frequent first', () => {
    const errors = parseErrors({
      _errors: JSON.stringify([
        error(
          '#/data/stations/2/is_renting',
          'expected type: Boolean, found: Integer',
        ),
        error(
          '#/data/stations/2/is_installed',
          'expected type: Boolean, found: Integer',
        ),
        error(
          '#/data/stations/2/is_installed',
          'expected type: Boolean, found: Integer',
        ),
      ]),
    });
    const groups = groupErrors(errors);
    expect(groups.map((g) => [g.field, g.count])).toEqual([
      ['is_installed', 2],
      ['is_renting', 1],
    ]);
    expect(groups[0].message).toBe('expected Boolean, found Integer');
  });

  it('reads a station, naming its vehicle types', () => {
    const s = stationFacts(
      {
        name: 'Berry St at King St',
        bikes_available: 6,
        docks_available: 17,
        capacity: 23,
        is_renting: true,
        vehicle_types_available: JSON.stringify([
          { vehicle_type_id: '1', count: 3 },
          { vehicle_type_id: '2', count: 3 },
        ]),
      },
      types,
    );
    expect([s.bikes, s.docks, s.capacity, s.renting]).toEqual([
      6,
      17,
      23,
      true,
    ]);
    expect(s.types).toEqual([
      { label: 'Bicycle', count: 3 },
      { label: 'Electric assist bicycle', count: 3 },
    ]);
  });

  it('reads a vehicle, with battery as a percentage', () => {
    const v = vehicleFacts(
      { vehicle_type_id: '2', battery: 0.82, range_meters: -1 },
      types,
    );
    expect(v.label).toBe('Electric assist bicycle');
    expect(v.battery).toBeCloseTo(82);
    expect(v.rangeKm).toBeNull();
  });

  it('sums a zone’s first rule up in one word', () => {
    const rule = {
      ride_start_allowed: true,
      ride_end_allowed: false,
      ride_through_allowed: true,
    };
    expect(zoneVerdict(rule)).toBe('restricted');
    expect(
      zoneVerdict({
        ride_start_allowed: false,
        ride_end_allowed: false,
        ride_through_allowed: false,
      }),
    ).toBe('forbidden');
  });

  it('shows a station’s information and status records together', () => {
    expect(
      JSON.parse(
        rawData({
          _raw: '{"station_id":"a"}',
          _raw_status: '{"num_bikes_available":2}',
        }),
      ),
    ).toEqual({
      station_information: { station_id: 'a' },
      station_status: { num_bikes_available: 2 },
    });
    expect(
      JSON.parse(rawData({ _raw: '{"bike_id":"b"}', _raw_status: '{}' })),
    ).toEqual({
      bike_id: 'b',
    });
  });

  it('counts bikes for bike share and vehicles otherwise', () => {
    expect(vehicleNoun(types)).toBe('bike');
    expect(vehicleNoun([])).toBe('bike');
    expect(
      vehicleNoun([
        { vehicle_type_id: 's', form_factor: 'scooter_standing', _raw: {} },
      ]),
    ).toBe('vehicle');
  });
});
