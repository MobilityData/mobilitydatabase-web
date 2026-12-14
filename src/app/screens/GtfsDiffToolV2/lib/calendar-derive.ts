/**
 * The services analysis, derived from the raw tables with DuckDB (in the
 * browser with DuckDB-WASM, in the build scripts with DuckDB in Node) rather
 * than stored: the same results the build's diffCalendar computes
 * (scripts/generate-gtfs-entity-diff.mjs), from
 *
 *   raw/calendar.parquet        every calendar.txt row of either feed
 *   raw/calendar_dates.parquet  every calendar_dates.txt row of either feed
 *   raw/trips.parquet           every trips.txt row of either feed
 *
 * (unchanged rows compact: b_<column> NULL where equal to n_<column>, so a
 * base value is coalesce(b_, n_) on any row that isn't `added`).
 *
 * Three tables, built once per page load (lib/duckdb-client derivedTable):
 *
 *   active    side ('base' | 'new'), service_id, date: the dates each
 *             service runs in each feed (calendar.txt weekdays within its
 *             period, plus type 1 exceptions, minus type 2 ones)
 *   services  one row per service of either feed: service_id, status
 *             (added | deleted | modified | unchanged), route_ids_base /
 *             route_ids_new (VARCHAR[]: routes whose trips use it),
 *             trips_base / trips_new, active_days_base / active_days_new,
 *             first_date_base / last_date_base, first_date_new /
 *             last_date_new (NULL in a feed without it), gained / lost
 *   days      one row per service change on a date: date, service_id,
 *             change (added | removed: an added / deleted service's active
 *             date; gained | lost | exception_only: a kept service's),
 *             reason_code (why a kept service's date changed)
 *
 * Pure SQL builders; view names are checked.
 */

import { WEEKDAY_KEYS } from './calendar-utils';

const IDENT = /^[A-Za-z0-9_]+$/;

function ident(name: string): string {
  if (!IDENT.test(name)) throw new Error(`Bad view: ${name}`);
  return `"${name}"`;
}

/** The raw tables' views; null where neither feed has the file. */
export interface CalendarRawViews {
  calendar: string | null;
  dates: string | null;
  trips: string | null;
}

const PERIOD = ['start_date', 'end_date'] as const;
const CAL_FIELDS = [...WEEKDAY_KEYS, ...PERIOD];

/** A base value: the row's b_ value, its n_ one where compacted. */
const baseOf = (c: string): string => `coalesce(b_${c}, n_${c})`;

/** calendar.txt rows per feed: side, service_id, the CALENDAR_FIELDS. */
function calendarSidesSql(view: string | null): string {
  if (view == null)
    return `SELECT NULL::VARCHAR AS side, NULL::VARCHAR AS service_id, ${CAL_FIELDS.map(
      (f) => `NULL::VARCHAR AS ${f}`,
    ).join(', ')} WHERE false`;
  const v = ident(view);
  return `SELECT 'base' AS side, key AS service_id, ${CAL_FIELDS.map((f) => `${baseOf(f)} AS ${f}`).join(', ')}
      FROM ${v} WHERE action <> 'added'
    UNION ALL
    SELECT 'new', key, ${CAL_FIELDS.map((f) => `n_${f}`).join(', ')}
      FROM ${v} WHERE action <> 'deleted'`;
}

/** calendar_dates.txt rows per feed: side, service_id, date, exception_type. */
function exceptionSidesSql(view: string | null): string {
  if (view == null)
    return `SELECT NULL::VARCHAR AS side, NULL::VARCHAR AS service_id, NULL::VARCHAR AS date,
      NULL::VARCHAR AS exception_type WHERE false`;
  const v = ident(view);
  return `SELECT 'base' AS side, key AS service_id, ${baseOf('date')} AS date,
        ${baseOf('exception_type')} AS exception_type
      FROM ${v} WHERE action <> 'added'
    UNION ALL
    SELECT 'new', key, n_date, n_exception_type FROM ${v} WHERE action <> 'deleted'`;
}

/** trips.txt rows per feed: side, service_id, route_id. */
function tripSidesSql(view: string | null): string {
  if (view == null)
    return `SELECT NULL::VARCHAR AS side, NULL::VARCHAR AS service_id, NULL::VARCHAR AS route_id WHERE false`;
  const v = ident(view);
  return `SELECT 'base' AS side, ${baseOf('service_id')} AS service_id, ${baseOf('route_id')} AS route_id
      FROM ${v} WHERE action <> 'added'
    UNION ALL
    SELECT 'new', n_service_id, n_route_id FROM ${v} WHERE action <> 'deleted'`;
}

const DATE_RE = `'^[0-9]{8}$'`;

