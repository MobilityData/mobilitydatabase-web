import type { GbfsFeedData } from '../../services/gbfs/gbfs-feed-types';
import type { GbfsFile } from './errorGrouping';
import { filesOnMap } from './mapErrorOverlay';
import {
  isInLanguage,
  pickReportLanguage,
  reportLanguages,
} from './reportLanguage';

jest.mock('next/navigation', () => ({ useSearchParams: jest.fn() }));

const file = (name: string, language?: string): GbfsFile => ({
  name,
  ...(language != null ? { language } : {}),
  errors: [],
  systemErrors: [],
});

const feedData = (language?: string): GbfsFeedData => ({
  version: '2.2',
  language,
  stations: [],
  vehicles: [],
  vehicleTypes: [],
  pricingPlans: [],
});

describe('reportLanguage', () => {
  it('lists the languages of the files, sorted', () => {
    expect(
      reportLanguages([file('a', 'fr'), file('b', 'en'), file('c', 'fr')]),
    ).toEqual(['en', 'fr']);
  });

  it('picks the URL language, then the locale, English, the first', () => {
    expect(pickReportLanguage(['en', 'fr'], 'fr', 'en')).toBe('fr');
    expect(pickReportLanguage(['en', 'fr'], 'de', 'fr')).toBe('fr');
    expect(pickReportLanguage(['de', 'en-CA'], '', 'fr')).toBe('en-CA');
    expect(pickReportLanguage(['de', 'nl'], '', 'fr')).toBe('de');
    expect(pickReportLanguage([], '', 'en')).toBe('');
  });

  it('keeps language-less files in every language', () => {
    expect(isInLanguage(file('a'), 'fr')).toBe(true);
    expect(isInLanguage(file('a', 'en'), 'fr')).toBe(false);
    expect(isInLanguage(file('a', 'en'), '')).toBe(true);
  });
});

describe('filesOnMap', () => {
  const files = [file('gbfs'), file('s', 'en'), file('s', 'fr')];

  it('keeps the files of the language the map loaded', () => {
    expect(filesOnMap(files, feedData('fr'))).toEqual([
      file('gbfs'),
      file('s', 'fr'),
    ]);
  });

  it('keeps every file when the map language is unknown or unmatched', () => {
    expect(filesOnMap(files, feedData())).toEqual(files);
    expect(filesOnMap(files, feedData('de'))).toEqual(files);
  });
});
