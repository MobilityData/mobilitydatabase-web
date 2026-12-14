'use client';

/**
 * The calendar page's tables: the calendar.txt, calendar_dates.txt and
 * trips.txt raw tables, and the services analysis derived from them once per
 * page load (lib/calendar-derive), queried together (lib/calendar-query).
 */

import { diffFileUrl } from './datasets';
import { derivedTable, parquetView, runQueued } from './duckdb-client';
import { type CalendarViews, serviceRowsQueries } from './calendar-query';
import {
  type CalendarRawViews,
  activeDatesTableSql,
  serviceDatesTableSql,
  servicesTableSql,
} from './calendar-derive';
import { serviceDiffFromRows } from './calendar-rows';
import type { CalendarDiff, ServiceDiff } from './entity-diff-types';
import type { SqlQuery } from './map-table-query';
import { type MapTableResult, useViewsQuery } from './useMapTable';

/** The raw tables' URLs; null where neither feed has the file. */
export interface CalendarUrls {
  calendar: string | null;
  dates: string | null;
  trips: string | null;
}

/**
 * The calendar's raw table URLs, or null for an older build (it stored the
 * services analysis instead of naming the trips table; rebuild it).
 */
export function calendarUrls(
  datasetId: string,
  calendar: CalendarDiff,
): CalendarUrls | null {
  if (calendar.trips_rows_file === undefined) return null;
  const raw = (file: string | null | undefined): string | null =>
    file ? diffFileUrl(datasetId, file) : null;
  return {
    calendar: raw(calendar.calendar_rows_file),
    dates: raw(calendar.calendar_dates_rows_file),
    trips: raw(calendar.trips_rows_file),
  };
}

/** Identifies the tables (for re-running queries). */
export function calendarKey(u: CalendarUrls): string {
  return [u.calendar ?? '', u.dates ?? '', u.trips ?? ''].join('\n');
}

/**
 * The raw views and the derived services and days tables. The trips table
 * is large (IDFM: 14 MB) and read by ranges, a few columns of it.
 */
export async function calendarViews(u: CalendarUrls): Promise<CalendarViews> {
  const view = (url: string | null, read?: 'ranged'): Promise<string | null> =>
    url == null ? Promise.resolve(null) : parquetView(url, { read });
  const [calendar, dates, trips] = await Promise.all([
    view(u.calendar),
    view(u.dates),
    view(u.trips, 'ranged'),
  ]);
  const raw: CalendarRawViews = { calendar, dates, trips };
  const key = calendarKey(u);
  const active = await derivedTable(`calendar-active|${key}`, (name) =>
    Promise.resolve({ sql: activeDatesTableSql(raw, name), params: [] }),
  );
  const [services, days] = await Promise.all([
    derivedTable(`calendar-services|${key}`, (name) =>
      Promise.resolve({
        sql: servicesTableSql(raw, active, name),
        params: [],
      }),
    ),
    derivedTable(`calendar-days|${key}`, (name) =>
      Promise.resolve({
        sql: serviceDatesTableSql(raw, active, name),
        params: [],
      }),
    ),
  ]);
  return { days, services, calendar, dates };
}

/** One query over the calendar's tables. */
export async function queryCalendar(
  u: CalendarUrls,
  build: (v: CalendarViews) => SqlQuery,
): Promise<Array<Record<string, unknown>>> {
  return runQueued(build(await calendarViews(u)));
}

/** useViewsQuery over the calendar's tables; re-run when `key` changes. */
export function useCalendarQuery<T>(
  u: CalendarUrls | null,
  key: string,
  build: (v: CalendarViews) => SqlQuery,
  read: (rows: Array<Record<string, unknown>>) => T,
): MapTableResult<T> {
  return useViewsQuery(
    u == null ? null : calendarKey(u),
    async () => {
      if (u == null) return [];
      const v = await calendarViews(u);
      return [v.days, v.services, v.calendar ?? '', v.dates ?? ''];
    },
    key,
    ([days, services, calendar, dates]) =>
      build({
        days,
        services,
        calendar: calendar || null,
        dates: dates || null,
      }),
    read,
  );
}

/** One service's full record, from its rows (lib/calendar-rows). */
export async function loadServiceDiff(
  u: CalendarUrls,
  serviceId: string,
): Promise<ServiceDiff | null> {
  const q = serviceRowsQueries(await calendarViews(u), serviceId);
  const [service, calendar, exceptions, days] = await Promise.all([
    runQueued(q.service),
    runQueued(q.calendar),
    runQueued(q.exceptions),
    runQueued(q.days),
  ]);
  if (service[0] == null) return null;
  return serviceDiffFromRows({
    service: service[0],
    calendar: calendar[0] ?? null,
    exceptions,
    days,
  });
}
