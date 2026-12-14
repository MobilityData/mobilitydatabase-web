/**
 * The services analysis's highlights. The analysis itself is not stored:
 * the calendar page derives it from the raw tables (raw/calendar.parquet,
 * raw/calendar_dates.parquet, raw/trips.parquet: every row of either feed)
 * with DuckDB-WASM (src/app/screens/GtfsDiffToolV2/lib/calendar-derive.ts),
 * which analysis/services.json names. The highlights need every service's
 * full record, so they are computed here, from the build's calendar.
 */

import { appHelpers, writeHighlightsFile } from './map-tables.mjs';
import { timed } from './timings.mjs';

/**
 * Writes the services section's highlights file and returns the calendar
 * without its `services` and `days` (the page derives them).
 */
export async function writeCalendarHighlights(datasetDir, calendar) {
  const h = await appHelpers();
  const highlights = await writeHighlightsFile(
    datasetDir,
    'services',
    timed('calendar: overview highlights (calendarOverviewHighlights)', () => h.calendarOverviewHighlights(calendar)),
  );
  const { services: _services, days: _days, ...rest } = calendar;
  return { ...rest, highlights_file: highlights.file };
}
