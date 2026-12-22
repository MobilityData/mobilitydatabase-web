import {
  buildConsumers,
  buildFeatures,
  buildFields,
  buildRecentAdoptions,
  buildUpdateEvents,
  collectConsumerTypes,
  orderConsumersByFeatureColumns,
  parseUpdateHistory,
  resolveConsumerColumns,
} from './trackerSheet';
import { parseCSVText } from './csv';

const consumerRows = [
  {
    consumer: 'transitapp',
    type: 'Journey Planner',
    last_update: '2026-10-28',
    logo_url: 'https://example.org/transit.png',
    consumer_public_label: 'Transit',
  },
  {
    consumer: 'AxonVibe',
    type: 'Specialized Journey Planner',
    last_update: '2026-07-15',
    logo_url: 'https://axonvibe.example/favicon.svg',
    consumer_public_label: 'Axon Vibe',
  },
  {
    consumer: 'newcomer',
    type: 'Journey Planner',
    last_update: '',
    logo_url: '',
    consumer_public_label: '',
  },
];

describe('buildConsumers', () => {
  it('takes the display name from consumer_public_label', () => {
    const [transit, axon] = buildConsumers(consumerRows);
    expect(transit.name).toBe('Transit');
    expect(axon.name).toBe('Axon Vibe');
    expect(axon.logoUrl).toBe('https://axonvibe.example/favicon.svg');
  });

  it('falls back to the consumer id when no public label is set', () => {
    const consumers = buildConsumers(consumerRows);
    expect(consumers[2].name).toBe('Newcomer');
    expect(consumers[2].logoUrl).toBe('');
  });

  it('skips blank rows and collapses case/spacing variants of one consumer', () => {
    const consumers = buildConsumers([
      ...consumerRows,
      { consumer: '  ' },
      { consumer: 'Transit App', consumer_public_label: 'Spacing variant' },
      { consumer: 'TRANSITAPP', consumer_public_label: 'Case variant' },
      { consumer: 'citytransit', consumer_public_label: 'CityTransit' },
    ]);
    expect(consumers.map((c) => c.id)).toEqual([
      'transitapp',
      'AxonVibe',
      'newcomer',
      'citytransit',
    ]);
  });
});

describe('collectConsumerTypes', () => {
  it('returns the distinct categories declared in the sheet, in sheet order', () => {
    expect(collectConsumerTypes(buildConsumers(consumerRows))).toEqual([
      'Journey Planner',
      'Specialized Journey Planner',
    ]);
  });

  it('ignores consumers with no category', () => {
    expect(
      collectConsumerTypes(buildConsumers([{ consumer: 'x', type: '' }])),
    ).toEqual([]);
  });
});

describe('resolveConsumerColumns', () => {
  const headers = [
    'Feature',
    'Type',
    'Description',
    'google_use',
    'google_details',
    'Pantograph_use',
    'Pantorgaph_details',
    'CityTransit_use',
  ];

  it('matches the use/details pair case-insensitively', () => {
    expect(resolveConsumerColumns(headers, 'Google')).toEqual({
      use: 'google_use',
      details: 'google_details',
    });
  });

  it('falls back to the neighbouring details column when the header is misspelled', () => {
    expect(resolveConsumerColumns(headers, 'Pantograph')).toEqual({
      use: 'Pantograph_use',
      details: 'Pantorgaph_details',
    });
  });

  it('returns a null details column when the consumer has none', () => {
    expect(resolveConsumerColumns(headers, 'CityTransit')).toEqual({
      use: 'CityTransit_use',
      details: null,
    });
  });

  it('returns null for a consumer with no column at all', () => {
    expect(resolveConsumerColumns(headers, 'unknown')).toBeNull();
  });
});

describe('orderConsumersByFeatureColumns', () => {
  it('orders consumers by the feature matrix columns and appends the rest', () => {
    const consumers = buildConsumers(consumerRows);
    const ordered = orderConsumersByFeatureColumns(consumers, [
      'Feature',
      'AxonVibe_use',
      'transitapp_use',
    ]);
    expect(ordered.map((c) => c.id)).toEqual([
      'AxonVibe',
      'transitapp',
      'newcomer',
    ]);
  });
});

