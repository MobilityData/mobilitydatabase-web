/**
 * What every real-highlights module gets (`find(ctx)`): the built diff
 * folder, one DuckDB connection, and the two feed zips.
 *
 *   ctx.dir, ctx.datasetId
 *   ctx.params        { as_of: 'YYYY-MM-DD', stop_moved_m, shape_moved_m,
 *                       fare_changed_pct } (the engine's settings)
 *   ctx.report        report.json (feeds, files[], analyses)
 *   ctx.query(sql)    rows as plain JS objects (cast BIGINT/HUGEINT to
 *                     INTEGER or DOUBLE in SQL, or expect bigint values)
 *   ctx.sqlString(s)  a SQL string literal
 *   ctx.file(name)    report.json's entry for a GTFS file ('stops.txt'), or null
 *   ctx.raw(name)     { path (absolute), entry, compact } for the file's raw
 *                     table (raw/<file>.parquet), or null when it has none
 *                     (unchanged files get none, except the always-written
 *                     trips, stop_times, frequencies, stops, routes,
 *                     calendar and calendar_dates tables). `compact`: unchanged rows
 *                     hold b_<column> NULL where it equals n_<column>
 *                     (use ctx.baseCol). See the folder's README for the
 *                     raw table layout.
 *   ctx.rawView(name, view)  CREATE VIEW <view> over the raw table; returns
 *                     its column names, or null when the file has no table
 *   ctx.baseCol(name, col)   SQL for a raw table's base value of a GTFS
 *                     column: b_<col>, or for compact tables n_<col> on
 *                     unchanged rows where b_<col> is NULL. Both columns
 *                     must exist (check rawView's columns for a column
 *                     only one feed has).
 *   ctx.newCol(col)   SQL for the new value: n_<col>
 *   ctx.analysis(name)  analysis JSON (report.analyses[name].file), or null
 *   ctx.path(rel)     absolute path of a file in the folder
 *   ctx.zipNames(side)        GTFS file names in that feed's zip ('base' | 'new')
 *   ctx.zipText(side, name)   a file of the zip as text (BOM removed), or null.
 *                     Inflates only that file. Fine for small files; read
 *                     stop_times.txt and shapes.txt from the raw tables.
 *   ctx.zipCsv(side, name)    { columns, rows } (rows as objects of strings), or null
 *   ctx.close()
 */
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { unzipSync, strFromU8 } from 'fflate';
import { REPORT_FILE } from '../../../src/app/screens/GtfsDiffToolV2/lib/diff-layout.ts';

export function sqlString(s) {
  return `'${String(s).replace(/'/g, "''")}'`;
}

/** One CSV line (no newlines inside quotes: fine for the small files read here). */
export function splitCsvLine(line) {
  const out = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      out.push(field);
      field = '';
    } else field += c;
  }
  out.push(field);
  return out;
}

export function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  if (!lines.length) return { columns: [], rows: [] };
  const columns = splitCsvLine(lines[0]).map((c) => c.trim());
  const rows = lines.slice(1).map((l) => {
    const v = splitCsvLine(l);
    return Object.fromEntries(columns.map((c, i) => [c, (v[i] ?? '').trim()]));
  });
  return { columns, rows };
}

/** A GTFS file's entry in a zip: by base name, at any depth, outside __MACOSX. */
function isEntry(path, name) {
  return !path.startsWith('__MACOSX/') && !path.includes('/__MACOSX/') && basename(path) === name;
}

export async function openContext(dir, params) {
  const report = JSON.parse(readFileSync(join(dir, REPORT_FILE), 'utf8'));
  const instance = await DuckDBInstance.create(':memory:');
  const con = await instance.connect();
  const query = async (sql) => (await con.runAndReadAll(sql)).getRowObjectsJS();

  const file = (name) => report.files?.find((f) => f.file === name) ?? null;
  const raw = (name) => {
    const entry = file(name);
    const t = entry?.raw_table;
    if (!t?.path || !existsSync(join(dir, t.path))) return null;
    return { path: join(dir, t.path), entry, compact: Boolean(t.compact_unchanged) };
  };
  // Only unchanged rows are compacted: a modified row's NULL b_ is a real empty value.
  const baseCol = (name, col) =>
    raw(name)?.compact
      ? `(CASE WHEN base_line IS NULL THEN NULL WHEN action = 'unchanged' THEN coalesce("b_${col}", "n_${col}") ELSE "b_${col}" END)`
      : `"b_${col}"`;
  const newCol = (col) => `"n_${col}"`;
  const rawView = async (name, view) => {
    const r = raw(name);
    if (!r) return null;
    await con.run(`CREATE OR REPLACE VIEW ${view} AS SELECT * FROM read_parquet(${sqlString(r.path)})`);
    return (await query(`DESCRIBE ${view}`)).map((x) => String(x.column_name));
  };
  const analysis = (name) => {
    const a = report.analyses?.[name];
    const rel = typeof a === 'string' ? a : a?.file;
    return rel && existsSync(join(dir, rel)) ? JSON.parse(readFileSync(join(dir, rel), 'utf8')) : null;
  };

  const zipBuffers = {};
  const zipPath = (side) => {
    const f = report.feeds?.[side]?.file;
    if (!f) throw new Error(`report.json has no feeds.${side}.file`);
    return join(dir, f);
  };
  const zipBuffer = (side) => (zipBuffers[side] ??= new Uint8Array(readFileSync(zipPath(side))));
  const zipNames = (side) => {
    const names = [];
    unzipSync(zipBuffer(side), {
      filter: (f) => {
        if (!f.name.includes('__MACOSX') && !f.name.endsWith('/')) names.push(basename(f.name));
        return false;
      },
    });
    return names;
  };
  const zipText = (side, name) => {
    const out = unzipSync(zipBuffer(side), { filter: (f) => isEntry(f.name, name) });
    const bytes = Object.values(out)[0];
    return bytes ? strFromU8(bytes).replace(/^﻿/, '') : null;
  };
  const zipCsv = (side, name) => {
    const t = zipText(side, name);
    return t == null ? null : parseCsv(t);
  };

  return {
    dir,
    datasetId: basename(dir),
    params,
    report,
    query,
    sqlString,
    file,
    raw,
    rawView,
    baseCol,
    newCol,
    analysis,
    path: (rel) => join(dir, rel),
    zipNames,
    zipText,
    zipCsv,
    close: () => {
      con.closeSync?.();
      instance.closeSync?.();
    },
  };
}
