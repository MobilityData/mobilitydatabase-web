import type { FileError } from '../../errorGrouping';
import {
  errorFacts,
  formatJsonLines,
  recordInfo,
  recordPointer,
  targetRange,
  type JSONValue,
} from './jsonLines';

const feed: JSONValue = {
  last_updated: 1700000000,
  data: {
    stations: [
      { station_id: 'a', name: 'Berri / Ontario', is_installed: true },
      { station_id: 'b', name: 'Drummond', is_installed: 1 },
    ],
  },
};

const fileError = (
  instancePath: string,
  message: string,
  keyword = 'type',
): FileError => ({
  keyword,
  instancePath,
  schemaPath: `#/properties${instancePath}`,
  message: `${instancePath}: ${message}`,
});

describe('jsonLines', () => {
  it('finds the record an error belongs to', () => {
    expect(recordPointer('/data/stations/1/is_installed')).toBe(
      '/data/stations/1',
    );
    expect(recordPointer('/last_updated')).toBe('');
  });

  it('names the record with its collection, index and name', () => {
    expect(
      recordInfo(feed, '/data/stations/1/is_installed', 'station_status'),
    ).toEqual({
      pointer: '/data/stations/1',
      title: 'Station #1',
      name: 'Drummond',
      id: 'b',
    });
  });

  it('marks the line holding the offending value', () => {
    const pointer = '/data/stations/1/is_installed';
    const lines = formatJsonLines(feed, { focus: pointer });
    const range = targetRange(lines, pointer, null);
    expect(range).not.toBeNull();
    const line = lines[range?.start ?? -1];
    expect(line.pointer).toBe(pointer);
    expect(line.tokens.map((t) => t.text).join('')).toContain('1');
  });

  it('adds a placeholder line for a missing key and targets it', () => {
    const pointer = '/data/stations/0';
    const lines = formatJsonLines(feed, {
      focus: pointer,
      missingKey: 'num_bikes_available',
    });
    const range = targetRange(lines, pointer, 'num_bikes_available');
    expect(lines[range?.start ?? -1].role).toBe('missing');
  });

  it('suggests true/false for a 0/1 boolean', () => {
    const facts = errorFacts(
      fileError(
        '#/data/stations/1/is_installed',
        'expected type: Boolean, found: Integer',
      ),
      feed,
    );
    expect(facts.field).toBe('is_installed');
    expect(facts.expected).toBe('Boolean');
    expect(facts.suggestion).toBe('true');
  });

  it('prefers the validator-reported enum value over the live file', () => {
    const facts = errorFacts(
      fileError(
        '#/data/stations/0/name',
        'KEY is not a valid enum value',
        'enum',
      ),
      feed,
    );
    expect(facts.found).toBe('"KEY"');
    expect(facts.pointer).toBe('/data/stations/0/name');
    expect(facts.drift).toContain('this spot now holds "Berri / Ontario"');
  });

  it('follows an enum value that moved within its array', () => {
    const live: JSONValue = { data: { m: [['KEY', 'CREDITCARD']] } };
    const facts = errorFacts(
      fileError('#/data/m/0/0', 'CREDITCARD is not a valid enum value', 'enum'),
      live,
    );
    expect(facts.pointer).toBe('/data/m/0/1');
    expect(facts.drift).toContain('moved from [0] to [1]');
  });

  it('reports no drift when the live file matches', () => {
    const live: JSONValue = { data: { m: [['KEY']] } };
    const facts = errorFacts(
      fileError('#/data/m/0/0', 'KEY is not a valid enum value', 'enum'),
      live,
    );
    expect(facts.pointer).toBe('/data/m/0/0');
    expect(facts.drift).toBeUndefined();
  });
});