/**
 * CREATE TABLE `name` of every service's active dates per feed (`active`
 * above): its calendar.txt weekdays from start_date to end_date (a period
 * that isn't two YYYYMMDD dates gives none), plus its type 1 exceptions,
 * minus its type 2 ones.
 */
export function activeDatesTableSql(v: CalendarRawViews, name: string): string {
  const weekdays = `[${WEEKDAY_KEYS.join(', ')}]`;
  return `CREATE OR REPLACE TABLE ${ident(name)} AS
  WITH cal AS (${calendarSidesSql(v.calendar)}),
  exc AS (${exceptionSidesSql(v.dates)}),
  cal_days AS (
    SELECT side, service_id, strftime(d, '%Y%m%d') AS date FROM (
      SELECT side, service_id, ${weekdays} AS w,
        unnest(generate_series(strptime(start_date, '%Y%m%d'), strptime(end_date, '%Y%m%d'), INTERVAL 1 DAY)) AS d
      FROM cal
      WHERE regexp_matches(start_date, ${DATE_RE}) AND regexp_matches(end_date, ${DATE_RE})
        AND try_strptime(start_date, '%Y%m%d') IS NOT NULL AND try_strptime(end_date, '%Y%m%d') IS NOT NULL
    ) WHERE w[isodow(d)] = '1'
  )
  SELECT side, service_id, date FROM (
    (SELECT side, service_id, date FROM cal_days
      UNION SELECT side, service_id, date FROM exc WHERE exception_type = '1')
    EXCEPT SELECT side, service_id, date FROM exc WHERE exception_type = '2'
  ) ORDER BY side, service_id, date`;
}

/** Shared CTEs of the services and days tables. */
function serviceCtes(v: CalendarRawViews): string {
  const changed = [
    v.calendar &&
      `SELECT key AS service_id FROM ${ident(v.calendar)} WHERE action IN ('added', 'deleted', 'modified')`,
    v.dates &&
      `SELECT key FROM ${ident(v.dates)} WHERE action IN ('added', 'deleted', 'modified')`,
  ].filter(Boolean);
  return `cal AS (${calendarSidesSql(v.calendar)}),
  exc AS (${exceptionSidesSql(v.dates)}),
  ids AS (
    SELECT service_id, bool_or(side = 'base') AS in_base, bool_or(side = 'new') AS in_new
    FROM (SELECT side, service_id FROM cal UNION SELECT side, service_id FROM exc)
    GROUP BY service_id
  ),
  changed AS (${changed.length > 0 ? changed.join(' UNION ') : 'SELECT NULL::VARCHAR AS service_id WHERE false'}),
  svc AS (
    SELECT i.service_id, i.in_base, i.in_new,
      CASE WHEN NOT i.in_base THEN 'added' WHEN NOT i.in_new THEN 'deleted'
        WHEN i.service_id IN (SELECT service_id FROM changed) THEN 'modified' ELSE 'unchanged' END AS status
    FROM ids i
  )`;
}

/**
 * CREATE TABLE `name` of the services (`services` above), from the raw
 * views and the active dates table.
 */
export function servicesTableSql(
  v: CalendarRawViews,
  activeTable: string,
  name: string,
): string {
  const a = ident(activeTable);
  return `CREATE OR REPLACE TABLE ${ident(name)} AS
  WITH ${serviceCtes(v)},
  trips AS (
    SELECT service_id,
      count(*) FILTER (WHERE side = 'base')::INTEGER AS trips_base,
      count(*) FILTER (WHERE side = 'new')::INTEGER AS trips_new,
      list_sort(list_distinct(list(route_id) FILTER (WHERE side = 'base'))) AS route_ids_base,
      list_sort(list_distinct(list(route_id) FILTER (WHERE side = 'new'))) AS route_ids_new
    FROM (${tripSidesSql(v.trips)}) GROUP BY service_id
  ),
  act AS (
    SELECT service_id,
      count(*) FILTER (WHERE side = 'base')::INTEGER AS days_base,
      count(*) FILTER (WHERE side = 'new')::INTEGER AS days_new,
      min(date) FILTER (WHERE side = 'base') AS first_base,
      max(date) FILTER (WHERE side = 'base') AS last_base,
      min(date) FILTER (WHERE side = 'new') AS first_new,
      max(date) FILTER (WHERE side = 'new') AS last_new
    FROM ${a} GROUP BY service_id
  ),
  flips AS (
    SELECT service_id,
      count(*) FILTER (WHERE n)::INTEGER AS gained,
      count(*) FILTER (WHERE NOT n)::INTEGER AS lost
    FROM (
      SELECT service_id, date, bool_or(side = 'new') AS n
      FROM ${a} WHERE service_id IN (SELECT service_id FROM svc WHERE in_base AND in_new)
      GROUP BY service_id, date HAVING count(*) = 1
    ) GROUP BY service_id
  )
  SELECT s.service_id, s.status,
    coalesce(t.route_ids_base, []::VARCHAR[]) AS route_ids_base,
    coalesce(t.route_ids_new, []::VARCHAR[]) AS route_ids_new,
    coalesce(t.trips_base, 0) AS trips_base, coalesce(t.trips_new, 0) AS trips_new,
    CASE WHEN s.in_base THEN coalesce(x.days_base, 0) END AS active_days_base,
    CASE WHEN s.in_new THEN coalesce(x.days_new, 0) END AS active_days_new,
    x.first_base AS first_date_base, x.last_base AS last_date_base,
    x.first_new AS first_date_new, x.last_new AS last_date_new,
    coalesce(f.gained, 0) AS gained, coalesce(f.lost, 0) AS lost
  FROM svc s
  LEFT JOIN trips t USING (service_id)
  LEFT JOIN act x USING (service_id)
  LEFT JOIN flips f USING (service_id)
  ORDER BY s.service_id`;
}

