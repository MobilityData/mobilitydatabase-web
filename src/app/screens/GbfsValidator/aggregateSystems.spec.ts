import { splitBySystem } from './aggregateSystems';
import type { FileError, GbfsFile } from './errorGrouping';

const file = (
  name: string,
  url: string,
  errors: FileError[] = [],
): GbfsFile => ({ name, url, errors, systemErrors: [] });

const err = (instancePath: string): FileError => ({
  instancePath,
  keyword: 'required',
  message: `${instancePath}: missing`,
  schemaPath: '',
});

const base = 'https://x.com/public/v2';
const city = (id: string, errors: FileError[] = []): GbfsFile[] => [
  file('system_information', `${base}/${id}/system_information.json`),
  file('station_status', `${base}/${id}/station_status.json`, errors),
];

describe('splitBySystem', () => {
  it('returns null for a feed with a single system', () => {
    expect(splitBySystem(city('oslo'))).toBeNull();
    expect(splitBySystem([])).toBeNull();
  });

  it('does not take a file listed twice for a second system', () => {
    expect(
      splitBySystem([
        ...city('oslo'),
        file('gbfs', `${base}/en/gbfs.json`),
        file('gbfs', `${base}/fr/gbfs.json`),
      ]),
    ).toBeNull();
  });

  it('groups files by system, by name, and keeps the shared ones apart', () => {
    const result = splitBySystem([
      file('gbfs', `${base}/gbfs.json`),
      file('gbfs_versions', `${base}/gbfs_versions.json`),
      ...city('paris'),
      ...city('oslo'),
    ]);
    expect(result?.sharedFiles.map((f) => f.name)).toEqual([
      'gbfs',
      'gbfs_versions',
    ]);
    expect(result?.systems.map((s) => [s.id, s.feedUrl])).toEqual([
      ['oslo', `${base}/oslo/gbfs.json`],
      ['paris', `${base}/paris/gbfs.json`],
    ]);
    expect(result?.systems[0].files).toEqual(city('oslo'));
  });

  it('tells systems apart by query string', () => {
    const files = ['oslo', 'paris'].flatMap((id) =>
      ['system_information', 'station_status'].map((name) =>
        file(name, `https://x.com/${name}?city=${id}&v=2`),
      ),
    );
    const result = splitBySystem(files);
    expect(result?.systems.map((s) => s.id)).toEqual(['oslo', 'paris']);
    expect(result?.systems[0].files).toHaveLength(2);
    expect(result?.sharedFiles).toEqual([]);
  });

  it('uses the URL as id when nothing sets a system apart', () => {
    const result = splitBySystem([
      file('system_information', `${base}/system_information.json`),
      file('system_information', `${base}/oslo/system_information.json`),
    ]);
    expect(result?.systems.map((s) => s.id).sort()).toEqual([
      `${base}/gbfs.json`,
      'oslo',
    ]);
  });

  it("keeps each system's files with the errors reported for them", () => {
    const oslo = [err('/data/stations/0/name')];
    const result = splitBySystem([...city('oslo', oslo), ...city('paris')]);
    expect(result?.systems.map((s) => s.files[1].errors)).toEqual([oslo, []]);
  });
});
