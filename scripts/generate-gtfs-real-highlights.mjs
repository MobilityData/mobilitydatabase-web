#!/usr/bin/env node
/**
 * The "real" highlights of a diff folder: the notable highlights of the GTFS
 * Diff engine (https://github.com/MobilityData/gtfs-diff-engine/blob/main/docs/highlights.md),
 * computed from the folder's built outputs (raw/*.parquet, analysis/*,
 * report.json) and the two feed zips. The build runs it instead of
 * generate-gtfs-highlights.mjs with `--highlights real`.
 *
 * Writes:
 *   highlights/real.json        the engine's `highlights` object as specified
 *                               (cap_per_code, parameters, counts, items)
 *   highlights/<section>.json   the same items as the app's highlights
 *                               (one highlight per code, its items as rows),
 *                               so every page shows them unchanged; each file
 *                               carries `generator: 'real'`
 *   highlights/index.json       their global ranking, as the default step
 *
 * The entity step's own section files (stops, routes, services) are moved to
 * .build/entity-highlights/ first, so a later default highlights step can
 * restore them without rebuilding the entity step.
 *
 * Each code is found by a module in scripts/lib/real-highlights/ exporting
 * `find(ctx)` (see ./lib/real-highlights/context.mjs for ctx).
 *
 * Usage: node scripts/generate-gtfs-real-highlights.mjs <dataset folder>
 *          [--as-of YYYY-MM-DD] [--stop-moved-m 50] [--shape-moved-m 50]
 *          [--fare-changed-pct 50] [--modules stops,service,...] [--dry]
 *   --dry      print the items found, write nothing
 *   --modules  run only these modules (with --dry, for development)
 */

import './lib/ts-resolve.mjs';
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { markStartup, timed } from './lib/timings.mjs';
import { openContext } from './lib/real-highlights/context.mjs';
import { toAppHighlights, SECTION_ROW_KIND } from './lib/real-highlights/app-highlights.mjs';
import { ENTITY_BACKUP_DIR, ENTITY_SECTIONS, backupEntityHighlights } from './lib/real-highlights/entity-backup.mjs';
import {
  HIGHLIGHTS_INDEX_FILE,
  highlightsFilePath,
} from '../src/app/screens/GtfsDiffToolV2/lib/diff-layout.ts';

const LIB = new URL('../src/app/screens/GtfsDiffToolV2/lib/', import.meta.url);

/** Most items listed per code; counts keep the true number. */
export const CAP_PER_CODE = 100;

/** Module name -> the codes it finds, in the spec's order. */
export const MODULES = {
  service: ['service_periods_do_not_overlap', 'service_day_without_trips'],
  stops: ['stop_removed', 'stop_added', 'stop_moved'],
  'trips-shapes': ['stop_order_changed', 'shape_moved'],
  'fares-features': ['fare_changed', 'feature_added', 'feature_removed'],
};
const CODE_ORDER = Object.values(MODULES).flat();

export const REAL_FILE = 'highlights/real.json';
/** Every section a real highlight can land in (lib/real-highlights/app-highlights.mjs). */
const REAL_SECTIONS = Object.keys(SECTION_ROW_KIND);

function parseArgs(argv) {
  const opts = {
    dir: null,
    dry: false,
    modules: Object.keys(MODULES),
    params: {
      as_of: new Date().toISOString().slice(0, 10),
      stop_moved_m: 50,
      shape_moved_m: 50,
      fare_changed_pct: 50,
    },
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry') opts.dry = true;
    else if (a === '--modules') opts.modules = argv[++i].split(',');
    else if (a === '--as-of') opts.params.as_of = argv[++i];
    else if (a === '--stop-moved-m') opts.params.stop_moved_m = Number(argv[++i]);
    else if (a === '--shape-moved-m') opts.params.shape_moved_m = Number(argv[++i]);
    else if (a === '--fare-changed-pct') opts.params.fare_changed_pct = Number(argv[++i]);
    else opts.dir = resolve(a);
  }
  return opts;
}

