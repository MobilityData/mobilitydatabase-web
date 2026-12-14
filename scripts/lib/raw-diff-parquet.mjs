/**
 * Full row-level diffs as Parquet, one file per GTFS file, for the raw diff
 * table (DuckDB-WASM in the browser queries them over HTTP range requests).
 *
 * Every row of either feed appears at most once, with its action:
 *   added | deleted | modified | id_only | unchanged
 * where id_only means the same row whose only differences are identifiers
 * (a renumbered trip_id / block_id / stop_sequence). Rows identical in both
 * feeds are stored in the trip files (trips, stop_times, frequencies: the
 * Trips pages and highlights count and show whole trips) and in the files
 * others look entities up in (stops, routes: every stop and route of either
 * feed, once). There, b_<column> is NULL where the base value equals the new
 * one (`compact_unchanged` on the table entry), so an unchanged row costs
 * one side. Elsewhere they are counted but not written (`unchanged_omitted`).
 *
 * Columns of every raw table (all VARCHAR unless noted):
 *   action
 *   key            the entity the row belongs to: the value of the file's
 *                  key_column (stop_id, service_id, ...; trip_id in the trip
 *                  files, shape_id in shapes.txt), the new feed's if the row
 *                  is in it, else the base feed's. NULL for a file without a
 *                  key (feed_info.txt).
 *   base_key, new_key   that value in each feed, NULL where the row is not in
 *                  it. They differ only where the build paired renamed
 *                  entities (trips, shapes).
 *   <extras>       the file's extra columns, see EXTRA_COLUMNS
 *   base_line INTEGER, new_line INTEGER   1-based CSV lines (header = 1)
 *   changed        comma-separated changed columns (modified rows)
 *   b_<column>, n_<column>   the base / new value of every GTFS column
 *
 * Extra columns, only in the files whose rows belong to a trip or a shape:
 *   route_id, service_id, direction_id   the trip's (trips, stop_times,
 *                  frequencies); route_id alone in shapes.txt (a route
 *                  using the shape)
 *   seq INTEGER    position within the trip (aligned stop order, stop_times)
 *                  or the shape (shapes)
 *
 * Sorted by route_id, key, seq where the file has them, else by key and CSV
 * line, so filters on a route, trip or key only touch a few row groups.
 * report.json lists each table's key_column, key_columns and extra_columns.
 */

import { mkdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { timer } from './timings.mjs';
import { RAW_DIR, rawTablePath } from '../../src/app/screens/GtfsDiffToolV2/lib/diff-layout.ts';

export { RAW_DIR, rawTablePath };
export const ACTIONS = ['added', 'deleted', 'modified', 'id_only', 'unchanged'];

const TRIP_EXTRAS = ['route_id', 'service_id', 'direction_id'];

/**
 * Files whose rows belong to a trip or a shape: their GTFS primary key and
 * the extra columns their raw table has. Other files' key comes from the
 * caller (generate-gtfs-entity-diff.mjs FILE_SPECS) and they have no extras.
 */
const ENTITY_FILES = {
  'trips.txt': { key: ['trip_id'], extra: TRIP_EXTRAS },
  'stop_times.txt': { key: ['trip_id', 'stop_sequence'], extra: [...TRIP_EXTRAS, 'seq'] },
  'frequencies.txt': { key: ['trip_id', 'start_time'], extra: TRIP_EXTRAS },
  'shapes.txt': { key: ['shape_id', 'shape_pt_sequence'], extra: ['route_id', 'seq'] },
};

/** Types of the extra columns. */
export const EXTRA_COLUMNS = {
  route_id: 'VARCHAR',
  service_id: 'VARCHAR',
  direction_id: 'VARCHAR',
  seq: 'INTEGER',
};

/**
 * One raw table's layout: its key and extra columns (as report.json lists
 * them), its leading columns (before the b_<col> / n_<col> pairs) and its
 * sort order. `key`: the primary key of a file not in ENTITY_FILES.
 */
export function rawLayout(file, key = []) {
  const entity = ENTITY_FILES[file];
  const keyColumns = entity?.key ?? key;
  const extra = entity?.extra ?? [];
  const meta = [
    ['action', 'VARCHAR'],
    ['key', 'VARCHAR'],
    ['base_key', 'VARCHAR'],
    ['new_key', 'VARCHAR'],
    ...extra.map((c) => [c, EXTRA_COLUMNS[c]]),
    ['base_line', 'INTEGER'],
    ['new_line', 'INTEGER'],
    ['changed', 'VARCHAR'],
  ];
  const order = [
    ...(extra.includes('route_id') ? ['route_id NULLS LAST'] : []),
    'key',
    extra.includes('seq') ? 'seq' : 'coalesce(new_line, base_line)',
  ].join(', ');
  return {
    /** report.json's description of the table's columns. */
    describe: {
      ...(keyColumns.length > 0 ? { key_column: keyColumns[0] } : {}),
      key_columns: keyColumns,
      extra_columns: extra,
    },
    meta,
    order,
  };
}

/**
 * Rows per row group of the raw tables (about 2.5-3.5 MB of stop_times).
 * DuckDB-WASM reads each column chunk of each group with its own request, so
 * fewer, larger groups make whole-table scans (the overview counts) cheaper,
 * while a route's rows (tables are sorted by route) still span few groups.
 */
export const ROW_GROUP_SIZE = 250000;

/**
 * COPY options of every Parquet file a diff holds. Format V2 delta-encodes
 * integers and strings (the raw tables' line numbers and times): 38-50%
 * smaller raw tables (STM stop_times 117 -> 72 MB), read by DuckDB-WASM
 * as is.
 */
export function parquetOptions(rowGroupSize = ROW_GROUP_SIZE) {
  return `FORMAT parquet, COMPRESSION zstd, PARQUET_VERSION V2, ROW_GROUP_SIZE ${rowGroupSize}`;
}

function ident(name) {
  return `"${name.replace(/"/g, '""')}"`;
}

function sqlString(s) {
  return `'${s.replace(/'/g, "''")}'`;
}

/** Parquet table name of a GTFS file: stop_times.txt -> stop_times */
export function tableName(file) {
  return file.replace(/\.txt$/, '');
}

/**
 * Opens a scratch DuckDB database (on disk, so large feeds can spill) that
 * collects rows and writes one Parquet file per table into `<dir>/raw/`
 * (lib/diff-layout.ts rawTablePath).
 */
export async function openRawParquet(datasetDir) {
  const outDir = join(datasetDir, RAW_DIR);
  mkdirSync(outDir, { recursive: true });
  const dbPath = join(tmpdir(), `gtfs-raw-diff-${process.pid}-${Date.now()}.duckdb`);
  const instance = await DuckDBInstance.create(dbPath);
  const con = await instance.connect();

  return {
    /** The dataset folder (tables written straight from SQL go to rawTablePath there). */
    datasetDir,
    /** `key`: the file's primary key (rawLayout), for files not in ENTITY_FILES. */
    async table(file, columns, key = []) {
      const name = tableName(file);
      const layout = rawLayout(file, key);
      const cols = [...layout.meta, ...columns.flatMap((c) => [[`b_${c}`, 'VARCHAR'], [`n_${c}`, 'VARCHAR']])];
      // One connection per table, so several files can be appended to at
      // once (the trips diff writes trips, stop_times and frequencies rows
      // route by route).
      const tcon = await instance.connect();
      await tcon.run(`CREATE OR REPLACE TABLE ${ident(name)} (${cols.map(([c, t]) => `${ident(c)} ${t}`).join(', ')})`);
      const appender = await tcon.createAppender(name);
      const str = (v) => (v == null ? appender.appendNull() : appender.appendVarchar(String(v)));
      const int = (v) => (v == null ? appender.appendNull() : appender.appendInteger(v));
      let rows = 0;
      // Rows counted under their action but not written.
      const skipped = Object.fromEntries(ACTIONS.map((a) => [a, 0]));
      let anySkipped = false;
      let anyCompact = false;
      return {
        /** Counts a row without writing it. */
        skip(action) {
          skipped[action]++;
          anySkipped = true;
        },
        append(r) {
          for (const [c, type] of layout.meta.slice(0, -1)) {
            if (type === 'INTEGER') int(r[c]);
            else str(r[c]);
          }
          str(r.changed && r.changed.length > 0 ? r.changed.join(',') : null);
          // compactBase: an unchanged row's base values are left NULL where
          // they equal the new ones.
          const compact = r.compactBase === true && r.base != null && r.new != null;
          if (compact) anyCompact = true;
          for (const c of columns) {
            const b = r.base ? (r.base[c] ?? '') : null;
            const n = r.new ? (r.new[c] ?? '') : null;
            str(compact && b === n ? null : b);
            str(n);
          }
          appender.endRow();
          rows++;
        },
        async finish() {
          // Rows were appended along the way; this is the sort + COPY.
          const rel = rawTablePath(file);
          const end = timer(`write ${rel} (sort + COPY)`);
          appender.closeSync();
          const path = join(datasetDir, rel);
          await tcon.run(
            `COPY (SELECT * FROM ${ident(name)} ORDER BY ${layout.order}) TO ${sqlString(path)} ` +
              `(${parquetOptions()})`,
          );
          const res = await tcon.runAndReadAll(`SELECT action, count(*)::INTEGER AS n FROM ${ident(name)} GROUP BY action`);
          const counts = { ...skipped };
          for (const { action, n } of res.getRowObjectsJS()) counts[action] += n;
          await tcon.run(`DROP TABLE ${ident(name)}`);
          tcon.closeSync();
          end(() => ({ rows, bytes: statSync(path).size }));
          return {
            file,
            path: rel,
            rows,
            bytes: statSync(path).size,
            columns,
            counts,
            ...layout.describe,
            ...(anySkipped ? { unchanged_omitted: true } : {}),
            ...(anyCompact ? { compact_unchanged: true } : {}),
          };
        },
      };
    },
    close() {
      con.closeSync();
      instance.closeSync();
      rmSync(dbPath, { force: true });
      rmSync(`${dbPath}.wal`, { force: true });
    },
  };
}
