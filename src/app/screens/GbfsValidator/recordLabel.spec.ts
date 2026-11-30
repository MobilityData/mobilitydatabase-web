import type { GbfsFeedData } from '../../services/gbfs/gbfs-feed-types';
import type { FileError } from './errorGrouping';
import { recordLabel, reportedValue } from './recordLabel';

const feed = {
  version: '2.2',
  stations: [
    {
      station_id: 'a',
      name: 'Clark / Ontario',
      lat: 45.5,
      lon: -73.5,
      _raw: {},
    },
  ],
  vehicles: [],
  vehicleTypes: [
    { vehicle_type_id: '7', form_factor: 'bicycle', name: 'Iconic', _raw: {} },
  ],
  pricingPlans: [],
} as unknown as GbfsFeedData;

const fileError = (
  keyword: string,
  instancePath: string,
  message: string,
): FileError => ({
  keyword,
  instancePath,
  schemaPath: '',
  message: `${instancePath}: ${message}`,
});

describe('recordLabel', () => {
  it('names a station by its index, once the feed has loaded', () => {
    const path = '#/data/stations/0/is_installed';
    expect(recordLabel('station_status', path, null)).toEqual({
      title: 'Station #0',
      name: null,
    });
    expect(recordLabel('station_status', path, feed)).toEqual({
      title: 'Station #0',
      name: 'Clark / Ontario',
    });
  });

  it('names a vehicle type', () => {
    expect(
      recordLabel('vehicle_types', '#/data/vehicle_types/0/form_factor', feed)
        .name,
    ).toBe('Iconic');
  });

  it('falls back to the file for file-level errors', () => {
    expect(recordLabel('system_information', '#', feed).title).toBe(
      'system_information.json',
    );
  });
});

describe('reportedValue', () => {
  it('reads the rejected value from enum and range messages', () => {
    expect(
      reportedValue(
        fileError(
          'enum',
          '#/data/stations/0/rental_methods/0',
          'KEY is not a valid enum value',
        ),
      ),
    ).toBe('KEY');
    expect(
      reportedValue(
        fileError(
          'minimum',
          '#/data/stations/3/last_reported',
          '86400 is not greater or equal to 1450155600',
        ),
      ),
    ).toBe('86400');
  });

  it('has nothing to report for type errors', () => {
    expect(
      reportedValue(
        fileError(
          'type',
          '#/data/stations/0/is_installed',
          'expected type: Boolean, found: Integer',
        ),
      ),
    ).toBeNull();
  });
});
