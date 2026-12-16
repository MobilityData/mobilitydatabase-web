import { specLink } from './specLink';

describe('specLink', () => {
  it('points v3.1 feeds at gbfs.org, on the file’s section', () => {
    expect(specLink('station_status', '3.1')).toEqual({
      url: 'https://gbfs.org/documentation/reference/#station_statusjson',
      version: 'GBFS v3.1',
      file: 'station_status.json',
      site: 'gbfs.org',
    });
  });

  it('points other versions at that version of the spec on GitHub', () => {
    expect(specLink('free_bike_status', '2.2')?.url).toBe(
      'https://github.com/MobilityData/gbfs/blob/v2.2/gbfs.md#free_bike_statusjson',
    );
    expect(specLink('gbfs.json', '3.0')?.url).toBe(
      'https://github.com/MobilityData/gbfs/blob/v3.0/gbfs.md#gbfsjson',
    );
  });

  it('matches the anchors of headings noted "(added in vX)"', () => {
    expect(specLink('vehicle_types', '2.2')?.url).toBe(
      'https://github.com/MobilityData/gbfs/blob/v2.2/gbfs.md#vehicle_typesjson-added-in-v21',
    );
    expect(specLink('gbfs_versions', '2.0')?.url).toMatch(
      /#gbfs_versionsjson-added-in-v11$/,
    );
    expect(specLink('vehicle_types', '2.3')?.url).toMatch(
      /#vehicle_typesjson$/,
    );
  });

  it('falls back to gbfs.org without a version, and gives up on odd input', () => {
    expect(specLink('vehicle_types', null)?.site).toBe('gbfs.org');
    expect(specLink('station_status', 'latest')).toBeNull();
    expect(specLink('../etc', '2.3')).toBeNull();
  });
});
