import type { GbfsFeedData } from '../../services/gbfs/gbfs-feed-types';
import type { FileError, GbfsFile } from './errorGrouping';
import {
  countErrorLocations,
  describeMapData,
  feedDisplayName,
  summarizeValidation,
} from './validationSummary';

const station = (
  id: string,
  lat: number,
  lon: number,
): GbfsFeedData['stations'][number] => ({
  station_id: id,
  name: id,
  lat,
  lon,
  _raw: {},
});

const feedData = (overrides: Partial<GbfsFeedData> = {}): GbfsFeedData => ({
  version: '2.2',
  stations: [station('s0', 45.5, -73.56), station('s1', 45.49, -73.58)],
  vehicles: [],
  vehicleTypes: [],
  pricingPlans: [],
  ...overrides,
});

const err = (instancePath: string, keyword = 'required'): FileError => ({
  instancePath,
  keyword,
  message: `${instancePath}: missing property`,
  schemaPath: '',
});

describe('validationSummary', () => {
  describe('summarizeValidation', () => {
    it('counts errors, system errors, unique groups and passing files', () => {
      const files: GbfsFile[] = [
        { name: 'gbfs', version: '2.2', errors: [], systemErrors: [] },
        {
          name: 'station_information',
          errors: [err('/data/stations/0/name'), err('/data/stations/1/name')],
          systemErrors: [],
        },
        {
          name: 'system_pricing_plans',
          errors: [],
          systemErrors: [{ error: 'timeout', message: 'timed out' }],
        },
      ];

      expect(summarizeValidation(files, '1.0.12')).toEqual({
        gbfsVersion: '2.2',
        numberOfErrors: 2,
        numberOfSystemErrors: 1,
        uniqueErrorCount: 1,
        isValidFeed: false,
        validatorVersion: '1.0.12',
        fileCount: 3,
        validFileCount: 1,
      });
    });

    it('falls back to N/A and reports a valid feed when there is nothing wrong', () => {
      const summary = summarizeValidation([], undefined);
      expect(summary.gbfsVersion).toBe('N/A');
      expect(summary.validatorVersion).toBe('N/A');
      expect(summary.isValidFeed).toBe(true);
    });
  });

  describe('countErrorLocations', () => {
    it('counts each coordinate once across language copies of a file', () => {
      const files: GbfsFile[] = [
        {
          name: 'station_information',
          language: 'en',
          errors: [err('/data/stations/0/name'), err('/data/stations/1/name')],
        },
        {
          name: 'station_information',
          language: 'fr',
          errors: [err('/data/stations/0/name')],
        },
        // Not locatable: the path does not point at a station or vehicle.
        { name: 'system_information', errors: [err('/data/name')] },
      ];

      expect(countErrorLocations(files, feedData())).toBe(2);
    });

    it('returns 0 until feed data is loaded', () => {
      expect(
        countErrorLocations(
          [
            {
              name: 'station_information',
              errors: [err('/data/stations/0/name')],
            },
          ],
          null,
        ),
      ).toBe(0);
    });
  });

  describe('describeMapData', () => {
    it('lists what the map will show', () => {
      expect(describeMapData(feedData(), false)).toBe('2 stations');
    });

    it('says when there is nothing to map yet', () => {
      expect(describeMapData(null, true)).toBe('Loading feed data…');
      expect(describeMapData(feedData({ stations: [] }), false)).toBe(
        'No mappable data',
      );
    });
  });

  describe('feedDisplayName', () => {
    it('prefers the system name, then the URL host', () => {
      const url = 'https://gbfs.example.com/gbfs/2-2/gbfs.json';
      expect(
        feedDisplayName(feedData({ systemInfo: { name: 'BIXI' } }), url),
      ).toBe('BIXI');
      expect(feedDisplayName(feedData(), url)).toBe('gbfs.example.com');
      expect(feedDisplayName(null, 'not a url')).toBe('not a url');
    });
  });
});
