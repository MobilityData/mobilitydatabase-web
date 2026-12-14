/**
 * Real highlights for trips and shapes: `stop_order_changed` and
 * `shape_moved` (gtfs-diff-engine docs/highlights.md).
 *
 * stop_order_changed: a matched trip (raw/trips.parquet row with both
 * base_key and new_key) whose shared stops come in another order.
 *   - Compared: the stops each side of the trip visits exactly once and
 *     the other side visits too (added / removed stops do not count), in
 *     base stop_sequence order vs new stop_sequence order.
 *   - The stops that changed place are those outside the longest run still
 *     in the old order (longest increasing subsequence of the base positions
 *     taken in new order; ties resolved by the classic patience algorithm).
 *   - One item per route and set of moved stops, listed by trips, most first.
 *   - DuckDB prefilter: a matched trip whose stop_times rows are all paired
 *     with the same stop_id on both sides keeps its order, so only trips
 *     with an unpaired row or a changed stop_id are compared, in batches of
 *     TRIPS_PER_BATCH; a window check (a stop earlier in the new trip than
 *     the one before it in base order) finds the reordered ones, and only
 *     those trips' stop lists reach JS.
 *   - `base_after` / `new_after`: the stop before the moved stop in each
 *     feed's list of compared stops (null when first). `base_order` /
 *     `new_order`: the example trip's compared stops in each feed's order.
 *     `stop_names`: names of the moved stops and of the stops they follow.
 *   - references: the example trip's stop_times.txt row of the first moved
 *     stop (in new order), in each feed.
 *
 * shape_moved: a matched shape whose points changed (status points,
 * redrawn, rerouted or renamed in analysis/shapes.parquet) whose line is at
 * least `shape_moved_m` from the other somewhere: the largest distance from
 * any point of either line to the other line (segment projection, both
 * ways). That is the shapes table's `deviation_m` for matched shapes
 * (generate-gtfs-entity-diff.mjs lineDeviation, on the full shapes
 * simplified at 0.5 m, so more exact than the stored lines, simplified at
 * 4 m), so it is reused; when it is missing and both lines
 * are stored, it is computed from the encoded polylines. Listed by distance,
 * largest first. details.route: the route with the most trips using the
 * shape (both feeds' `uses_*`), or null.
 */

import { decodePolyline } from '../../../src/app/screens/GtfsDiffToolV2/lib/entity-diff-codec.ts';
import { SHAPES_TABLE } from '../../../src/app/screens/GtfsDiffToolV2/lib/diff-layout.ts';
import { existsSync } from 'node:fs';

/** Shape statuses of a matched shape whose points changed. */
const MOVED_SHAPE_STATUSES = ['points', 'redrawn', 'rerouted', 'renamed'];

export async function find(ctx) {
  const routeNames = await loadRouteNames(ctx);
  return [...(await stopOrderChanged(ctx, routeNames)), ...(await shapeMoved(ctx, routeNames))];
}

// ── Lookups ─────────────────────────────────────────────────────────

/** First non-empty of several raw-table columns that exist, as SQL. */
function firstOf(ctx, file, cols, have) {
  const parts = [];
  for (const c of cols) {
    const hasNew = have.includes(`n_${c}`);
    const hasBase = have.includes(`b_${c}`);
    if (hasNew) parts.push(`nullif(trim(${ctx.newCol(c)}), '')`);
    // baseCol needs both columns; a column only the base feed has is b_<col> as is.
    if (hasBase) parts.push(`nullif(trim(${hasNew ? ctx.baseCol(file, c) : `"b_${c}"`}), '')`);
  }
  return parts.length ? `coalesce(${parts.join(', ')})` : 'NULL';
}

/** route_id -> short name, else long name, else route_id. */
async function loadRouteNames(ctx) {
  const cols = await ctx.rawView('routes.txt', 'ts_routes');
  const names = new Map();
  if (!cols) return names;
  const name = firstOf(ctx, 'routes.txt', ['route_short_name', 'route_long_name'], cols);
  for (const r of await ctx.query(`SELECT key AS id, ${name} AS name FROM ts_routes WHERE key IS NOT NULL`)) {
    if (r.name != null && !names.has(r.id)) names.set(r.id, r.name);
  }
  return names;
}

const routeName = (names, id) => (id == null ? null : (names.get(id) ?? id));

