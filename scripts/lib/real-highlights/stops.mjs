/**
 * Stop highlights of the GTFS Diff engine (docs/highlights.md of
 * gtfs-diff-engine; `_removed_stops`, `_added_stops`, `_moved_stops` in its
 * highlights.py), from raw/stops.parquet, raw/stop_times.parquet,
 * raw/trips.parquet and raw/routes.parquet:
 *
 *   stop_removed  a boarding stop (location_type 0 or empty) of the old feed
 *                 with no match in the new feed and no new, unmatched boarding
 *                 stop within 100 m. Listed by old trips serving it, most
 *                 first (then stop_id).
 *   stop_added    a boarding stop of the new feed with no match in the old
 *                 feed and no old, unmatched boarding stop within 100 m, with
 *                 the routes of the new trips serving it (short name, else
 *                 long name, else route_id; most trips first, then name).
 *                 Listed by new trips serving it, most first (then stop_id).
 *   stop_moved    a matched stop (any location_type) at least
 *                 ctx.params.stop_moved_m from its old position. Listed by
 *                 distance, largest first (then stop_id).
 *
 * Matching: by stop_id, as this build pairs stops (a row in both feeds is a
 * match; 'deleted' rows are old-only, 'added' new-only). The engine first
 * pairs stops of the same location_type within 5 m ("same place", same name
 * first) and only then by stop_id, so a stop re-created under a new id at the
 * same spot is a match there and an added + removed pair here (both usually
 * suppressed by the 100 m rule anyway).
 *
 * Distances are the engine's (`_metres`): equirectangular, 111,320 m per
 * degree, the longitude difference scaled by cos(latitude of the first
 * point). Coordinates outside +-90 / +-180 or not numbers count as missing.
 * The 100 m search is a 100 m latitude-band hash join plus the engine's
 * bounding box, so thousands of added and removed stops stay cheap.
 *
 * Trips served: distinct trip ids among each feed's stop_times rows at the
 * stop (base rows: base_line set, b_stop_id, base_key; new rows: new_line
 * set, n_stop_id, new_key). A new trip's route comes from raw/trips.parquet
 * (n_route_id), else the stop_times route_id column.
 */

const REPLACEMENT_M = 100;
const METERS_PER_DEGREE = 111320;

/** The engine's `_metres`: equirectangular distance in metres. */
function metres(lat1, lon1, lat2, lon2) {
  return `(${METERS_PER_DEGREE} * sqrt(pow(${lat2} - ${lat1}, 2) + pow((${lon2} - ${lon1}) * cos(radians(${lat1})), 2)))`;
}

/** NULL unless a number within +-limit (the engine's coord_sql). */
function coord(expr, limit) {
  const v = `try_cast(trim(${expr}) AS DOUBLE)`;
  return `(CASE WHEN abs(${v}) <= ${limit} THEN ${v} END)`;
}

/** NULL for empty or blank strings. */
const blankNull = (expr) => `nullif(trim(${expr}), '')`;

/**
 * Per-side value SQL for a raw table's GTFS columns, NULL when the table has
 * no such column. Compact tables blank only unchanged rows' b_<col> where
 * it equals n_<col>; modified rows keep their real base value, so only
 * unchanged rows fall back to n_<col>.
 */
function columnsOf(columns, compact) {
  const has = new Set(columns);
  const q = (c) => (has.has(c) ? `"${c}"` : 'NULL');
  return {
    has: (c) => has.has(c),
    base: (col) => {
      const b = q(`b_${col}`);
      if (!compact) return b;
      return `(CASE WHEN base_line IS NULL THEN NULL WHEN action = 'unchanged' THEN coalesce(${b}, ${q(`n_${col}`)}) ELSE ${b} END)`;
    },
    new: (col) => q(`n_${col}`),
  };
}

const num = (x) => (x == null ? null : Number(x));
const fmtInt = (x) => Math.round(Number(x)).toLocaleString('en-US');
/** The engine's `_name`: "id (name)", or the id alone. */
const label = (name, stopId) => (name ? `${stopId} (${name})` : stopId);
/** The engine's `_routes`: first three, then "and N more". */
function routesText(routes) {
  const more = routes.length > 3 ? ` and ${routes.length - 3} more` : '';
  return `route${routes.length > 1 ? 's' : ''} ${routes.slice(0, 3).join(', ')}${more}`;
}
const ref = (feed, stopId) => ({ file_name: 'stops.txt', feed, identifier: { stop_id: stopId } });