describe('buildFeatures', () => {
  const featureRows = parseCSVText(
    [
      'Feature,Type,Description,google_use,google_details,Pantograph_use,Pantorgaph_details',
      'Stops,Base,Where riders board,Some fields are ignored,"level_id is ignored",YES - for every feed,',
      'Levels,Pathways,Station levels,NO - Integration not planned,,YES - for some feeds,Partner agencies only',
    ].join('\n'),
  );
  const consumers = buildConsumers([
    { consumer: 'google', consumer_public_label: 'Google' },
    { consumer: 'Pantograph', consumer_public_label: 'Pantograph' },
    { consumer: 'absent', consumer_public_label: 'Absent' },
  ]);

  it('reads support through a misspelled details column', () => {
    const [, levels] = buildFeatures(featureRows, consumers, {});
    expect(levels.support.Pantograph).toEqual({
      rawStatus: 'YES - for some feeds',
      details: 'Partner agencies only',
    });
  });

  it('leaves a consumer with no columns blank rather than dropping it', () => {
    const [stops] = buildFeatures(featureRows, consumers, {});
    expect(stops.support.absent).toEqual({ rawStatus: '', details: '' });
  });

  it('falls back to the built-in documentation map', () => {
    const [stops] = buildFeatures(featureRows, consumers, {
      Stops: 'https://gtfs.org/#stopstxt',
    });
    expect(stops.documentationUrl).toBe('https://gtfs.org/#stopstxt');
  });

  it('prefers a documentation_url column from the sheet', () => {
    const rows = parseCSVText(
      [
        'Feature,Type,Description,documentation_url,google_use,google_details',
        'Stops,Base,Where riders board,https://sheet.example/stops,YES - for every feed,',
      ].join('\n'),
    );
    const [stops] = buildFeatures(rows, consumers, {
      Stops: 'https://gtfs.org/#stopstxt',
    });
    expect(stops.documentationUrl).toBe('https://sheet.example/stops');
  });

  it('defaults a feature with no category to Other', () => {
    const rows = parseCSVText(
      ['Feature,Type,Description,google_use', 'Mystery,,,N/A'].join('\n'),
    );
    expect(buildFeatures(rows, consumers, {})[0].category).toBe('Other');
  });
});

describe('buildFields', () => {
  it('keeps the field metadata and drops duplicates', () => {
    const fields = buildFields([
      {
        field_name: 'stop_id',
        file_name: 'stops.txt',
        gtfs_module: 'GTFS Schedule',
        presence: 'Required',
        description: 'Identifies a location',
      },
      { field_name: 'stop_id', file_name: 'stop_times.txt' },
      { field_name: '' },
    ]);
    expect(fields).toEqual([
      {
        name: 'stop_id',
        fileName: 'stops.txt',
        module: 'GTFS Schedule',
        presence: 'Required',
        description: 'Identifies a location',
      },
    ]);
  });
});

