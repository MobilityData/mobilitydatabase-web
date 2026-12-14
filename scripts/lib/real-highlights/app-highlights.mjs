/**
 * The real highlights (the engine's items, docs/highlights.md of
 * gtfs-diff-engine) as the app's highlights (lib/highlights.ts Highlight,
 * one per code, its items as EntityRows), by highlight section, so the
 * Highlights page, the summary and the entity pages show them unchanged.
 *
 * Severity comes from the score (0.8+ error as lib/highlights.ts severityOf,
 * 0.4+ warning, else info); the global ranking adds an impact bonus for the
 * number of items.
 */

const n = (x) => Number(x ?? 0).toLocaleString('en-US');
const plural = (k, one, many = `${one}s`) => `${n(k)} ${k === 1 ? one : many}`;
const m = (x) => `${n(Math.round(Number(x)))} m`;
/** 'YYYY-MM-DD' -> 'YYYYMMDD' (the app's date ids). */
const compact = (d) => String(d ?? '').replace(/-/g, '');
const range = (a, b) => (a === b ? a : `${a} to ${b}`);

/** Highlight section -> what its list rows are (lib/global-highlights RowKind). */
export const SECTION_ROW_KIND = {
  stops: () => 'stop',
  routes: () => 'shape',
  services: () => 'date',
  trips: () => 'route',
  // Pages without entity links: rows open the section page.
  fares_v1: () => 'date',
  fares_v2: () => 'date',
  meta: () => 'date',
};

/**
 * Per code: section, score, title (from all items) and one row per item.
 * `section` may depend on the items (fares v1 vs v2).
 */
const CODES = {
  service_periods_do_not_overlap: {
    section: 'services',
    score: 1,
    title: () => 'The feeds share no day of service',
    row: (it) => ({
      id: `${it.details.base_first} to ${it.details.base_last}`,
      label: `new: ${it.details.new_first} to ${it.details.new_last}`,
      note: `${plural(it.details.gap_days, 'day')} without service between them`,
      openId: compact(it.details.new_first),
    }),
  },
  service_day_without_trips: {
    section: 'services',
    score: 0.9,
    title: (items) => {
      const days = items.reduce((s, it) => s + Number(it.details.days ?? 0), 0);
      return `${plural(days, 'date')} with trips now ${days === 1 ? 'has' : 'have'} none`;
    },
    row: (it) => ({
      id: range(it.details.date_from, it.details.date_to),
      label: plural(it.details.days, 'day'),
      note: `${range(n(it.details.base_trips_min), n(it.details.base_trips_max))} trips a day before`,
      openId: compact(it.details.date_from),
    }),
  },
  stop_removed: {
    section: 'stops',
    score: 0.85,
    title: (items) => `${plural(items.length, 'stop')} removed with no new stop within 100 m`,
    row: (it) => ({
      id: refId(it, 'stop_id', 'base'),
      label: it.details.stop_name ?? '',
      note: `served ${plural(it.details.base_trips, 'trip')}`,
    }),
  },
  stop_added: {
    section: 'stops',
    score: 0.35,
    title: (items) => `${plural(items.length, 'stop')} added with no removed stop within 100 m`,
    row: (it) => ({
      id: refId(it, 'stop_id', 'new'),
      label: it.details.stop_name ?? '',
      note: `${plural(it.details.new_trips, 'trip')}${it.details.routes?.length ? ` · ${it.details.routes.slice(0, 3).join(', ')}` : ''}`,
    }),
  },
  stop_moved: {
    section: 'stops',
    score: 0.55,
    title: (items, params) => `${plural(items.length, 'stop')} moved ${params.stop_moved_m} m or more`,
    row: (it) => ({
      id: refId(it, 'stop_id', 'new'),
      label: it.details.stop_name ?? '',
      note: `moved ${m(it.details.distance_m)}`,
    }),
  },
  stop_order_changed: {
    section: 'trips',
    score: 0.65,
    title: (items) => {
      const routes = new Set(items.map((it) => it.details.route_id)).size;
      return `Trips call at stops in another order on ${plural(routes, 'route')}`;
    },
    row: (it) => ({
      id: String(it.details.route ?? it.details.route_id),
      label: (it.details.stops ?? []).map((s) => it.details.stop_names?.[s.stop_id] ?? s.stop_id).slice(0, 4).join(', '),
      note: `${plural(it.details.trips, 'trip')}, ${plural((it.details.stops ?? []).length, 'stop')} moved in the order`,
      openId: String(it.details.route_id),
    }),
  },
  shape_moved: {
    section: 'routes',
    score: 0.5,
    title: (items, params) => `${plural(items.length, 'shape')} moved ${params.shape_moved_m} m or more`,
    row: (it) => ({
      id: refId(it, 'shape_id', 'new'),
      label: it.details.route ?? '',
      note: `up to ${m(it.details.distance_m)} away`,
    }),
  },
  fare_changed: {
    section: (items) => (items.every((it) => it.files?.includes('fare_products.txt')) ? 'fares_v2' : 'fares_v1'),
    score: 0.6,
    title: (items, params) => `${plural(items.length, 'fare')} changed price by ${params.fare_changed_pct}% or more`,
    row: (it) => {
      const d = it.details;
      const pct = d.change_pct == null ? 'was free' : `${d.change_pct > 0 ? '+' : ''}${Math.round(d.change_pct)}%`;
      return {
        id: String(d.fare_id ?? d.fare_product_id ?? ''),
        label: d.fare_product_name ?? (d.routes?.length ? d.routes.slice(0, 3).join(', ') : ''),
        note: `${d.base_price} → ${d.new_price} ${d.currency ?? ''} (${pct})`.trim(),
      };
    },
  },
  feature_added: {
    section: 'meta',
    score: 0.3,
    title: (items) => `New feed uses ${plural(items.length, 'feature')} the old one did not`,
    row: (it) => ({ id: it.details.feature, label: it.details.group, note: 'added' }),
  },
  feature_removed: {
    section: 'meta',
    score: 0.6,
    title: (items) => `Old feed used ${plural(items.length, 'feature')} the new one does not`,
    row: (it) => ({ id: it.details.feature, label: it.details.group, note: 'removed' }),
  },
};

/** The identifier of a reference in one feed, else in any. */
function refId(it, key, feed) {
  const refs = it.references ?? [];
  const r = refs.find((x) => x.feed === feed && x.identifier?.[key] != null) ?? refs.find((x) => x.identifier?.[key] != null);
  return String(r?.identifier?.[key] ?? '');
}

/** One sentence per highlight, from its first items' messages. */
function detailOf(items) {
  const first = items[0]?.message ?? '';
  return items.length > 1 ? `${first} (and ${plural(items.length - 1, 'more')})` : first;
}

/**
 * Items by code (uncapped) -> { [section]: Highlight[] } (lib/highlights.ts),
 * each section's sorted by score. Unknown codes are skipped.
 */
export function toAppHighlights(byCode, params = {}) {
  const out = {};
  for (const [code, items] of byCode) {
    const def = CODES[code];
    if (!def || !items.length) continue;
    const section = typeof def.section === 'function' ? def.section(items) : def.section;
    const score = def.score;
    const h = {
      id: code,
      score,
      severity: score >= 0.8 ? 'error' : score >= 0.4 ? 'warning' : 'info',
      title: def.title(items, params),
      detail: detailOf(items),
      entities: items.map(def.row),
    };
    (out[section] ??= []).push(h);
  }
  for (const list of Object.values(out)) list.sort((a, b) => b.score - a.score);
  return out;
}
