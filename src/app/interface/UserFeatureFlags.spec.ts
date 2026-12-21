import {
  defaultUserFeatureFlags,
  toUserFeatureFlags,
  type FeatureFlag,
} from './UserFeatureFlags';

function flag(id: string, value: unknown, valueType = 'boolean'): FeatureFlag {
  return {
    id,
    name: null,
    value_type: valueType as FeatureFlag['value_type'],
    value,
  };
}

describe('toUserFeatureFlags', () => {
  it('applies boolean values for known flags', () => {
    expect(toUserFeatureFlags([flag('isSealEnabled', true)])).toEqual({
      ...defaultUserFeatureFlags,
      isSealEnabled: true,
    });
  });

  it('falls back to the default for flags the API omits', () => {
    expect(toUserFeatureFlags([])).toEqual(defaultUserFeatureFlags);
  });

  it('ignores unknown flags, including inherited object names', () => {
    const result = toUserFeatureFlags([
      flag('unknownFlag', true),
      flag('toString', true),
      flag('__proto__', true),
    ]);

    expect(result).toEqual(defaultUserFeatureFlags);
    expect(Object.keys(result)).toEqual(Object.keys(defaultUserFeatureFlags));
  });

  it.each([
    ['a string', 'true', 'string'],
    ['a string false', 'false', 'string'],
    ['a number', 1, 'numeric'],
    ['an object', { enabled: true }, 'json'],
    ['null', null, 'boolean'],
  ])('keeps the in-code fallback when the value is %s', (_, value, type) => {
    expect(toUserFeatureFlags([flag('isSealEnabled', value, type)])).toEqual(
      defaultUserFeatureFlags,
    );
  });
});