/** Views and the per-side stop points; null when there is no stops table. */
async function prepare(ctx) {
  const stopCols = await ctx.rawView('stops.txt', 'hl_stops_raw');
  if (!stopCols) return null;
  const s = columnsOf(stopCols, ctx.raw('stops.txt').compact);
  const side = (feed) => {
    const v = feed === 'base' ? s.base : s.new;
    const line = feed === 'base' ? 'base_line' : 'new_line';
    const other = feed === 'base' ? 'new_line' : 'base_line';
    return `
      SELECT nullif(${v('stop_id')}, '') AS stop_id,
             ${blankNull(v('stop_name'))} AS stop_name,
             ${coord(v('stop_lat'), 90)} AS lat,
             ${coord(v('stop_lon'), 180)} AS lon,
             coalesce(${blankNull(v('location_type'))}, '0') = '0' AS boarding,
             ${other} IS NOT NULL AS matched
      FROM hl_stops_raw WHERE ${line} IS NOT NULL`;
  };
  await ctx.query(`CREATE OR REPLACE TEMP TABLE hl_base_stops AS ${side('base')}`);
  await ctx.query(`CREATE OR REPLACE TEMP TABLE hl_new_stops AS ${side('new')}`);
  // Each feed's unmatched boarding stops, the candidates on both sides.
  for (const feed of ['base', 'new']) {
    await ctx.query(`
      CREATE OR REPLACE TEMP TABLE hl_${feed}_unmatched AS
      SELECT stop_id, stop_name, lat, lon,
             floor(lat * ${METERS_PER_DEGREE} / ${REPLACEMENT_M})::BIGINT AS band
      FROM hl_${feed}_stops WHERE boarding AND NOT matched AND stop_id IS NOT NULL`);
  }
  const stCols = await ctx.rawView('stop_times.txt', 'hl_st_raw');
  const tripCols = await ctx.rawView('trips.txt', 'hl_trips_raw');
  const routeCols = await ctx.rawView('routes.txt', 'hl_routes_raw');
  return {
    st: stCols && columnsOf(stCols, ctx.raw('stop_times.txt').compact),
    stHasRoute: Boolean(stCols?.includes('route_id')),
    trips: tripCols && columnsOf(tripCols, ctx.raw('trips.txt').compact),
    routes: routeCols && columnsOf(routeCols, ctx.raw('routes.txt').compact),
  };
}

/**
 * Unmatched boarding stops of `feed` with no unmatched boarding stop of the
 * other feed within 100 m (stops without coordinates are kept, as in the
 * engine). Columns: stop_id, stop_name, lat, lon.
 */
function lonelySql(feed) {
  const other = feed === 'base' ? 'new' : 'base';
  const latR = REPLACEMENT_M / METERS_PER_DEGREE;
  return `
    WITH mine AS (SELECT * FROM hl_${feed}_unmatched),
    theirs AS (
      SELECT *, unnest([band - 1, band, band + 1]) AS probe
      FROM hl_${other}_unmatched WHERE lat IS NOT NULL
    ),
    near AS (
      SELECT m.stop_id, min(${metres('m.lat', 'm.lon', 't.lat', 't.lon')}) AS d
      FROM mine m JOIN theirs t ON t.probe = m.band
       AND abs(t.lat - m.lat) <= ${latR}
       AND abs(t.lon - m.lon) <= ${latR} / greatest(cos(radians(m.lat)), 0.3)
      GROUP BY m.stop_id
    )
    SELECT m.stop_id, m.stop_name, m.lat, m.lon
    FROM mine m LEFT JOIN near n USING (stop_id)
    WHERE n.d IS NULL OR n.d > ${REPLACEMENT_M}`;
}

async function removedStops(ctx, p) {
  const served = p.st
    ? `SELECT ${p.st.base('stop_id')} AS stop_id, count(DISTINCT base_key)::BIGINT AS trips
       FROM hl_st_raw
       WHERE base_line IS NOT NULL AND ${p.st.base('stop_id')} IN (SELECT stop_id FROM gone)
       GROUP BY 1`
    : 'SELECT NULL::VARCHAR AS stop_id, 0::BIGINT AS trips WHERE false';
  const rows = await ctx.query(`
    WITH gone AS (${lonelySql('base')}),
    served AS (${served})
    SELECT g.stop_id, g.stop_name, g.lat, g.lon, coalesce(s.trips, 0)::DOUBLE AS trips
    FROM gone g LEFT JOIN served s USING (stop_id)
    ORDER BY coalesce(s.trips, 0) DESC, g.stop_id`);
  return rows.map((r) => ({
    code: 'stop_removed',
    message: `Stop ${label(r.stop_name, r.stop_id)} was removed, with no new stop within ${REPLACEMENT_M} m to replace it.`,
    files: ['stops.txt'],
    references: [ref('base', r.stop_id)],
    details: {
      stop_name: r.stop_name ?? null,
      lat: num(r.lat),
      lon: num(r.lon),
      base_trips: Number(r.trips),
    },
  }));
}