/** stop_id -> stop_name for the given ids. */
async function loadStopNames(ctx, ids) {
  const out = {};
  if (!ids.size) return out;
  const cols = await ctx.rawView('stops.txt', 'ts_stops');
  if (!cols) return out;
  const name = firstOf(ctx, 'stops.txt', ['stop_name'], cols);
  const list = [...ids].map((s) => ctx.sqlString(s)).join(', ');
  for (const r of await ctx.query(`SELECT key AS id, ${name} AS name FROM ts_stops WHERE key IN (${list})`)) {
    if (r.name != null) out[r.id] = r.name;
  }
  return out;
}

// ── stop_order_changed ──────────────────────────────────────────────

/**
 * Indices (into `seq`) of a longest strictly increasing subsequence:
 * patience sorting with predecessor links, rebuilt from the last tail.
 */
export function longestIncreasingRun(seq) {
  const tails = []; // index into seq of the smallest tail of each length
  const prev = new Array(seq.length).fill(-1);
  for (let i = 0; i < seq.length; i++) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (seq[tails[mid]] < seq[i]) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[i] = tails[lo - 1];
    tails[lo] = i;
  }
  const out = [];
  for (let i = tails.length ? tails[tails.length - 1] : -1; i !== -1; i = prev[i]) out.push(i);
  return out.reverse();
}

/** The stops of `newOrder` outside the longest run still in `baseOrder`'s order, in new order. */
export function movedStops(baseOrder, newOrder) {
  const pos = new Map(baseOrder.map((s, i) => [s, i]));
  const seq = newOrder.map((s) => pos.get(s));
  const kept = new Set(longestIncreasingRun(seq));
  return newOrder.filter((_, i) => !kept.has(i));
}

/** Candidate trips compared per DuckDB query: bounds its memory. */
const TRIPS_PER_BATCH = 20000;

