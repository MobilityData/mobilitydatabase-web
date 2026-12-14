/**
 * Service highlights (docs/highlights.md of gtfs-diff-engine), from
 * raw/calendar.parquet, raw/calendar_dates.parquet and raw/trips.parquet
 * (every row of either feed; a row is in the base feed when base_line is
 * set, in the new feed when new_line is set).
 *
 * A service runs on a date in a feed when calendar.txt has that weekday set
 * within start_date..end_date, or calendar_dates.txt adds it (exception_type
 * 1), unless calendar_dates.txt removes it (exception_type 2). A date's trips
 * in a feed are the trips of the services running that day. The expansion is
 * done in DuckDB, never per trip in JS.
 *
 *   service_periods_do_not_overlap  each feed's period is its first to last
 *       date with trips; reported once when the two periods share no day.
 *       details: base_first, base_last, new_first, new_last, gap_days (days
 *       strictly between them). No references.
 *   service_day_without_trips  dates from params.as_of on, within the new
 *       feed's period (feed_info feed_start_date / feed_end_date, each bound
 *       falling back to the first / last date any new calendar runs), with
 *       trips in the base feed and none in the new one. Consecutive dates
 *       make one item; items in date order. details: date_from, date_to,
 *       days, base_trips_min, base_trips_max. No references.
 *
 * Nothing is reported without trips.txt or without any calendar file, as
 * the engine does. Dates in details are YYYY-MM-DD.
 */

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DATE_RE = `'^[0-9]{8}$'`;
const SERVICE_FILES = ['calendar.txt', 'calendar_dates.txt', 'trips.txt'];
const PERIOD_FILES = ['calendar.txt', 'calendar_dates.txt'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** 'YYYY-MM-DD' -> Date at UTC midnight. */
const utc = (iso) => new Date(`${iso}T00:00:00Z`);
/** 'Jan 5, 2026' */
const longDate = (iso) => {
  const d = utc(iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
};
/** 'Mon Jan 5' */
const shortDay = (iso) => {
  const d = utc(iso);
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};
const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);
const num = (x) => Number(x).toLocaleString('en-US');
/** 'YYYYMMDD' -> 'YYYY-MM-DD', or null when it isn't one. */
const isoOf = (s) => {
  const t = String(s ?? '').trim();
  return /^[0-9]{8}$/.test(t) ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6)}` : null;
};

/** SQL: a YYYYMMDD string column as DATE, NULL when it isn't one. */
const dateOf = (expr) =>
  `(CASE WHEN regexp_matches(trim(${expr}), ${DATE_RE}) THEN try_strptime(trim(${expr}), '%Y%m%d')::DATE END)`;

/** Per-feed rows of a raw table: SELECT side, <cols> (trimmed) for both feeds. */
function sidesSql(ctx, file, view, cols, columns) {
  const pick = (side, c) => {
    if (!columns.includes(`b_${c}`) && !columns.includes(`n_${c}`)) return `NULL::VARCHAR AS ${c}`;
    const expr = side === 'base' ? ctx.baseCol(file, c) : ctx.newCol(c);
    return `trim(${expr}) AS ${c}`;
  };
  return ['base', 'new']
    .map(
      (side) =>
        `SELECT '${side}' AS side, ${cols.map((c) => pick(side, c)).join(', ')}
         FROM ${view} WHERE ${side}_line IS NOT NULL`,
    )
    .join(' UNION ALL ');
}

/**
 * Builds the temp tables svc_active (side, service_id, d DATE: every date a
 * service runs) and svc_day_trips (side, d, trips: trips running per date).
 * Returns false when there is nothing to compute.
 */
async function buildTables(ctx) {
  const calCols = await ctx.rawView('calendar.txt', 'svc_cal_raw');
  const excCols = await ctx.rawView('calendar_dates.txt', 'svc_exc_raw');
  const tripCols = await ctx.rawView('trips.txt', 'svc_trips_raw');
  if (!tripCols || (!calCols && !excCols)) return false;

  const cal = calCols
    ? sidesSql(ctx, 'calendar.txt', 'svc_cal_raw', ['service_id', ...WEEKDAYS, 'start_date', 'end_date'], calCols)
    : `SELECT NULL::VARCHAR AS side, NULL::VARCHAR AS service_id, ${[...WEEKDAYS, 'start_date', 'end_date']
        .map((c) => `NULL::VARCHAR AS ${c}`)
        .join(', ')} WHERE false`;
  const exc = excCols
    ? sidesSql(ctx, 'calendar_dates.txt', 'svc_exc_raw', ['service_id', 'date', 'exception_type'], excCols)
    : `SELECT NULL::VARCHAR AS side, NULL::VARCHAR AS service_id, NULL::VARCHAR AS date,
         NULL::VARCHAR AS exception_type WHERE false`;
  const trips = sidesSql(ctx, 'trips.txt', 'svc_trips_raw', ['service_id'], tripCols);

  await ctx.query(`CREATE OR REPLACE TEMP TABLE svc_active AS
    WITH cal AS (
      SELECT side, service_id, [${WEEKDAYS.join(', ')}] AS w,
        ${dateOf('start_date')} AS d0, ${dateOf('end_date')} AS d1
      FROM (${cal})
    ),
    exc AS (SELECT side, service_id, ${dateOf('date')} AS d, exception_type FROM (${exc})),
    cal_days AS (
      SELECT side, service_id, d FROM (
        SELECT side, service_id, w,
          unnest(generate_series(d0::TIMESTAMP, d1::TIMESTAMP, INTERVAL 1 DAY))::DATE AS d
        FROM cal WHERE d0 IS NOT NULL AND d1 IS NOT NULL AND d0 <= d1
      ) WHERE w[isodow(d)] = '1'
    )
    SELECT side, service_id, d FROM (
      (SELECT side, service_id, d FROM cal_days
        UNION SELECT side, service_id, d FROM exc WHERE exception_type = '1' AND d IS NOT NULL)
      EXCEPT SELECT side, service_id, d FROM exc WHERE exception_type = '2' AND d IS NOT NULL
    )`);
  await ctx.query(`CREATE OR REPLACE TEMP TABLE svc_day_trips AS
    WITH t AS (
      SELECT side, service_id, count(*) AS n FROM (${trips})
      WHERE service_id IS NOT NULL GROUP BY side, service_id
    )
    SELECT a.side, a.d, sum(t.n)::INTEGER AS trips
    FROM svc_active a JOIN t USING (side, service_id)
    GROUP BY a.side, a.d`);
  return true;
}

/** The new feed's feed_info start and end dates (YYYY-MM-DD or null). */
function newFeedInfoPeriod(ctx) {
  let start = isoOf(ctx.report.feeds?.new?.start);
  let end = isoOf(ctx.report.feeds?.new?.end);
  if (!start || !end) {
    let rows = [];
    try {
      rows = ctx.zipCsv('new', 'feed_info.txt')?.rows ?? [];
    } catch {
      rows = [];
    }
    const starts = rows.map((r) => isoOf(r.feed_start_date)).filter(Boolean).sort();
    const ends = rows.map((r) => isoOf(r.feed_end_date)).filter(Boolean).sort();
    start ??= starts[0] ?? null;
    end ??= ends.at(-1) ?? null;
  }
  return { start, end };
}

async function periodsDoNotOverlap(ctx) {
  const rows = await ctx.query(`SELECT side, strftime(min(d), '%Y-%m-%d') AS first,
      strftime(max(d), '%Y-%m-%d') AS last
    FROM svc_day_trips WHERE trips > 0 GROUP BY side`);
  const span = Object.fromEntries(rows.map((r) => [r.side, r]));
  const b = span.base;
  const n = span.new;
  if (!b || !n || (n.first <= b.last && b.first <= n.last)) return [];
  const later = n.first > b.last;
  const gap = (later ? daysBetween(b.last, n.first) : daysBetween(n.last, b.first)) - 1;
  const between = gap ? `${num(gap)} day${gap !== 1 ? 's' : ''} without service between them` : 'nothing in between';
  const order = later ? '' : ' The new feed ends before the old one starts.';
  return [
    {
      code: 'service_periods_do_not_overlap',
      message:
        `The feeds have no day of service in common: the old feed runs from ${longDate(b.first)} ` +
        `to ${longDate(b.last)}, the new one from ${longDate(n.first)} to ${longDate(n.last)}, ` +
        `with ${between}.${order}`,
      files: PERIOD_FILES,
      references: [],
      details: {
        base_first: b.first,
        base_last: b.last,
        new_first: n.first,
        new_last: n.last,
        gap_days: gap,
      },
    },
  ];
}

async function daysWithoutTrips(ctx) {
  const asOf = String(ctx.params.as_of);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error(`Bad as_of: ${asOf}`);
  const info = newFeedInfoPeriod(ctx);
  const sql = (s) => (s ? `DATE ${ctx.sqlString(s)}` : 'NULL::DATE');
  // Runs of consecutive dates (gaps and islands), in date order.
  const rows = await ctx.query(`
    WITH period AS (
      SELECT coalesce(${sql(info.start)}, (SELECT min(d) FROM svc_active WHERE side = 'new')) AS first_day,
             coalesce(${sql(info.end)}, (SELECT max(d) FROM svc_active WHERE side = 'new')) AS last_day
    ),
    lost AS (
      SELECT o.d, o.trips FROM svc_day_trips o CROSS JOIN period
      LEFT JOIN svc_day_trips n ON n.side = 'new' AND n.d = o.d AND n.trips > 0
      WHERE o.side = 'base' AND o.trips > 0 AND n.d IS NULL
        AND o.d >= DATE ${ctx.sqlString(asOf)}
        AND o.d BETWEEN period.first_day AND period.last_day
    ),
    runs AS (
      SELECT d, trips, d - (row_number() OVER (ORDER BY d))::INTEGER AS grp FROM lost
    )
    SELECT strftime(min(d), '%Y-%m-%d') AS date_from, strftime(max(d), '%Y-%m-%d') AS date_to,
      count(*)::INTEGER AS days, min(trips)::INTEGER AS lo, max(trips)::INTEGER AS hi
    FROM runs GROUP BY grp ORDER BY min(d)`);
  return rows.map((r) => {
    const one = r.date_from === r.date_to;
    const trips = r.lo === r.hi ? num(r.hi) : `${num(r.lo)} to ${num(r.hi)}`;
    const when = one
      ? `on ${shortDay(r.date_from)}, ${r.date_from.slice(0, 4)}`
      : `from ${shortDay(r.date_from)} to ${shortDay(r.date_to)}, ${r.date_to.slice(0, 4)} (${r.days} days)`;
    return {
      code: 'service_day_without_trips',
      message: `No trips ${when}; the old feed had ${trips} trips${one ? '' : ' a day'}.`,
      files: SERVICE_FILES,
      references: [],
      details: {
        date_from: r.date_from,
        date_to: r.date_to,
        days: r.days,
        base_trips_min: r.lo,
        base_trips_max: r.hi,
      },
    };
  });
}

export async function find(ctx) {
  if (!(await buildTables(ctx))) return [];
  return [...(await periodsDoNotOverlap(ctx)), ...(await daysWithoutTrips(ctx))];
}
