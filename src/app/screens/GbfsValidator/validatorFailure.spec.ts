import { describeValidatorFailure } from './validatorFailure';

describe('describeValidatorFailure', () => {
  it('explains rate limiting, access and missing feeds', () => {
    expect(
      describeValidatorFailure(
        'Validator error 429: {"details":"Too many requests"}',
      ),
    ).toMatch(/busy/);
    expect(describeValidatorFailure('Validator error 401')).toMatch(
      /Requires Authentication/,
    );
    expect(describeValidatorFailure('Validator error 404 Not Found')).toMatch(
      /could not be found/,
    );
  });

  it('keeps the validator’s own detail for internal errors', () => {
    expect(
      describeValidatorFailure(
        'Validator error 500: {"message":"Unsupported version 3.2-RC"}',
      ),
    ).toBe(
      'The validator ran into an internal error on this feed (HTTP 500). Unsupported version 3.2-RC',
    );
  });
});
