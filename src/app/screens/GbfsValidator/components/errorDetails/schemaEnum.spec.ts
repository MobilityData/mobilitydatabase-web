import type { FileError } from '../../errorGrouping';
import { errorFacts } from './jsonLines';
import {
  allowedValuesAt,
  closestValues,
  parseSchema,
  suggestValue,
} from './schemaEnum';

// Excerpts of the official schemas (MobilityData/gbfs-json-schema).
const rentalMethods = (values: string[]): Record<string, unknown> => ({
  type: 'object',
  properties: {
    data: {
      type: 'object',
      properties: {
        stations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              rental_methods: {
                type: 'array',
                items: { type: 'string', enum: values },
              },
            },
          },
        },
      },
    },
  },
});
const V1_0_STATION_INFORMATION = rentalMethods([
  'KEY',
  'CREDITCARD',
  'PAYPASS',
  'APPLEPAY',
  'ANDROIDPAY',
  'TRANSITCARD',
  'ACCOUNTNUMBER',
  'PHONE',
]);
const V2_2_STATION_INFORMATION = rentalMethods([
  'key',
  'creditcard',
  'paypass',
  'applepay',
  'androidpay',
  'transitcard',
  'accountnumber',
  'phone',
]);

const V2_2_GBFS = {
  type: 'object',
  properties: {
    data: {
      type: 'object',
      patternProperties: {
        '^[a-z]{2,3}(-[A-Z]{2})?$': {
          type: 'object',
          properties: {
            feeds: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: {
                    type: 'string',
                    enum: ['gbfs', 'system_information', 'station_status'],
                  },
                },
              },
            },
          },
        },
      },
      additionalProperties: false,
    },
  },
};

const vehicleTypes = (
  items: Record<string, unknown>,
): Record<string, unknown> => ({
  type: 'object',
  properties: {
    data: {
      type: 'object',
      properties: { vehicle_types: { type: 'array', items } },
    },
  },
});
const V2_2_VEHICLE_TYPES = vehicleTypes({
  type: 'object',
  properties: {
    propulsion_type: {
      type: 'string',
      enum: ['human', 'electric_assist', 'electric', 'combustion'],
    },
  },
  if: {
    properties: {
      propulsion_type: { enum: ['electric', 'electric_assist', 'combustion'] },
    },
  },
  then: { required: ['max_range_meters'] },
});
const V3_0_VEHICLE_TYPES = vehicleTypes({
  type: 'object',
  properties: {
    form_factor: {
      type: 'string',
      enum: [
        'bicycle',
        'cargo_bicycle',
        'car',
        'moped',
        'scooter_standing',
        'scooter_seated',
        'other',
      ],
    },
    // The validator fills this in from system_pricing_plans.json.
    default_pricing_plan_id: { type: 'string', enum: ['45', '61-1', '37-1'] },
  },
});

const enumError = (instancePath: string, value: string): FileError => ({
  keyword: 'enum',
  instancePath,
  schemaPath: '',
  message: `${instancePath}: ${value} is not a valid enum value`,
});

describe('schemaEnum', () => {
  it('parses the schema string the validator returns', () => {
    expect(parseSchema(JSON.stringify(V2_2_GBFS))).toEqual(V2_2_GBFS);
    expect(parseSchema(null)).toBeNull();
    expect(parseSchema('not json')).toBeNull();
  });

  it('finds the enum through array items (1.0 and 2.2)', () => {
    const pointer = '/data/stations/3/rental_methods/0';
    expect(
      allowedValuesAt(V1_0_STATION_INFORMATION, pointer)?.values,
    ).toContain('KEY');
    expect(
      allowedValuesAt(V2_2_STATION_INFORMATION, pointer)?.values,
    ).toContain('key');
  });

  it('follows patternProperties for the language key in gbfs.json', () => {
    expect(allowedValuesAt(V2_2_GBFS, '/data/en/feeds/2/name')?.values).toEqual(
      ['gbfs', 'system_information', 'station_status'],
    );
    expect(allowedValuesAt(V2_2_GBFS, '/data/english/feeds/2/name')).toBeNull();
  });

  it('ignores enums that only appear in an if condition', () => {
    expect(
      allowedValuesAt(
        V2_2_VEHICLE_TYPES,
        '/data/vehicle_types/0/propulsion_type',
      )?.values,
    ).toEqual(['human', 'electric_assist', 'electric', 'combustion']);
  });

  it('names the file behind IDs the validator fills in (3.0)', () => {
    const allowed = allowedValuesAt(
      V3_0_VEHICLE_TYPES,
      '/data/vehicle_types/1/default_pricing_plan_id',
    );
    expect(allowed?.source).toEqual({
      file: 'system_pricing_plans.json',
      key: 'plan_id',
    });
    expect(
      allowedValuesAt(V3_0_VEHICLE_TYPES, '/data/vehicle_types/1/form_factor')
        ?.source,
    ).toBeNull();
  });

  it('names the other station file as the source of station IDs', () => {
    const schema = {
      type: 'object',
      properties: {
        data: {
          type: 'object',
          properties: {
            stations: {
              type: 'array',
              items: {
                type: 'object',
                properties: { station_id: { type: 'string', enum: [] } },
              },
            },
          },
        },
      },
    };
    const pointer = '/data/stations/0/station_id';
    expect(
      allowedValuesAt(schema, pointer, 'station_status')?.source?.file,
    ).toBe('station_information.json');
    expect(
      allowedValuesAt(schema, pointer, 'station_information')?.source?.file,
    ).toBe('station_status.json');
  });

  it('ranks by edit distance, not by single characters contained', () => {
    expect(closestValues('40-33', ['3', '40-21', '40-34'], 2)).toEqual([
      '40-34',
      '40-21',
    ]);
  });

  it('suggests the same value in the right case, or a near typo', () => {
    const values = ['key', 'creditcard', 'paypass', 'phone'];
    expect(suggestValue('KEY', values)).toBe('key');
    expect(suggestValue('CREDIT_CARD', values)).toBe('creditcard');
    expect(suggestValue('paypas', values)).toBe('paypass');
    expect(suggestValue('bitcoin', values)).toBeNull();
    expect(suggestValue('xy', ['xz'])).toBeNull();
  });

  it('ranks the closest values first', () => {
    expect(
      closestValues('scooter', ['bicycle', 'scooter_seated', 'car'], 2),
    ).toEqual(['scooter_seated', 'car']);
  });

  it('puts the allowed values and the suggestion on enum facts', () => {
    const facts = errorFacts(
      enumError('#/data/stations/0/rental_methods/0', 'KEY'),
      null,
      JSON.stringify(V2_2_STATION_INFORMATION),
    );
    expect(facts.allowed?.values).toHaveLength(8);
    expect(facts.suggestion).toBe('"key"');
    expect(facts.expected).toBeUndefined();
  });

  it('falls back to generic wording without a schema', () => {
    const facts = errorFacts(
      enumError('#/data/stations/0/rental_methods/0', 'KEY'),
      null,
    );
    expect(facts.allowed).toBeUndefined();
    expect(facts.expected).toBe('one of the allowed values');
  });
});