describe('buildRecentAdoptions', () => {
  const now = new Date('2026-12-03T00:00:00Z');
  const history = [
    // Adopted between the two snapshots, inside the window.
    {
      Feature: 'Stop Access',
      use: 'N/A',
      date: '2025-11-23',
      consumer: 'transitapp',
    },
    {
      Feature: 'Stop Access',
      use: 'YES - for every feed',
      date: '2026-10-28',
      consumer: 'transitapp',
    },
    // Changed, but away from support.
    {
      Feature: 'Cars Allowed',
      use: 'N/A',
      date: '2025-11-23',
      consumer: 'transitapp',
    },
    {
      Feature: 'Cars Allowed',
      use: 'NO - Integration not planned',
      date: '2026-10-28',
      consumer: 'transitapp',
    },
    // Already supported in the previous snapshot.
    {
      Feature: 'Stops',
      use: 'YES - for every feed',
      date: '2025-11-23',
      consumer: 'transitapp',
    },
    {
      Feature: 'Stops',
      use: 'YES - for every feed',
      date: '2026-10-28',
      consumer: 'transitapp',
    },
    // Only ever one snapshot: a baseline, not an adoption event.
    {
      Feature: 'Levels',
      use: 'YES - for every feed',
      date: '2026-11-30',
      consumer: 'newcomer',
    },
  ];

  it('flags a feature that gained support inside the window', () => {
    expect(buildRecentAdoptions(history, now)).toEqual([
      {
        consumerId: 'transitapp',
        featureName: 'Stop Access',
        date: '2026-10-28',
      },
    ]);
  });

  it('counts a move to partial support as an adoption', () => {
    const adoptions = buildRecentAdoptions(
      [
        { Feature: 'Routes', use: 'N/A', date: '2026-01-10', consumer: 'c' },
        {
          Feature: 'Routes',
          use: 'Some fields are ignored',
          date: '2026-11-10',
          consumer: 'c',
        },
      ],
      now,
    );
    expect(adoptions).toHaveLength(1);
  });

  it('ignores an adoption older than the window', () => {
    expect(
      buildRecentAdoptions(history, new Date('2027-08-01T00:00:00Z')),
    ).toEqual([]);
  });

  it('ignores rows with a missing or unparseable date', () => {
    expect(
      buildRecentAdoptions(
        [
          { Feature: 'Routes', use: 'N/A', date: '', consumer: 'c' },
          { Feature: 'Routes', use: 'YES', date: 'not-a-date', consumer: 'c' },
        ],
        now,
      ),
    ).toEqual([]);
  });
});

describe('parseUpdateHistory', () => {
  it('parses, sorts and dedupes the dates', () => {
    expect(
      parseUpdateHistory('2026-10-28, 2025-11-23,2026-10-28', '2026-10-28'),
    ).toEqual(['2025-11-23', '2026-10-28']);
  });

  it('falls back to last_update and ignores junk', () => {
    expect(parseUpdateHistory('', '2026-03-06')).toEqual(['2026-03-06']);
    expect(parseUpdateHistory('soon', '')).toEqual([]);
  });
});

describe('buildUpdateEvents', () => {
  const consumers = buildConsumers([
    {
      consumer: 'transitapp',
      consumer_public_label: 'Transit',
      last_update: '2026-10-28',
      updates_history: '2025-11-23, 2026-10-28',
    },
    {
      consumer: 'Google',
      last_update: '2026-05-08',
      updates_history: '2026-05-08',
    },
  ]);

  it('lists data refreshes and status changes, newest first, skipping first contributions', () => {
    const events = buildUpdateEvents(consumers, [
      {
        consumer: 'transitapp',
        Feature: 'Stop Access',
        date: '2025-11-23',
        use: 'Integration planned',
      },
      {
        consumer: 'transitapp',
        Feature: 'Stop Access',
        date: '2026-10-28',
        use: 'YES - for every feed',
      },
      {
        consumer: 'transitapp',
        Feature: 'Cars Allowed',
        date: '2025-11-23',
        use: 'N/A',
      },
      {
        consumer: 'transitapp',
        Feature: 'Cars Allowed',
        date: '2026-10-28',
        use: 'NO - Integration not planned',
      },
      {
        consumer: 'TransitApp',
        Feature: 'Shapes',
        date: '2025-11-23',
        use: 'YES - for every feed',
      },
      {
        consumer: 'transitapp',
        Feature: 'Shapes',
        date: '2026-10-28',
        use: 'yes - for every feed',
      },
      {
        consumer: 'unknown',
        Feature: 'Shapes',
        date: '2026-10-28',
        use: 'YES',
      },
      { consumer: 'Google', Feature: 'Shapes', date: '2026-05-08', use: 'YES' },
    ]);

    expect(events).toHaveLength(1);
    expect(events[0].consumerId).toBe('transitapp');
    expect(events[0].date).toBe('2026-10-28');
    expect(events[0].changes).toEqual([
      {
        featureName: 'Stop Access',
        from: 'Integration planned',
        to: 'YES - for every feed',
        adopted: true,
      },
      {
        featureName: 'Cars Allowed',
        from: 'N/A',
        to: 'NO - Integration not planned',
        adopted: false,
      },
    ]);
  });
});
