import {
  areCustomHeadersValid,
  getCustomHeaderError,
  mergeHeaders,
  toRequestHeaders,
} from './custom-headers';

describe('getCustomHeaderError', () => {
  it('accepts a typical API key header', () => {
    expect(
      getCustomHeaderError({ key: 'X-API-Key', value: 'abc123' }),
    ).toBeUndefined();
  });

  it('accepts an empty value', () => {
    expect(getCustomHeaderError({ key: 'X-Empty', value: '' })).toBeUndefined();
  });

  it('ignores a row with an empty key', () => {
    expect(getCustomHeaderError({ key: '  ', value: 'x' })).toBeUndefined();
  });

  it('rejects names that are not RFC 9110 tokens', () => {
    for (const key of ['X-API-Key: secret', 'X API', 'Clé', 'a(b)']) {
      expect(getCustomHeaderError({ key, value: 'x' })).toBe('invalidName');
    }
  });

  it('rejects headers the HTTP client manages, case-insensitively', () => {
    for (const key of ['Host', 'content-length', 'Connection', 'TE']) {
      expect(getCustomHeaderError({ key, value: 'x' })).toBe('restrictedName');
    }
  });

  it('accepts tabs, printable ASCII and U+0080-U+00FF in values', () => {
    for (const value of ['a\tb', ' ~!"{}', 'cl\u00e9 \u00ff']) {
      expect(getCustomHeaderError({ key: 'X-Key', value })).toBeUndefined();
    }
  });

  it('rejects values that cannot be sent in an HTTP header', () => {
    for (const value of [
      'a\r\nInjected: 1',
      'a\nb',
      'a\0b',
      'a\u0001b',
      'a\u007fb',
      'a\u201cb',
    ]) {
      expect(getCustomHeaderError({ key: 'X-Key', value })).toBe(
        'invalidValue',
      );
    }
  });
});

describe('toRequestHeaders', () => {
  it('drops rows without a key and trims keys', () => {
    expect(
      toRequestHeaders([
        { key: ' X-API-Key ', value: ' v ' },
        { key: '', value: 'unused' },
      ]),
    ).toEqual([{ key: 'X-API-Key', value: ' v ' }]);
  });
});

describe('toRequestHeaders with a repeated name', () => {
  it('keeps the last row, comparing names case-insensitively', () => {
    expect(
      toRequestHeaders([
        { key: 'X-API-Key', value: 'old' },
        { key: 'X-Other', value: 'o' },
        { key: 'x-api-key', value: 'new' },
      ]),
    ).toEqual([
      { key: 'x-api-key', value: 'new' },
      { key: 'X-Other', value: 'o' },
    ]);
  });
});

describe('areCustomHeadersValid', () => {
  it('needs at least one header with a key', () => {
    expect(areCustomHeadersValid([])).toBe(false);
    expect(areCustomHeadersValid([{ key: '', value: 'x' }])).toBe(false);
  });

  it('is true when every keyed row is valid', () => {
    expect(
      areCustomHeadersValid([
        { key: 'X-API-Key', value: 'x' },
        { key: '', value: '' },
      ]),
    ).toBe(true);
  });

  it('is false when any keyed row is invalid', () => {
    expect(
      areCustomHeadersValid([
        { key: 'X-API-Key', value: 'x' },
        { key: 'Host', value: 'evil.example' },
      ]),
    ).toBe(false);
  });
});

describe('mergeHeaders', () => {
  it('replaces base headers case-insensitively', () => {
    expect(
      mergeHeaders(
        { Accept: 'application/json', 'User-Agent': 'ua' },
        { accept: 'text/plain', 'X-API-Key': 'k' },
      ),
    ).toEqual({ 'User-Agent': 'ua', accept: 'text/plain', 'X-API-Key': 'k' });
  });

  it('keeps the base headers when there are no overrides', () => {
    expect(mergeHeaders({ Accept: 'application/json' }, {})).toEqual({
      Accept: 'application/json',
    });
  });
});
