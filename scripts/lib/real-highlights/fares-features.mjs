/**
 * Real highlights for fares and features (gtfs-diff-engine docs/highlights.md;
 * a port of src/gtfs_diff/highlights.py `_changed_fares` and
 * `_changed_features`, messages included). Reads the small GTFS files
 * straight from the two zips (ctx.zipCsv); stop_times.txt is never read.
 *
 * fare_changed: a fare with the same ID and the same currency in both feeds
 * whose price changed by at least ctx.params.fare_changed_pct percent, up or
 * down.
 *   - Fares v1: fare_attributes.txt by fare_id (`price`, `currency_type`);
 *     `routes` are the new feed's fare_rules.txt routes (short name, else
 *     long name, else route_id), sorted, without repeats.
 *   - Fares v2: fare_products.txt by fare_product_id, rider_category_id and
 *     fare_media_id (`amount`, `currency`); `routes` come from the new feed's
 *     fare_leg_rules.txt joined to route_networks.txt by network_id (only
 *     route_networks.txt, as the spec says: routes.network_id is not used).
 *   - A fare that became free (5 to 0) is a 100% drop. A fare that was free
 *     and now costs something has no percentage (change_pct null) and is
 *     always reported. Negative or unparsable prices are skipped.
 *   - Sorted by size of change, largest first, fares that were free first
 *     (stable: old feed order among equals).
 *   references: the fare row in each feed, by its full primary key (empty
 *   key columns as '').
 *
 * feature_added / feature_removed: a fares or pathways feature the new feed
 * uses and the old one did not, or the reverse; one item per feature, added
 * ones first, each in FEATURES order. No references. A feature is used when
 * the checks below hold (a file "has a record" when it has a data row; a
 * field "is set" when one row has a non-empty value; any of the listed
 * fields counts). Sources:
 *   - presence rules: GTFS Validator docs/FEATURES.md and
 *     main/src/main/java/org/mobilitydata/gtfsvalidator/reportsummary/model/FeedMetadata.java
 *     (MobilityData/gtfs-validator, master), plus the spec's additions:
 *     Zone-Based Fares also needs a stop_areas.txt record, Route-Based Fares
 *     also accepts route_networks.txt, Levels also needs a stops.level_id.
 *     Time-Based Fares checks from_/to_timeframe_group_id (FeedMetadata.java;
 *     FEATURES.md calls them from_/to_timeframe_id).
 *   - `fields` (files and fields) and `url`: the gtfs.org features pages
 *     (MobilityData/gtfs.org docs/en/getting-started/features/{fares,pathways}.md,
 *     anchors checked on the live site). URLs use the engine's
 *     /getting_started/ form, which gtfs.org serves as well as /getting-started/.
 */

const DOCS = 'https://gtfs.org/getting_started/features';

/** A CSV value that is set (DuckDB reads empty fields as NULL). */
const isSet = (v) => v != null && v !== '';
/** Empty -> null, as the engine's SQL NULLs. */
const val = (v) => (isSet(v) ? v : null);

/**
 * Each feature: name and group (FeedMetadata.java), the files and fields
 * gtfs.org lists (defining file first, as the engine), its gtfs.org page,
 * and `used(feed)` (feed.has(file, ...fields), see feedReader).
 */
