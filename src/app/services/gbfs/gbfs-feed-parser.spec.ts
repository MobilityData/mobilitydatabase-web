import { buildGbfsFeedData } from './gbfs-feed-parser';

const systemInfo = (
  version: string,
  data: Record<string, unknown>,
): ReturnType<typeof buildGbfsFeedData>['systemInfo'] =>
  buildGbfsFeedData({
    autoDiscovery: { version, data: {} },
    systemInfo: { version, data },
  }).systemInfo;

describe('buildGbfsFeedData system information', () => {
  it('reads localized names in v3.0', () => {
    const info = systemInfo('3.0', {
      system_id: 'brasilia',
      name: [{ text: 'Bike Brasília', language: 'pt' }],
      operator: [{ text: 'Tembici', language: 'pt' }],
    });
    expect(info?.name).toBe('Bike Brasília');
    expect(info?.operator).toBe('Tembici');
  });

  it('keeps plain string names before v3.0', () => {
    const info = systemInfo('2.2', { name: 'BIXI Montréal', operator: 'BIXI' });
    expect(info?.name).toBe('BIXI Montréal');
    expect(info?.operator).toBe('BIXI');
  });
});
