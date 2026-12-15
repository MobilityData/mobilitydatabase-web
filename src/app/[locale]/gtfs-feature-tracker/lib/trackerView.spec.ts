import type { Consumer, Feature } from '../components/types';
import {
  countAdopted,
  defaultComparison,
  featureMatchesQuery,
  groupConsumersByType,
  hasDifferences,
  orderByFirstContribution,
} from './trackerView';

function consumer(
  id: string,
  type: string,
  updates: string[],
  lastUpdate = '',
): Consumer {
  return { id, name: id, type, lastUpdate, logoUrl: '', updates };
}

const consumers = [
  consumer('Google', 'Journey Planner', ['2026-05-08']),
  consumer('transitapp', 'Journey Planner', ['2025-11-23', '2026-10-28']),
  consumer('motis', 'Open Source Journey Planner', ['2025-11-19']),
  consumer('Rome2Rio', 'Journey Planner', ['2026-07-09']),
  consumer('aubin', '', [], '2026-03-06'),
];

function feature(
  name: string,
  statuses: Record<string, string>,
  details: Record<string, string> = {},
): Feature {
  const support: Feature['support'] = {};
  for (const [id, rawStatus] of Object.entries(statuses)) {
    support[id] = { rawStatus, details: details[id] ?? '' };
  }
  return {
    name,
    category: 'Base',
    description: `${name} description`,
    documentationUrl: null,
    support,
  };
}

describe('orderByFirstContribution', () => {
  it('orders by the first updates_history date, falling back to last_update', () => {
    expect(orderByFirstContribution(consumers).map((c) => c.id)).toEqual([
      'motis',
      'transitapp',
      'aubin',
      'Google',
      'Rome2Rio',
    ]);
  });
});

describe('groupConsumersByType', () => {
  it('puts larger categories first and files a blank type under Other', () => {
    const groups = groupConsumersByType(consumers);
    expect(groups.map((g) => g.type)).toEqual([
      'Journey Planner',
      'Open Source Journey Planner',
      'Other',
    ]);
    expect(groups[0].consumers.map((c) => c.id)).toEqual([
      'transitapp',
      'Google',
      'Rome2Rio',
    ]);
  });
});

describe('defaultComparison', () => {
  it('starts with the first two consumers of the largest category', () => {
    expect(defaultComparison(consumers)).toEqual(['transitapp', 'Google']);
  });

  it('returns nothing when the sheet could not be loaded', () => {
    expect(defaultComparison([])).toEqual([]);
  });
});

describe('countAdopted', () => {
  it('counts full and partial support, not plans or refusals', () => {
    const features = [
      feature('A', { Google: 'YES - for every feed' }),
      feature('B', { Google: 'Some fields are ignored' }),
      feature('C', { Google: 'Integration planned' }),
      feature('D', { Google: 'NO - Integration not planned' }),
      feature('E', {}),
    ];
    expect(countAdopted(features, 'Google')).toBe(2);
  });
});

describe('featureMatchesQuery', () => {
  const stops = feature(
    'Stops',
    { Google: 'YES - for every feed', motis: 'N/A' },
    { Google: 'level_id is ignored', motis: 'tts_stop_name used' },
  );

  it('matches the name, the description and notes of compared consumers only', () => {
    expect(featureMatchesQuery(stops, '', ['Google'])).toBe(true);
    expect(featureMatchesQuery(stops, 'stop', ['Google'])).toBe(true);
    expect(featureMatchesQuery(stops, 'description', ['Google'])).toBe(true);
    expect(featureMatchesQuery(stops, 'LEVEL_ID', ['Google'])).toBe(true);
    expect(featureMatchesQuery(stops, 'tts_stop_name', ['Google'])).toBe(false);
    expect(featureMatchesQuery(stops, 'tts_stop_name', ['motis'])).toBe(true);
  });
});

describe('hasDifferences', () => {
  it('compares statuses as displayed', () => {
    const same = feature('A', {
      Google: 'YES - for every feed',
      transitapp: 'YES - FOR EVERY FEED',
    });
    const differs = feature('B', {
      Google: 'YES - for every feed',
      transitapp: 'YES - for some feeds',
    });
    expect(hasDifferences(same, ['Google', 'transitapp'])).toBe(false);
    expect(hasDifferences(differs, ['Google', 'transitapp'])).toBe(true);
    expect(hasDifferences(same, ['Google'])).toBe(true);
  });
});