export const FEATURES = [
  {
    name: 'Fares V1',
    group: 'Fares',
    url: `${DOCS}/fares/#fares-v1`,
    fields: {
      'fare_attributes.txt': ['fare_id', 'price', 'currency_type', 'payment_method', 'transfers', 'agency_id', 'transfer_duration'],
      'fare_rules.txt': ['fare_id', 'route_id', 'origin_id', 'destination_id', 'contains_id'],
      'stops.txt': ['zone_id'],
    },
    used: (f) => f.has('fare_attributes.txt'),
  },
  {
    name: 'Fare Products',
    group: 'Fares',
    url: `${DOCS}/fares/#fare-products`,
    fields: {
      'fare_products.txt': ['fare_product_id', 'fare_product_name', 'amount', 'currency', 'fare_media_id'],
      'fare_leg_rules.txt': ['fare_product_id'],
    },
    used: (f) => f.has('fare_products.txt'),
  },
  {
    name: 'Fare Transfers',
    group: 'Fares',
    url: `${DOCS}/fares/#fare-transfers`,
    fields: {
      'fare_transfer_rules.txt': [
        'from_leg_group_id',
        'to_leg_group_id',
        'transfer_count',
        'duration_limit',
        'duration_limit_type',
        'fare_transfer_type',
        'fare_product_id',
      ],
      'fare_leg_rules.txt': ['leg_group_id'],
    },
    used: (f) => f.has('fare_transfer_rules.txt'),
  },
  {
    name: 'Fare Media',
    group: 'Fares',
    url: `${DOCS}/fares/#fare-media`,
    fields: {
      'fare_media.txt': ['fare_media_id', 'fare_media_name', 'fare_media_type'],
      'fare_products.txt': ['fare_media_id'],
    },
    used: (f) => f.has('fare_media.txt') && f.has('fare_products.txt', 'fare_media_id'),
  },
  {
    name: 'Rider Categories',
    group: 'Fares',
    url: `${DOCS}/fares/#rider-categories`,
    fields: {
      'rider_categories.txt': ['rider_category_id', 'rider_category_name', 'is_default_fare_category', 'eligibility_url'],
      'fare_products.txt': ['rider_category_id'],
    },
    used: (f) => f.has('rider_categories.txt') && f.has('fare_products.txt', 'rider_category_id'),
  },
  {
    name: 'Time-Based Fares',
    group: 'Fares',
    url: `${DOCS}/fares/#time-based-fares`,
    fields: {
      'timeframes.txt': ['timeframe_group_id', 'start_time', 'end_time', 'service_id'],
      'fare_leg_rules.txt': ['fare_product_id', 'from_timeframe_group_id', 'to_timeframe_group_id'],
    },
    used: (f) =>
      f.has('timeframes.txt') &&
      f.has('fare_products.txt') &&
      f.has('fare_leg_rules.txt', 'from_timeframe_group_id', 'to_timeframe_group_id'),
  },
  {
    name: 'Zone-Based Fares',
    group: 'Fares',
    url: `${DOCS}/fares/#zone-based-fares`,
    fields: {
      'areas.txt': ['area_id', 'area_name'],
      'stop_areas.txt': ['area_id', 'stop_id'],
      'fare_leg_rules.txt': ['fare_product_id', 'from_area_id', 'to_area_id'],
    },
    used: (f) =>
      f.has('areas.txt') &&
      f.has('stop_areas.txt') &&
      f.has('fare_products.txt') &&
      f.has('fare_leg_rules.txt', 'from_area_id', 'to_area_id'),
  },
  {
    name: 'Route-Based Fares',
    group: 'Fares',
    url: `${DOCS}/fares/#route-based-fares`,
    fields: {
      'networks.txt': ['network_id', 'network_name'],
      'route_networks.txt': ['network_id', 'route_id'],
      'routes.txt': ['network_id'],
      'fare_leg_rules.txt': ['fare_product_id', 'network_id'],
    },
    used: (f) =>
      (f.has('routes.txt', 'network_id') || f.has('networks.txt') || f.has('route_networks.txt')) &&
      f.has('fare_products.txt') &&
      f.has('fare_leg_rules.txt', 'network_id'),
  },
  {
    name: 'Contactless EMV Support',
    group: 'Fares',
    url: `${DOCS}/fares/#contactless-emv-support`,
    fields: {
      'agency.txt': ['cemv_support'],
      'routes.txt': ['cemv_support'],
    },
    used: (f) => f.has('agency.txt', 'cemv_support') || f.has('routes.txt', 'cemv_support'),
  },
  {
    name: 'Pathway Connections',
    group: 'Pathways',
    url: `${DOCS}/pathways/#pathway-connections`,
    fields: {
      'pathways.txt': ['pathway_id', 'from_stop_id', 'to_stop_id', 'pathway_mode', 'is_bidirectional'],
    },
    used: (f) => f.has('pathways.txt'),
  },
  {
    name: 'Pathway Signs',
    group: 'Pathways',
    url: `${DOCS}/pathways/#pathway-signs`,
    fields: { 'pathways.txt': ['signposted_as', 'reversed_signposted_as'] },
    used: (f) => f.has('pathways.txt', 'signposted_as', 'reversed_signposted_as'),
  },
  {
    name: 'Pathway Details',
    group: 'Pathways',
    url: `${DOCS}/pathways/#pathway-details`,
    fields: { 'pathways.txt': ['max_slope', 'min_width', 'length', 'stair_count'] },
    used: (f) => f.has('pathways.txt', 'max_slope', 'min_width', 'length', 'stair_count'),
  },
  {
    name: 'In-station Traversal Time',
    group: 'Pathways',
    url: `${DOCS}/pathways/#in-station-traversal-time`,
    fields: { 'pathways.txt': ['traversal_time'] },
    used: (f) => f.has('pathways.txt', 'traversal_time'),
  },
  {
    name: 'Levels',
    group: 'Pathways',
    url: `${DOCS}/pathways/#levels`,
    fields: {
      'levels.txt': ['level_id', 'level_index', 'level_name'],
      'stops.txt': ['level_id'],
    },
    used: (f) => f.has('levels.txt') && f.has('stops.txt', 'level_id'),
  },
];