async function stopOrderChanged(ctx, routeNames) {
  const cols = await ctx.rawView('stop_times.txt', 'ts_stop_times');
  const tripCols = await ctx.rawView('trips.txt', 'ts_trips');
  if (!cols || !tripCols) return [];
  const bStop = ctx.baseCol('stop_times.txt', 'stop_id');
  const bSeq = ctx.baseCol('stop_times.txt', 'stop_sequence');
  const route = tripCols.includes('route_id')
    ? 'route_id'
    : `coalesce(${ctx.newCol('route_id')}, ${ctx.baseCol('trips.txt', 'route_id')})`;

  // Matched trips with an unpaired stop_times row or a changed stop_id,
  // numbered in (new trip_id, base trip_id) order.
  await ctx.query(`
    CREATE OR REPLACE TEMP TABLE ts_candidates AS
    WITH c AS (
      SELECT DISTINCT base_key AS bk, new_key AS nk FROM ts_stop_times
      WHERE base_key IS NOT NULL AND new_key IS NOT NULL
        AND (base_line IS NULL OR new_line IS NULL OR ${bStop} IS DISTINCT FROM n_stop_id)
    )
    SELECT CAST(row_number() OVER (ORDER BY c.nk, c.bk) AS INTEGER) AS tid, c.bk, c.nk, t.route_id
    FROM c JOIN (
      SELECT base_key, new_key, any_value(${route}) AS route_id FROM ts_trips
      WHERE base_key IS NOT NULL AND new_key IS NOT NULL GROUP BY ALL
    ) t ON t.base_key = c.bk AND t.new_key = c.nk`);
  const [{ n }] = await ctx.query('SELECT CAST(count(*) AS INTEGER) AS n FROM ts_candidates');

  const rows = [];
  for (let from = 1; from <= n; from += TRIPS_PER_BATCH) {
    const to = from + TRIPS_PER_BATCH - 1;
    rows.push(
      ...(await ctx.query(`
        WITH st AS (
          SELECT c.tid, s.base_line, s.new_line, ${bStop} AS b_stop, s.n_stop_id AS n_stop,
            ${bSeq} AS b_seq, s.n_stop_sequence AS n_seq
          FROM ts_stop_times s
          JOIN (SELECT * FROM ts_candidates WHERE tid BETWEEN ${from} AND ${to}) c
            ON s.base_key = c.bk AND s.new_key = c.nk
        ),
        b AS (
          SELECT tid, b_stop AS s, min(TRY_CAST(b_seq AS DOUBLE)) AS q, min(b_seq) AS raw_seq
          FROM st WHERE base_line IS NOT NULL GROUP BY ALL HAVING count(*) = 1
        ),
        n AS (
          SELECT tid, n_stop AS s, min(TRY_CAST(n_seq AS DOUBLE)) AS q, min(n_seq) AS raw_seq
          FROM st WHERE new_line IS NOT NULL GROUP BY ALL HAVING count(*) = 1
        ),
        j AS (
          SELECT tid, s, b.q AS bq, n.q AS nq, b.raw_seq AS b_seq, n.raw_seq AS n_seq
          FROM b JOIN n USING (tid, s)
        ),
        -- Reordered: in base order, some stop comes earlier in the new trip
        -- than the one before it. Cheaper than comparing ordered lists.
        reordered AS (
          SELECT DISTINCT tid FROM (
            SELECT tid, (nq, n_seq) < lag((nq, n_seq)) OVER (PARTITION BY tid ORDER BY bq, b_seq) AS back FROM j
          ) WHERE back
        ),
        lists AS (
          SELECT tid,
            list(s ORDER BY bq, b_seq) AS base_order,
            list(s ORDER BY nq, n_seq) AS new_order,
            list(b_seq ORDER BY nq, n_seq) AS b_seqs,
            list(n_seq ORDER BY nq, n_seq) AS n_seqs
          FROM j SEMI JOIN reordered USING (tid) GROUP BY tid
        )
        SELECT c.bk, c.nk, c.route_id, l.base_order, l.new_order, l.b_seqs, l.n_seqs
        FROM lists l JOIN ts_candidates c USING (tid)
        WHERE l.base_order <> l.new_order
        ORDER BY tid`)),
    );
  }
  await ctx.query('DROP TABLE IF EXISTS ts_candidates');

  // Group by route and set of moved stops; the example is the group's first trip.
  const groups = new Map();
  for (const r of rows) {
    const moved = movedStops(r.base_order, r.new_order);
    if (!moved.length) continue;
    const key = `${r.route_id ?? ''}\u0000${[...moved].sort().join('\u0001')}`;
    const g = groups.get(key);
    if (g) g.trips++;
    else groups.set(key, { route_id: r.route_id ?? null, moved, trips: 1, example: r });
  }
  if (!groups.size) return [];

  const after = (order, s) => {
    const i = order.indexOf(s);
    return i > 0 ? order[i - 1] : null;
  };
  const named = new Set();
  for (const g of groups.values()) {
    const { base_order: bo, new_order: no } = g.example;
    g.stops = g.moved.map((s) => ({ stop_id: s, base_after: after(bo, s), new_after: after(no, s) }));
    for (const x of g.stops) for (const s of [x.stop_id, x.base_after, x.new_after]) if (s != null) named.add(s);
  }
  const names = await loadStopNames(ctx, named);

  const items = [...groups.values()].map((g) => {
    const ex = g.example;
    const route = routeName(routeNames, g.route_id);
    const first = g.moved[0];
    const at = ex.new_order.indexOf(first);
    const stopNames = {};
    for (const x of g.stops)
      for (const s of [x.stop_id, x.base_after, x.new_after]) if (s != null && names[s] != null) stopNames[s] = names[s];
    return {
      code: 'stop_order_changed',
      message: stopOrderMessage(route ?? '?', g.trips, g.stops, stopNames),
      files: ['stop_times.txt'],
      references: [
        { file_name: 'stop_times.txt', feed: 'base', identifier: { trip_id: ex.bk, stop_sequence: ex.b_seqs[at] } },
        { file_name: 'stop_times.txt', feed: 'new', identifier: { trip_id: ex.nk, stop_sequence: ex.n_seqs[at] } },
      ],
      details: {
        route,
        route_id: g.route_id,
        trips: g.trips,
        stops: g.stops,
        base_order: ex.base_order,
        new_order: ex.new_order,
        stop_names: stopNames,
      },
    };
  });
  items.sort(
    (a, b) =>
      b.details.trips - a.details.trips ||
      String(a.details.route).localeCompare(String(b.details.route)) ||
      a.details.stops.map((s) => s.stop_id).join().localeCompare(b.details.stops.map((s) => s.stop_id).join()),
  );
  return items;
}

function stopOrderMessage(route, trips, stops, names) {
  const label = (s) => (names[s] != null ? `${names[s]} (${s})` : `stop ${s}`);
  const tripsText = `${trips.toLocaleString('en-US')} ${trips === 1 ? 'trip' : 'trips'}`;
  if (stops.length === 1) {
    const [x] = stops;
    const now = x.new_after == null ? 'first' : `after ${label(x.new_after)}`;
    const was = x.base_after == null ? 'first' : `after ${label(x.base_after)}`;
    return `On route ${route}, ${tripsText} now ${trips === 1 ? 'calls' : 'call'} at ${label(x.stop_id)} ${now} instead of ${was}.`;
  }
  const shown = stops.slice(0, 3).map((x) => label(x.stop_id));
  const rest = stops.length - shown.length;
  const list = rest > 0 ? `${shown.join(', ')} and ${rest} more` : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
  return `On route ${route}, ${tripsText} ${trips === 1 ? 'calls' : 'call'} at ${stops.length} stops in another order: ${list}.`;
}

