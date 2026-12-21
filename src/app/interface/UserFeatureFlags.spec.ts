import {
  defaultUserFeatureFlags,
  isValidFeatureFlagValue,
  toUserFeatureFlags,
  userFeatureFlagValueTypes,
  type FeatureFlag,
  type FeatureFlagValueType,
} from './UserFeatureFlags';

function flag(
  id: string,
  value: unknown,
  valueType: FeatureFlagValueType = 'boolean',
): FeatureFlag {
  return { id, name: null, value_type: valueType, value };
}

describe('isValidFeatureFlagValue', () => {
  // One sample per kind of value, checked against every value_type.
  const samples: Record<string, unknown> = {
    true: true,
    false: false,
    "string 'false'": 'false',
    'empty string': '',
    number: 3,
    zero: 0,
    NaN: Number.NaN,
    Infinity: Number.POSITIVE_INFINITY,
    array: [1, 2],
    'empty array': [],
    object: { k: 'v' },
    null: null,
    undefined,
  };

  const validFor: Record<FeatureFlagValueType, string[]> = {
    boolean: ['true', 'false'],
    string: ["string 'false'", 'empty string'],
    numeric: ['number', 'zero'],
    array: ['array', 'empty array'],
    json: ['object'],
  };

  const cases = (Object.keys(validFor) as FeatureFlagValueType[]).flatMap(
    (valueType) =>
      Object.keys(samples).map(
        (sample) =>
          [valueType, sample, validFor[valueType].includes(sample)] as const,
      ),
  );

  it.each(cases)('%s with %s -> %s', (valueType, sample, expected) => {
    expect(isValidFeatureFlagValue(valueType, samples[sample])).toBe(expected);
  });

  it('rejects value types the schema does not define', () => {
    expect(
      isValidFeatureFlagValue('date' as FeatureFlagValueType, '2026-01-01'),
    ).toBe(false);
  });
});

describe('toUserFeatureFlags', () => {
  it('declares a value_type for every flag', () => {
    expect(Object.keys(userFeatureFlagValueTypes).sort()).toEqual(
      Object.keys(defaultUserFeatureFlags).sort(),
    );
  });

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

  it.each<[string, unknown, FeatureFlagValueType]>([
    ["a string 'true'", 'true', 'boolean'],
    ['null', null, 'boolean'],
    ['a boolean declared as string', true, 'string'],
    ['a boolean declared as json', true, 'json'],
    ["a string 'false' declared as string", 'false', 'string'],
    ['a number declared as numeric', 1, 'numeric'],
    ['an array declared as array', [true], 'array'],
    ['an object declared as json', { enabled: true }, 'json'],
  ])('keeps the in-code fallback for %s', (_, value, valueType) => {
    expect(
      toUserFeatureFlags([flag('isSealEnabled', value, valueType)]),
    ).toEqual(defaultUserFeatureFlags);
  });
});