/** Items by code in the spec's order, each code's capped; counts are true. */
function highlightsObject(items, params) {
  const byCode = new Map();
  for (const it of items) {
    if (!byCode.has(it.code)) byCode.set(it.code, []);
    byCode.get(it.code).push(it);
  }
  const codes = [...byCode.keys()].sort(
    (a, b) => (CODE_ORDER.indexOf(a) + 1 || 99) - (CODE_ORDER.indexOf(b) + 1 || 99),
  );
  return {
    cap_per_code: CAP_PER_CODE,
    parameters: params,
    counts: Object.fromEntries(codes.map((c) => [c, byCode.get(c).length])),
    items: codes.flatMap((c) => byCode.get(c).slice(0, CAP_PER_CODE)),
    // Uncapped, for the app's entity lists; dropped before writing real.json.
    all: byCode,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.dir || !existsSync(opts.dir) || !statSync(opts.dir).isDirectory()) {
    console.error('Usage: node scripts/generate-gtfs-real-highlights.mjs <dataset folder> [--as-of YYYY-MM-DD] [--dry] [--modules a,b]');
    process.exit(1);
  }
  markStartup();
  const t0 = Date.now();
  const ctx = await openContext(opts.dir, opts.params);
  const items = [];
  try {
    for (const name of opts.modules) {
      if (!MODULES[name]) throw new Error(`Unknown module ${name} (${Object.keys(MODULES).join(', ')})`);
      const mod = await import(`./lib/real-highlights/${name}.mjs`);
      const found = await timed(`real: ${name}`, () => mod.find(ctx), (r) => ({ rows: r.length }));
      for (const it of found) {
        if (!MODULES[name].includes(it.code)) throw new Error(`${name}.mjs returned code ${it.code}`);
      }
      items.push(...found);
    }
  } finally {
    ctx.close();
  }
  const h = highlightsObject(items, opts.params);
  const { all, ...spec } = h;

  if (opts.dry) {
    console.log(JSON.stringify({ counts: spec.counts, parameters: spec.parameters }, null, 2));
    for (const [code, list] of all)
      for (const it of list.slice(0, 5)) console.log(`  [${code}] ${it.message}`);
    return;
  }

  const m = await import(new URL('global-highlights.ts', LIB).href);
  backupEntityHighlights(opts.dir);
  mkdirSync(join(opts.dir, 'highlights'), { recursive: true });
  writeFileSync(join(opts.dir, REAL_FILE), JSON.stringify(spec));

  // The app's section files: one per section with real highlights, and an
  // empty one over each entity-step file (kept in ENTITY_BACKUP_DIR), so no
  // page shows the app's own highlights.
  const bySection = toAppHighlights(all, opts.params);
  const files = {};
  const sources = [];
  for (const section of REAL_SECTIONS) {
    const list = bySection[section] ?? [];
    const file = highlightsFilePath(section);
    const path = join(opts.dir, file);
    const replacesEntity =
      ENTITY_SECTIONS.includes(section) && existsSync(join(opts.dir, ENTITY_BACKUP_DIR, `${section}.json`));
    if (!list.length && !replacesEntity) {
      rmSync(path, { force: true });
      continue;
    }
    writeFileSync(path, JSON.stringify({ schema: 1, section, generator: 'real', highlights: list }));
    files[section] = file;
    if (list.length) sources.push({ section, highlights: list, rowKind: (id) => SECTION_ROW_KIND[section](id) });
  }
  const ranked = m.rankGlobalHighlights(sources);
  const doc = m.highlightsDoc(basename(opts.dir), ranked);
  doc.covered = m.coveredHighlights(sources, ranked);
  const index = { ...m.highlightsIndex(doc, files), generator: 'real' };
  writeFileSync(join(opts.dir, HIGHLIGHTS_INDEX_FILE), JSON.stringify(index));

  const counts = Object.entries(spec.counts).map(([c, n]) => `${c} ${n}`).join(', ');
  console.log(
    `Wrote ${REAL_FILE} and ${HIGHLIGHTS_INDEX_FILE} (real): ${index.counts.total} highlights (${index.counts.error} critical, ${index.counts.warning} warnings); ${counts || 'none'}, ${((Date.now() - t0) / 1000).toFixed(1)} s`,
  );
  for (const x of ranked.slice(0, m.SUMMARY_TOP)) console.log(`  #${x.rank} ${x.score.toFixed(3)} [${x.section}] ${x.title}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.stack : e);
  process.exit(1);
});
