import {
  distinctFiles,
  removePathFromMessage,
  withoutLanguageRepeats,
  groupErrorsByFile,
} from './errorGrouping';
import type { GbfsFile } from './errorGrouping';

describe('errorGrouping', () => {
  describe('removePathFromMessage', () => {
    it('removes exact path substrings from message and trims extra spaces', () => {
      const path = '/data/vehicle_types/14/default_pricing_plan_id';
      const message = `#/data/vehicle_types/14/default_pricing_plan_id: 1_47 is not a valid enum value`;
      const result = removePathFromMessage(message, path);
      // current implementation removes the path substring but leaves surrounding punctuation
      expect(result).toBe('#: 1_47 is not a valid enum value');
    });

    it('returns original message when path is empty', () => {
      const message = 'something went wrong';
      expect(removePathFromMessage(message, '')).toBe(message);
    });

    it('collapses multiple spaces after removal', () => {
      const path = '/foo/bar';
      const message = `prefix ${path}   :  detail`;
      const result = removePathFromMessage(message, path);
      // current implementation removes the path substring; surrounding text remains
      expect(result).toBe('prefix : detail');
    });
  });

  describe('groupErrorsByFile', () => {
    it('groups errors with same normalized path and same message', () => {
      // Use more realistic GBFS-like paths and messages so normalization intent is clear
      const files: GbfsFile[] = [
        {
          name: 'feed-stations.json',
          url: 'https://example.com/feed-stations.json',
          errors: [
            {
              instancePath: '/data/stations/8/items/2',
              message:
                '#/data/stations/8/items/2: missing required field "station_id"',
              keyword: 'required',
              schemaPath: '',
            },
            {
              instancePath: '/data/stations/9/items/3',
              message:
                '#/data/stations/9/items/3: missing required field "station_id"',
              keyword: 'required',
              schemaPath: '',
            },
          ],
          systemErrors: [],
        },
      ];

      const grouped = groupErrorsByFile(files);
      expect(grouped).toHaveLength(1);
      const gf = grouped[0];
      expect(gf.fileName).toBe('feed-stations.json');
      expect(gf.fileUrl).toBe('https://example.com/feed-stations.json');
      expect(gf.groups).toHaveLength(1);
      const group = gf.groups[0];
      // Normalization should replace numeric indices with '*' placeholders
      expect(group.normalizedPath).toBe('/data/stations/*/items/*');
      expect(group.occurrences).toHaveLength(2);
      expect(gf.total).toBe(2);
    });

    it('produces separate groups for different messages', () => {
      // Use GBFS-like paths but different messages so grouping splits by message
      const files: GbfsFile[] = [
        {
          name: 'feed-stations.json',
          url: 'https://example.com/feed-stations.json',
          errors: [
            {
              instancePath: '/data/stations/0/items/2',
              message:
                '#/data/stations/0/items/2: missing required field "station_id"',
              keyword: 'required',
              schemaPath: '',
            },
            {
              instancePath: '/data/stations/1/items/3',
              message:
                '#/data/stations/1/items/3: invalid type for field "lat"',
              keyword: 'type',
              schemaPath: '',
            },
          ],
          systemErrors: [],
        },
      ];

      const grouped = groupErrorsByFile(files);
      const gf = grouped[0];
      // two different messages -> two groups even though the normalized path is the same
      expect(gf.groups).toHaveLength(2);
      // each group should have 1 occurrence
      expect(
        gf.groups.map((g) => g.occurrences.length).sort((a, b) => a - b),
      ).toEqual([1, 1]);
    });

    it('handles files with no errors', () => {
      const files: GbfsFile[] = [
        { name: 'empty', errors: [], systemErrors: [] },
      ];
      const grouped = groupErrorsByFile(files);
      expect(grouped).toHaveLength(1);
      const gf = grouped[0];
      expect(gf.groups).toHaveLength(0);
      expect(gf.total).toBe(0);
    });

    it('passes through systemErrors and uses unknown for missing names', () => {
      const files: GbfsFile[] = [
        { systemErrors: [{ error: 'x', message: 'y' }] },
      ];
      const grouped = groupErrorsByFile(files);
      expect(grouped[0].fileName).toBe('unknown');
      expect(grouped[0].systemErrors).toHaveLength(1);
    });
  });
});