/**
 * One feed's GTFS files, read from its zip on first use and kept:
 *   rows(name)            data rows (objects of strings), [] when absent
 *   has(name, ...fields)  a data row, with one of the fields set if given
 */
function feedReader(ctx, side) {
  const names = new Set(ctx.zipNames(side));
  const cache = new Map();
  const rows = (name) => {
    if (!cache.has(name)) cache.set(name, names.has(name) ? (ctx.zipCsv(side, name)?.rows ?? []) : []);
    return cache.get(name);
  };
  const has = (name, ...fields) => rows(name).some((r) => !fields.length || fields.some((c) => isSet(r[c])));
  return { rows, has };
}

/** The features a feed uses: names in FEATURES order. */
export function usedFeatures(ctx, side) {
  const feed = feedReader(ctx, side);
  return FEATURES.filter((x) => x.used(feed)).map((x) => x.name);
}

function changedFeatures(base, next) {
  const before = new Map(FEATURES.map((x) => [x.name, x.used(base)]));
  const after = new Map(FEATURES.map((x) => [x.name, x.used(next)]));
  const out = [];
  for (const [code, verb, was, now] of [
    ['feature_added', 'added', false, true],
    ['feature_removed', 'removed', true, false],
  ]) {
    for (const x of FEATURES) {
      if (after.get(x.name) !== now || before.get(x.name) !== was) continue;
      out.push({
        code,
        message: `${x.name} was ${verb} (${x.group.toLowerCase()}).`,
        files: Object.keys(x.fields),
        details: { feature: x.name, group: x.group, url: x.url, fields: x.fields },
      });
    }
  }
  return out;
}

/** DuckDB's try_cast(... AS DOUBLE) of a CSV value: a number, or null. */
function toNumber(v) {
  if (!isSet(v) || !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v)) return null;
  return Number(v);
}

/** Python's round(x, digits): half to even on exact ties. */
function roundHalfEven(x, digits = 0) {
  const f = 10 ** digits;
  const y = x * f;
  if (Math.abs(y % 1) === 0.5) {
    const lo = Math.floor(y);
    return (lo % 2 === 0 ? lo : lo + 1) / f;
  }
  return Number(x.toFixed(digits));
}

