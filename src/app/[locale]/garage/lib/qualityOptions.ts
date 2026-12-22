import type { QualityOptions, ValidationPort } from 'gtfs-garage-web';
import type { GarageDatasetKind } from '../components/GarageDatasetViewer';

/**
 * The viewer's Quality section for a dataset, or undefined to leave it out.
 * A catalog dataset gets the report the catalog already holds. A user's
 * dataset gets the report of its validation, and Validate through
 * `validation`; without it, a user's dataset has no Quality section.
 */
export function garageQualityOptions(
  kind: GarageDatasetKind,
  enabled: boolean,
  reportUrl: () => Promise<string | null>,
  fetchReport: typeof fetch = fetch,
  validation?: ValidationPort,
): QualityOptions | undefined {
  if (!enabled || (kind === 'user' && validation === undefined)) {
    return undefined;
  }
  return {
    tours: true,
    upload: false,
    ...(kind === 'user' ? { validation } : {}),
    report: async () => {
      try {
        const url = await reportUrl();
        if (url == null) {
          return null;
        }
        const response = await fetchReport(url);
        return response.ok ? ((await response.json()) as unknown) : null;
      } catch (error) {
        console.error('Failed to load the validation report:', error);
        return null;
      }
    },
  };
}