const enumError = (
  i: number,
  value: string,
): NonNullable<GbfsFile['errors']>[number] => ({
  keyword: 'enum',
  instancePath: `#/data/stations/${i}/station_id`,
  schemaPath: '',
  message: `#/data/stations/${i}/station_id: ${value} is not a valid enum value`,
});

describe('distinctFiles', () => {
  it('drops exact repeats of a file, keeps the same name at another URL', () => {
    const gbfs: GbfsFile = {
      name: 'gbfs',
      url: 'https://x/gbfs.json',
      errors: [],
    };
    expect(distinctFiles([gbfs, { ...gbfs }])).toHaveLength(1);
    expect(
      distinctFiles([gbfs, { ...gbfs, url: 'https://x/en/gbfs.json' }]),
    ).toHaveLength(2);
  });
});

describe('enum grouping', () => {
  it('groups enum errors that differ only in the rejected value', () => {
    const [file] = groupErrorsByFile([
      {
        name: 'station_status',
        errors: [enumError(0, 'a1'), enumError(1, 'b2'), enumError(2, 'c3')],
      },
    ]);
    expect(file.groups).toHaveLength(1);
    expect(file.groups[0].message).toBe('is not a valid enum value');
    expect(file.groups[0].occurrences).toHaveLength(3);
  });

  it('keeps a value every occurrence shares in the message', () => {
    const [file] = groupErrorsByFile([
      {
        name: 'station_information',
        errors: [enumError(0, 'KEY'), enumError(1, 'KEY')],
      },
    ]);
    expect(file.groups[0].message).toContain('KEY is not a valid enum value');
  });
});

describe('withoutLanguageRepeats', () => {
  it('counts an error once whichever language copy reports it', () => {
    const copy = (language: string, extra = false): GbfsFile => ({
      name: 'free_bike_status',
      language,
      url: `https://x/${language}/free_bike_status.json`,
      errors: [
        enumError(0, 'a'),
        ...(extra ? [enumError(5, 'only-in-fr')] : []),
      ],
    });
    const files = withoutLanguageRepeats([copy('en'), copy('fr', true)]);
    expect(files.map((f) => f.errors?.length)).toEqual([1, 1]);
    expect(files[1].errors?.[0].message).toContain('only-in-fr');
  });

  it('counts the same error in each system of an aggregate feed', () => {
    const copy = (language: string, city: string): GbfsFile => ({
      name: 'free_bike_status',
      language,
      url: `https://x/${language}/${city}/free_bike_status.json`,
      errors: [enumError(0, 'a')],
    });
    const files = withoutLanguageRepeats([
      copy('en', 'oslo'),
      copy('en', 'paris'),
      copy('fr', 'oslo'),
      copy('fr', 'paris'),
    ]);
    expect(files.map((f) => f.errors?.length)).toEqual([1, 1, 0, 0]);
  });

  it("keeps each system's errors when they differ by language", () => {
    // Oslo reports the error in English and French, Paris only in French.
    const file = (
      language: string,
      city: string,
      name: string,
      withError: boolean,
    ): GbfsFile => ({
      name,
      language,
      url: `https://x/${city}/${language}/${name}.json`,
      errors: withError ? [enumError(0, 'a')] : [],
    });
    const files = withoutLanguageRepeats([
      file('en', 'oslo', 'system_information', false),
      file('en', 'paris', 'system_information', false),
      file('fr', 'oslo', 'system_information', false),
      file('fr', 'paris', 'system_information', false),
      file('en', 'oslo', 'free_bike_status', true),
      file('fr', 'oslo', 'free_bike_status', true),
      file('fr', 'paris', 'free_bike_status', true),
    ]);
    expect(files.map((f) => f.errors?.length)).toEqual([0, 0, 0, 0, 1, 0, 1]);
  });
});