/**
 * CREATE TABLE `name` of the service-day changes (`days` above). A kept
 * service's reason code follows the build's explainDateChange: an
 * exception that differs, else a calendar.txt row added or removed, else
 * the date entering or leaving the period, else its weekday.
 */
export function serviceDatesTableSql(
  v: CalendarRawViews,
  activeTable: string,
  name: string,
): string {
  const a = ident(activeTable);
  const weekdays = `[${WEEKDAY_KEYS.map((k) => `nc.${k}`).join(', ')}]`;
  return `CREATE OR REPLACE TABLE ${ident(name)} AS
  WITH ${serviceCtes(v)},
  ends AS (
    SELECT x.date, x.service_id, CASE s.status WHEN 'added' THEN 'added' ELSE 'removed' END AS change,
      NULL::VARCHAR AS reason_code
    FROM ${a} x JOIN svc s USING (service_id)
    WHERE (s.status = 'added' AND x.side = 'new') OR (s.status = 'deleted' AND x.side = 'base')
  ),
  kept AS (SELECT service_id FROM svc WHERE in_base AND in_new),
  flips AS (
    SELECT service_id, date, CASE WHEN bool_or(side = 'new') THEN 'gained' ELSE 'lost' END AS change
    FROM ${a} WHERE service_id IN (SELECT service_id FROM kept)
    GROUP BY service_id, date HAVING count(*) = 1
  ),
  exc_pairs AS (
    SELECT service_id, date,
      max(exception_type) FILTER (WHERE side = 'base') AS be,
      max(exception_type) FILTER (WHERE side = 'new') AS ne
    FROM exc WHERE service_id IN (SELECT service_id FROM kept)
    GROUP BY service_id, date
  ),
  kept_days AS (
    SELECT coalesce(f.service_id, e.service_id) AS service_id, coalesce(f.date, e.date) AS date,
      coalesce(f.change, 'exception_only') AS change, e.be, e.ne
    FROM flips f FULL JOIN exc_pairs e ON e.service_id = f.service_id AND e.date = f.date
    WHERE f.service_id IS NOT NULL OR e.be IS DISTINCT FROM e.ne
  )
  SELECT * FROM (
    SELECT date, service_id, change, reason_code FROM ends
    UNION ALL
    SELECT k.date, k.service_id, k.change,
      CASE
        WHEN k.be IS DISTINCT FROM k.ne THEN
          CASE WHEN k.be IS NULL THEN 'exception_added' WHEN k.ne IS NULL THEN 'exception_removed'
            ELSE 'exception_type_changed' END
        WHEN bc.service_id IS NULL AND nc.service_id IS NOT NULL THEN 'calendar_added'
        WHEN bc.service_id IS NOT NULL AND nc.service_id IS NULL THEN 'calendar_removed'
        WHEN (k.date >= bc.start_date AND k.date <= bc.end_date)
          IS DISTINCT FROM (k.date >= nc.start_date AND k.date <= nc.end_date) THEN
          CASE WHEN k.date >= nc.start_date AND k.date <= nc.end_date THEN 'period_extended'
            ELSE 'period_shortened' END
        WHEN ${weekdays}[isodow(strptime(k.date, '%Y%m%d'))] = '1' THEN 'weekday_added'
        ELSE 'weekday_removed'
      END
    FROM kept_days k
    LEFT JOIN cal bc ON bc.side = 'base' AND bc.service_id = k.service_id
    LEFT JOIN cal nc ON nc.side = 'new' AND nc.service_id = k.service_id
  ) ORDER BY date, service_id`;
}
