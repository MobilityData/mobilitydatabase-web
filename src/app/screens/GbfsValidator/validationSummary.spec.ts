import type { GbfsFeedData } from '../../services/gbfs/gbfs-feed-types';
import type { FileError, GbfsFile } from './errorGrouping';
import { feedDisplayName, summarizeValidation } from './validationSummary';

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

    it('counts one unique error for the same problem in two languages', () => {
      const files: GbfsFile[] = [
        {
          name: 'station_information',
          language: 'en',
          url: 'https://example.com/en/station_information.json',
          errors: [err('/data/stations/0/name')],
        },
        {
          name: 'station_information',
          language: 'fr',
          url: 'https://example.com/fr/station_information.json',
          errors: [err('/data/stations/1/name')],
        },
      ];
      const summary = summarizeValidation(files, undefined);
      expect(summary.numberOfErrors).toBe(2);
      expect(summary.uniqueErrorCount).toBe(1);
    });

    it('falls back to N/A and reports a valid feed when there is nothing wrong', () => {
      const summary = summarizeValidation([], undefined);
      expect(summary.gbfsVersion).toBe('N/A');
      expect(summary.validatorVersion).toBe('N/A');
      expect(summary.isValidFeed).toBe(true);
    });
  });

  describe('summarizeValidation across languages', () => {
    it('counts each language copy with an error as failing', () => {
      const files: GbfsFile[] = [
        {
          name: 'station_information',
          language: 'en',
          errors: [err('/data/stations/0/name')],
          systemErrors: [],
        },
        {
          name: 'station_information',
          language: 'fr',
          errors: [err('/data/stations/0/name')],
          systemErrors: [],
        },
      ];
      const summary = summarizeValidation(files, undefined);
      expect(summary.numberOfErrors).toBe(1);
      expect(summary.validFileCount).toBe(0);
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
