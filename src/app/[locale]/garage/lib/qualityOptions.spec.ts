import type { QualityOptions, ValidationPort } from 'gtfs-garage-web';
import { garageQualityOptions } from './qualityOptions';

const REPORT = { notices: [] };

function respond(ok: boolean): typeof fetch {
  return jest.fn(async () => ({
    ok,
    json: async () => REPORT,
  })) as unknown as typeof fetch;
}

async function loadReport(
  options: QualityOptions | undefined,
): Promise<unknown> {
  const report = options?.report as () => Promise<unknown>;
  return await report();
}

describe('garageQualityOptions', () => {
  it('leaves Quality out when the flag is off', () => {
    expect(
      garageQualityOptions('catalog', false, async () => 'https://x/r.json'),
    ).toBeUndefined();
  });

  it('leaves Quality out of user datasets that cannot be validated', () => {
    expect(
      garageQualityOptions('user', true, async () => 'https://x/r.json'),
    ).toBeUndefined();
  });

  it('gives a user dataset its validation', () => {
    const validation = {} as unknown as ValidationPort;
    expect(
      garageQualityOptions('user', true, async () => null, fetch, validation),
    ).toMatchObject({ tours: true, validation });
  });

  it('leaves the validation out of catalog datasets', () => {
    const validation = {} as unknown as ValidationPort;
    expect(
      garageQualityOptions('catalog', true, async () => null, fetch, validation)
        ?.validation,
    ).toBeUndefined();
  });

  it('shows tours without upload for a catalog dataset', () => {
    expect(
      garageQualityOptions('catalog', true, async () => null),
    ).toMatchObject({ tours: true, upload: false });
  });

  it('loads the report from its URL', async () => {
    const fetchReport = respond(true);
    const options = garageQualityOptions(
      'catalog',
      true,
      async () => 'https://x/r.json',
      fetchReport,
    );
    await expect(loadReport(options)).resolves.toBe(REPORT);
    expect(fetchReport).toHaveBeenCalledWith('https://x/r.json');
  });

  it('has no report when the dataset has no report URL', async () => {
    const fetchReport = respond(true);
    const options = garageQualityOptions(
      'catalog',
      true,
      async () => null,
      fetchReport,
    );
    await expect(loadReport(options)).resolves.toBeNull();
    expect(fetchReport).not.toHaveBeenCalled();
  });

  it('has no report when the report cannot be fetched', async () => {
    const options = garageQualityOptions(
      'catalog',
      true,
      async () => 'https://x/r.json',
      respond(false),
    );
    await expect(loadReport(options)).resolves.toBeNull();
  });

  it('has no report when looking up the URL fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const options = garageQualityOptions('catalog', true, async () => {
      throw new Error('offline');
    });
    await expect(loadReport(options)).resolves.toBeNull();
  });
});