/** Python's f'{x:g}': 6 significant digits, no trailing zeros. */
function formatG(x) {
  if (x === 0) return '0';
  const [mantissa, e] = x.toExponential(5).split('e');
  const exp = Number(e);
  const strip = (s) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);
  if (exp < -4 || exp >= 6) return `${strip(mantissa)}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  return strip(x.toFixed(Math.max(0, 5 - exp)));
}

/**
 * The change in percent when it is at least `thresholdPct`, null when the
 * fare was free (no percentage), false when it changed less.
 */
function fareChange(base, next, thresholdPct) {
  if (base < 0 || next < 0 || base === next) return false;
  if (base === 0) return null;
  // Rounded so 1.10 -> 1.65 is 50%, not 49.99999999999998.
  const pct = roundHalfEven(((next - base) / base) * 100, 6);
  return Math.abs(pct) >= thresholdPct ? pct : false;
}

function fareHighlight(fileName, key, label, base, next, currency, pct, extra) {
  const unit = currency ? ` ${currency}` : '';
  let message;
  if (pct == null) message = `${label} was free and now costs ${formatG(next)}${unit}.`;
  else {
    const what =
      next === 0
        ? 'is now free'
        : `${pct > 0 ? 'rose' : 'dropped'} ${roundHalfEven(Math.abs(pct)).toLocaleString('en-US')}%`;
    message = `${label} ${what} (from ${formatG(base)} to ${formatG(next)}${unit}).`;
  }
  return {
    code: 'fare_changed',
    message,
    files: [fileName],
    references: [
      { file_name: fileName, feed: 'base', identifier: { ...key } },
      { file_name: fileName, feed: 'new', identifier: { ...key } },
    ],
    details: {
      ...extra,
      base_price: base,
      new_price: next,
      currency,
      change_pct: pct == null ? null : roundHalfEven(pct, 1),
    },
  };
}

/** route_id -> its name in a feed (short name, else long name, else id). */
function routeNames(feed) {
  const out = new Map();
  for (const r of feed.rows('routes.txt')) {
    if (isSet(r.route_id)) out.set(r.route_id, val(r.route_short_name) ?? val(r.route_long_name) ?? r.route_id);
  }
  return out;
}

/** Map of key -> sorted route names without repeats. */
function sortedRoutes(pairs) {
  const out = new Map();
  for (const [k, name] of pairs) {
    if (!out.has(k)) out.set(k, new Set());
    out.get(k).add(name);
  }
  return new Map([...out].map(([k, s]) => [k, [...s].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))]));
}

/** Rows of a file grouped by a key function (rows whose key is null skipped). */
function groupBy(rows, keyOf) {
  const out = new Map();
  for (const r of rows) {
    const k = keyOf(r);
    if (k == null) continue;
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(r);
  }
  return out;
}

function changedFares(base, next, thresholdPct) {
  const out = [];

  // Fares v1: fare_attributes.txt by fare_id.
  const oldAttrs = base.rows('fare_attributes.txt');
  const newAttrs = groupBy(next.rows('fare_attributes.txt'), (r) => val(r.fare_id));
  if (oldAttrs.length && newAttrs.size) {
    const rules = next.rows('fare_rules.txt').filter((r) => isSet(r.fare_id) && isSet(r.route_id));
    const names = rules.length ? routeNames(next) : new Map();
    const routes = sortedRoutes(rules.map((r) => [r.fare_id, names.get(r.route_id) ?? r.route_id]));
    for (const o of oldAttrs) {
      if (!isSet(o.fare_id)) continue;
      for (const n of newAttrs.get(o.fare_id) ?? []) {
        if (val(o.currency_type) !== val(n.currency_type)) continue;
        const b = toNumber(o.price);
        const x = toNumber(n.price);
        if (b == null || x == null) continue;
        const pct = fareChange(b, x, thresholdPct);
        if (pct === false) continue;
        out.push(
          fareHighlight('fare_attributes.txt', { fare_id: o.fare_id }, `Fare ${o.fare_id}`, b, x, val(n.currency_type), pct, {
            fare_id: o.fare_id,
            routes: routes.get(o.fare_id) ?? [],
          }),
        );
      }
    }
  }

  // Fares v2: fare_products.txt by fare_product_id, rider_category_id, fare_media_id.
  const productKey = (r) =>
    isSet(r.fare_product_id) ? JSON.stringify([r.fare_product_id, val(r.rider_category_id), val(r.fare_media_id)]) : null;
  const oldProducts = base.rows('fare_products.txt');
  const newProducts = groupBy(next.rows('fare_products.txt'), productKey);
  if (oldProducts.length && newProducts.size) {
    let productRoutes = new Map();
    const legs = next.rows('fare_leg_rules.txt');
    const routeNetworks = next.rows('route_networks.txt');
    if (legs.length && routeNetworks.length) {
      const names = routeNames(next);
      const byNetwork = groupBy(routeNetworks, (r) => val(r.network_id));
      const pairs = [];
      for (const l of legs) {
        if (!isSet(l.fare_product_id) || !isSet(l.network_id)) continue;
        for (const rn of byNetwork.get(l.network_id) ?? []) {
          const name = names.get(rn.route_id) ?? val(rn.route_id);
          if (name != null) pairs.push([l.fare_product_id, name]);
        }
      }
      productRoutes = sortedRoutes(pairs);
    }
    for (const o of oldProducts) {
      const k = productKey(o);
      if (k == null) continue;
      for (const n of newProducts.get(k) ?? []) {
        if (val(o.currency) !== val(n.currency)) continue;
        const b = toNumber(o.amount);
        const x = toNumber(n.amount);
        if (b == null || x == null) continue;
        const pct = fareChange(b, x, thresholdPct);
        if (pct === false) continue;
        const product = o.fare_product_id;
        const name = val(n.fare_product_name) ?? val(o.fare_product_name);
        const rider = val(o.rider_category_id);
        const media = val(o.fare_media_id);
        out.push(
          fareHighlight(
            'fare_products.txt',
            // The full key, as the diff names the row: empty columns are ''.
            { fare_product_id: product, rider_category_id: rider ?? '', fare_media_id: media ?? '' },
            `Fare product ${name ? `${product} (${name})` : product}`,
            b,
            x,
            val(n.currency),
            pct,
            {
              fare_product_id: product,
              fare_product_name: name,
              routes: productRoutes.get(product) ?? [],
              rider_category_id: rider,
              fare_media_id: media,
            },
          ),
        );
      }
    }
  }

  const size = (it) => (it.details.change_pct == null ? Infinity : Math.abs(it.details.change_pct));
  return out.sort((a, b) => (size(a) === size(b) ? 0 : size(b) - size(a)));
}

export async function find(ctx) {
  const base = feedReader(ctx, 'base');
  const next = feedReader(ctx, 'new');
  return [...changedFares(base, next, Number(ctx.params.fare_changed_pct)), ...changedFeatures(base, next)];
}
