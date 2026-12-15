import { getStatusLevel, getStatusText } from './status';

describe('getStatusLevel', () => {
  it.each([
    ['YES - for every feed', 'full'],
    ['Yes', 'full'],
    ['YES - for some feeds', 'partial'],
    ['Some fields are ignored', 'partial'],
    ['Partial integration', 'partial'],
    ['Integration planned', 'planned'],
    ['Test in progress', 'planned'],
    ['NO - Integration not planned', 'none'],
    ['N/A', 'unknown'],
    ['', 'unknown'],
  ])('maps %p to %p', (raw, level) => {
    expect(getStatusLevel(raw)).toBe(level);
  });
});

describe('getStatusText', () => {
  it('shortens known statuses and keeps unknown ones verbatim', () => {
    expect(getStatusText('YES - for every feed')).toBe('Every feed');
    expect(getStatusText('NO - Integration not planned')).toBe('Not planned');
    expect(getStatusText('N/A')).toBe('N/A');
    expect(getStatusText('  ')).toBe('No information');
  });
});