// ── shape_moved ─────────────────────────────────────────────────────

/** Local equirectangular projection in metres around `lat0` (as shape-match.mjs). */
function projector(lat0) {
  const k = Math.cos((lat0 * Math.PI) / 180) * 111320;
  return ([lon, lat]) => [lon * k, lat * 110540];
}

function pointSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Largest distance (m) from a point of `a` to the polyline `b` (projected points). */
function maxDistanceToLine(a, b) {
  let worst = 0;
  for (const p of a) {
    let min = b.length === 1 ? Math.hypot(p[0] - b[0][0], p[1] - b[0][1]) : Infinity;
    for (let i = 0; i + 1 < b.length && min > 0; i++) min = Math.min(min, pointSegment(p, b[i], b[i + 1]));
    if (min > worst) worst = min;
  }
  return worst;
}

/** Both ways: the largest gap between two encoded polylines, in metres. */
export function lineGapM(encA, encB) {
  const a = decodePolyline(encA);
  const b = decodePolyline(encB);
  if (!a.length || !b.length) return null;
  const proj = projector(a[0][1]);
  const pa = a.map(proj);
  const pb = b.map(proj);
  return Math.max(maxDistanceToLine(pa, pb), maxDistanceToLine(pb, pa));
}

/** The route_id with the most trips over both feeds' uses, ties by route_id. */
function mainRoute(usesBase, usesNew) {
  const trips = new Map();
  for (const u of [...(usesNew ?? []), ...(usesBase ?? [])]) {
    if (u?.route_id == null) continue;
    trips.set(u.route_id, (trips.get(u.route_id) ?? 0) + Number(u.trips ?? 0));
  }
  let best = null;
  for (const [id, n] of trips) {
    if (best == null || n > best.n || (n === best.n && id < best.id)) best = { id, n };
  }
  return best?.id ?? null;
}

async function shapeMoved(ctx, routeNames) {
  const path = ctx.path(SHAPES_TABLE);
  if (!existsSync(path)) return [];
  const threshold = Number(ctx.params.shape_moved_m);
  const statuses = MOVED_SHAPE_STATUSES.map((s) => ctx.sqlString(s)).join(', ');
  // Shapes past the threshold, plus those whose deviation must be computed.
  const rows = await ctx.query(`
    SELECT shape_id, status, renamed_from, deviation_m,
      CASE WHEN deviation_m IS NULL THEN geom_base END AS geom_base,
      CASE WHEN deviation_m IS NULL THEN geom_new END AS geom_new,
      uses_base, uses_new
    FROM read_parquet(${ctx.sqlString(path)})
    WHERE status IN (${statuses})
      AND (deviation_m >= ${threshold} OR (deviation_m IS NULL AND geom_base IS NOT NULL AND geom_new IS NOT NULL))`);

  const items = [];
  for (const r of rows) {
    let distance = r.deviation_m;
    if (distance == null) {
      const gap = lineGapM(r.geom_base, r.geom_new);
      distance = gap == null ? null : Math.round(gap * 10) / 10;
    }
    if (distance == null || !(distance >= threshold)) continue;
    const route = routeName(routeNames, mainRoute(r.uses_base, r.uses_new));
    const baseId = r.renamed_from ?? r.shape_id;
    const shape = r.renamed_from ? `Shape ${r.shape_id} (was ${r.renamed_from})` : `Shape ${r.shape_id}`;
    items.push({
      code: 'shape_moved',
      message: `${shape}${route != null ? ` of route ${route}` : ''} moved: its line is up to ${Math.round(distance)} m from the other feed's.`,
      files: ['shapes.txt'],
      references: [
        { file_name: 'shapes.txt', feed: 'base', identifier: { shape_id: baseId } },
        { file_name: 'shapes.txt', feed: 'new', identifier: { shape_id: r.shape_id } },
      ],
      details: { route, distance_m: distance },
    });
  }
  items.sort(
    (a, b) =>
      b.details.distance_m - a.details.distance_m ||
      a.references[1].identifier.shape_id.localeCompare(b.references[1].identifier.shape_id),
  );
  return items;
}