async function addedStops(ctx, p) {
  let served = 'SELECT NULL::VARCHAR AS stop_id, NULL::VARCHAR AS route, 0::BIGINT AS trips WHERE false';
  if (p.st) {
    const tripRoute = p.trips
      ? `(SELECT new_key AS trip_id, any_value(nullif(${p.trips.new('route_id')}, '')) AS route_id
          FROM hl_trips_raw WHERE new_line IS NOT NULL GROUP BY 1)`
      : '(SELECT NULL::VARCHAR AS trip_id, NULL::VARCHAR AS route_id WHERE false)';
    const routeName = p.routes
      ? `(SELECT ${p.routes.new('route_id')} AS route_id,
                 any_value(coalesce(${blankNull(p.routes.new('route_short_name'))},
                   ${blankNull(p.routes.new('route_long_name'))}, ${p.routes.new('route_id')})) AS route
          FROM hl_routes_raw WHERE new_line IS NOT NULL GROUP BY 1)`
      : '(SELECT NULL::VARCHAR AS route_id, NULL::VARCHAR AS route WHERE false)';
    const stRoute = p.stHasRoute ? 'route_id' : 'NULL::VARCHAR';
    served = `
      SELECT x.stop_id, coalesce(r.route, x.route_id) AS route,
             count(DISTINCT x.trip_id)::BIGINT AS trips
      FROM (
        SELECT st.stop_id, st.trip_id, coalesce(t.route_id, nullif(st.route_id, '')) AS route_id
        FROM (
          SELECT ${p.st.new('stop_id')} AS stop_id, new_key AS trip_id, ${stRoute} AS route_id
          FROM hl_st_raw
          WHERE new_line IS NOT NULL AND ${p.st.new('stop_id')} IN (SELECT stop_id FROM fresh)
        ) st
        LEFT JOIN ${tripRoute} t ON t.trip_id = st.trip_id
      ) x
      LEFT JOIN ${routeName} r ON r.route_id = x.route_id
      GROUP BY ALL`;
  }
  const rows = await ctx.query(`
    WITH fresh AS (${lonelySql('new')}),
    served AS (${served}),
    per_stop AS (
      SELECT stop_id, sum(trips) AS trips,
             list(route ORDER BY trips DESC, route) FILTER (WHERE route IS NOT NULL) AS routes
      FROM served GROUP BY stop_id
    )
    SELECT f.stop_id, f.stop_name, f.lat, f.lon,
           coalesce(p.trips, 0)::DOUBLE AS trips, coalesce(p.routes, []) AS routes
    FROM fresh f LEFT JOIN per_stop p USING (stop_id)
    ORDER BY coalesce(p.trips, 0) DESC, f.stop_id`);
  return rows.map((r) => {
    const trips = Number(r.trips);
    const routes = (r.routes ?? []).map(String);
    const servedText = routes.length
      ? `Served by ${routesText(routes)} (${fmtInt(trips)} trip${trips !== 1 ? 's' : ''}).`
      : 'No trip serves it.';
    return {
      code: 'stop_added',
      message: `Stop ${label(r.stop_name, r.stop_id)} was added, with no removed stop within ${REPLACEMENT_M} m that it replaces. ${servedText}`,
      files: ['stops.txt'],
      references: [ref('new', r.stop_id)],
      details: {
        stop_name: r.stop_name ?? null,
        lat: num(r.lat),
        lon: num(r.lon),
        new_trips: trips,
        routes,
      },
    };
  });
}

async function movedStops(ctx) {
  const threshold = Number(ctx.params.stop_moved_m ?? 50);
  const d = metres('o.lat', 'o.lon', 'n.lat', 'n.lon');
  const rows = await ctx.query(`
    SELECT o.stop_id, coalesce(n.stop_name, o.stop_name) AS stop_name,
           o.lat AS olat, o.lon AS olon, n.lat AS nlat, n.lon AS nlon, ${d} AS m
    FROM hl_base_stops o JOIN hl_new_stops n USING (stop_id)
    WHERE o.matched AND ${d} >= ${threshold}
    ORDER BY m DESC, o.stop_id`);
  return rows.map((r) => ({
    code: 'stop_moved',
    message: `Stop ${label(r.stop_name, r.stop_id)} moved ${fmtInt(r.m)} m.`,
    files: ['stops.txt'],
    references: [ref('base', r.stop_id), ref('new', r.stop_id)],
    details: {
      stop_name: r.stop_name ?? null,
      distance_m: Math.round(Number(r.m) * 10) / 10,
      base: [num(r.olat), num(r.olon)],
      new: [num(r.nlat), num(r.nlon)],
    },
  }));
}

export async function find(ctx) {
  const p = await prepare(ctx);
  if (!p) return [];
  return [
    ...(await removedStops(ctx, p)),
    ...(await addedStops(ctx, p)),
    ...(await movedStops(ctx)),
  ];
}
