export interface TokenBase {
  start: number;
  end: number;
}

export interface MdLinkToken extends TokenBase {
  type: 'mdlink';
  label: string;
  url: string;
}

export interface UrlToken extends TokenBase {
  type: 'url';
  value: string;
}

export interface FileToken extends TokenBase {
  type: 'file';
  value: string;
}

export interface FieldToken extends TokenBase {
  type: 'field';
  value: string;
}

export interface TextToken {
  type: 'text';
  value: string;
}

export type Token = MdLinkToken | UrlToken | FileToken | FieldToken | TextToken;

export interface GtfsFeatureTrackerProps {
  features: Feature[];
  consumers: Consumer[];
  fields: GtfsFieldMeta[];
  recentAdoptions: RecentAdoption[];
  updates: UpdateEvent[];
}

export interface Consumer {
  id: string;
  /** Display name, from the `consumer_public_label` column of the consumers tab. */
  name: string;
  /** Free-form category, e.g. "Journey Planner". Drives the type filter chips. */
  type: string;
  lastUpdate: string;
  /** Absolute logo URL from the `logo_url` column. Empty when the sheet has none. */
  logoUrl: string;
  /**
   * Sorted ISO dates from `updates_history`. The first one is the date of
   * first contribution, which orders the consumer picker.
   */
  updates: string[];
}

/**
 * One row of the fields tab. Used both to detect GTFS field names inside
 * free-form detail text and to describe them on hover.
 */
export interface GtfsFieldMeta {
  name: string;
  fileName: string;
  module: string;
  presence: string;
  description: string;
}

/**
 * A consumer that started supporting a feature within the recency window,
 * derived from the history tab. Drives the "Recently adopted" marker.
 */
export interface RecentAdoption {
  consumerId: string;
  featureName: string;
  /** ISO date of the snapshot in which support first appeared. */
  date: string;
}

/** A status change between two snapshots of the history tab. */
export interface StatusChange {
  featureName: string;
  /** Raw statuses from the sheet. */
  from: string;
  to: string;
  /** True when the change crosses into an adopted status. */
  adopted: boolean;
}

/** One entry of the "Recent updates" list: a consumer refreshed its data. */
export interface UpdateEvent {
  consumerId: string;
  /** ISO date. */
  date: string;
  changes: StatusChange[];
}

export interface FeatureSupport {
  /** Raw status from the sheet (e.g. "YES - for every feed", "Some fields are ignored") */
  rawStatus: string;
  details: string;
}

export interface Feature {
  name: string;
  category: string;
  description: string;
  documentationUrl: string | null;
  support: Record<string, FeatureSupport>;
}

export interface TrackerData {
  features: Feature[];
  consumers: Consumer[];
  fields: GtfsFieldMeta[];
  recentAdoptions: RecentAdoption[];
  updates: UpdateEvent[];
}
