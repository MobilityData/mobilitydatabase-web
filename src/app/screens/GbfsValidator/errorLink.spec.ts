import { groupErrorsByFile, type FileError } from './errorGrouping';
import {
  errorIssueId,
  groupPathOf,
  readErrorLink,
  resolveErrorLink,
  withErrorLink,
  withSystem,
} from './errorLink';

const err = (instancePath: string, message: string): FileError => ({
  instancePath,
  keyword: 'enum',
  message: `${instancePath}: ${message}`,
  schemaPath: '',
});

const FEED = 'AutoDiscoveryUrl=https%3A%2F%2Fexample.com%2Fgbfs.json';

describe('errorLink', () => {
  it('writes a link next to the feed URL, without the leading #', () => {
    const search = withErrorLink(`?${FEED}`, {
      file: 'station_status',
      group: '#/data/stations/*/is_installed',
      error: '#/data/stations/12/is_installed',
      map: true,
    });
    const params = new URLSearchParams(search);
    expect(params.get('AutoDiscoveryUrl')).toBe(
      'https://example.com/gbfs.json',
    );
    expect(params.get('file')).toBe('station_status');
    expect(params.get('group')).toBe('/data/stations/*/is_installed');
    expect(params.get('error')).toBe('/data/stations/12/is_installed');
    expect(params.get('map')).toBe('1');
  });

  it('round-trips through readErrorLink', () => {
    const link = {
      file: 'station_status',
      group: '/data/stations/*/is_installed',
      error: '/data/stations/12/is_installed',
      map: false,
    };
    expect(readErrorLink(new URLSearchParams(withErrorLink('', link)))).toEqual(
      link,
    );
  });

  it('derives the row from an occurrence when only error is given', () => {
    expect(
      readErrorLink(
        new URLSearchParams(
          'file=station_status&error=/data/stations/12/is_installed',
        ),
      )?.group,
    ).toBe('/data/stations/*/is_installed');
    expect(groupPathOf('#/data/stations/3/rental_methods/1')).toBe(
      '/data/stations/*/rental_methods/*',
    );
  });

  it('clears the link but keeps the feed and language', () => {
    const search = withErrorLink(
      `?${FEED}&lang=fr&file=a&group=/x&error=/x/1&map=1`,
      null,
    );
    expect(search).toBe(`?${FEED}&lang=fr`);
    expect(withErrorLink(search, null, null)).toBe(`?${FEED}`);
  });

  it('returns null without a file', () => {
    expect(readErrorLink(new URLSearchParams(FEED))).toBeNull();
  });

  describe('resolveErrorLink', () => {
    const files = groupErrorsByFile([
      {
        name: 'station_information',
        url: 'https://example.com/station_information.json',
        errors: [
          err('#/data/stations/0/rental_methods/0', 'CREDITCARD is not valid'),
          err('#/data/stations/0/rental_methods/1', 'KEY is not valid'),
          err('#/data/stations/1/rental_methods/0', 'CREDITCARD is not valid'),
        ],
      },
    ]);

    it('finds the exact occurrence and only its row', () => {
      const resolved = resolveErrorLink(files, {
        file: 'station_information',
        error: '/data/stations/0/rental_methods/1',
      });
      expect(resolved?.error?.message).toContain('KEY');
      expect(resolved?.groupKeys).toHaveLength(1);
      expect(resolved?.fileUrl).toBe(
        'https://example.com/station_information.json',
      );
    });

    it('expands every row sharing a path when no occurrence is named', () => {
      const resolved = resolveErrorLink(files, {
        file: 'station_information',
        group: '/data/stations/*/rental_methods/*',
      });
      expect(resolved?.groupKeys).toHaveLength(2);
      expect(resolved?.error).toBeUndefined();
    });

    it('tells apart errors that share a path by their issue id', () => {
      const missing = (prop: string): FileError => ({
        instancePath: '#/data/stations/0',
        keyword: 'required',
        message: `#/data/stations/0: required key [${prop}] not found`,
        schemaPath: '',
      });
      const shared = groupErrorsByFile([
        {
          name: 'station_information',
          errors: [missing('name'), missing('lat')],
        },
      ]);
      const lat = missing('lat');
      const issue = errorIssueId(lat);
      expect(issue).toMatch(/^required-[0-9a-z]{6}$/);
      expect(issue).not.toBe(errorIssueId(missing('name')));

      const link = readErrorLink(
        new URLSearchParams(
          withErrorLink('', {
            file: 'station_information',
            error: '#/data/stations/0',
            issue,
          }),
        ),
      );
      expect(link?.issue).toBe(issue);
      expect(resolveErrorLink(shared, link!)?.error?.message).toContain(
        '[lat]',
      );
      // Links without an issue still open the first error at the path.
      expect(
        resolveErrorLink(shared, {
          file: 'station_information',
          error: '/data/stations/0',
        })?.error?.message,
      ).toContain('[name]');
    });

    it('ignores links to files or errors that no longer exist', () => {
      expect(resolveErrorLink(files, { file: 'gone' })).toBeNull();
      const resolved = resolveErrorLink(files, {
        file: 'station_information',
        group: '/data/stations/*/rental_methods/*',
        error: '/data/stations/9/rental_methods/0',
      });
      expect(resolved?.error).toBeUndefined();
      expect(resolved?.groupKeys).toHaveLength(2);
    });
  });

  it('switches system without keeping a link into the previous one', () => {
    const search = withErrorLink(`?${FEED}&lang=fr&system=oslo`, {
      file: 'station_status',
      error: '/data/stations/1/name',
    });
    expect(new URLSearchParams(search).get('system')).toBe('oslo');
    expect(withSystem(search, 'paris')).toBe(`?${FEED}&lang=fr&system=paris`);
    expect(withSystem(search, null)).toBe(`?${FEED}&lang=fr`);
  });
});
