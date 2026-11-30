import { errorRowLabel } from './errorLabel';

describe('errorRowLabel', () => {
  it('leads with the field and shortens type messages', () => {
    expect(
      errorRowLabel({
        normalizedPath: '#/data/stations/*/is_installed',
        message: ': expected type: Boolean, found: Integer',
      }),
    ).toEqual({
      field: 'is_installed',
      message: 'expected Boolean, found Integer',
      path: 'data/stations/*/is_installed',
    });
  });

  it('skips trailing array wildcards to find the field', () => {
    expect(
      errorRowLabel({
        normalizedPath: '#/data/stations/*/rental_methods/*',
        message: ': CREDITCARD is not a valid enum value',
      }).field,
    ).toBe('rental_methods');
  });

  it('takes the key from required / extraneous key messages', () => {
    const label = errorRowLabel({
      normalizedPath: '#/data/stations/*',
      message: ': required key [station_id] not found',
    });
    expect(label.field).toBe('station_id');
    expect(label.path).toBe('data/stations/*');
  });

  it('has no field for root-level errors', () => {
    expect(
      errorRowLabel({
        normalizedPath: '#',
        message: '#: only 1 subschema matches out of 2',
      }),
    ).toEqual({
      field: null,
      message: 'only 1 subschema matches out of 2',
      path: '',
    });
  });
});
