import type { QualityOptions } from 'gtfs-garage-web';
import type { GarageDatasetKind } from '../components/GarageDatasetViewer';

/**
 * The viewer's Quality section for a dataset, or undefined to leave it out.
 * Only catalog datasets get it for now, with the report the catalog already
 * holds: there is no upload, and a dataset without a report says so.
 */
export function garageQualityOptions(
  kind: GarageDatasetKind,
  enabled: boolean,
  reportUrl: () => Promise<string | null>,
  fetchReport: typeof fetch = fetch,
): QualityOptions | undefined {
  if (!enabled || kind !== 'catalog') {
    return undefined;
  }
  return {
    tours: true,
    upload: false,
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
