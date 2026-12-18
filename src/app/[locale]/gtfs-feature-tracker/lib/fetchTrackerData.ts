import type { TrackerData } from '../components/types';
import { parseCSVText } from './csv';
import {
  buildConsumers,
  buildFeatures,
  buildFields,
  buildRecentAdoptions,
  buildUpdateEvents,
  orderConsumersByFeatureColumns,
} from './trackerSheet';

/**
 * Every tab of the GTFS feature tracker spreadsheet, published to CSV.
 * The spreadsheet is the single source of truth for the tracker: consumers,
 * their logos, categories and labels, the feature matrix, the GTFS field
 * glossary and the adoption history all come from here, so adding or editing
 * a consumer never requires a code change or a deploy.
 *
 * Sheet: GTFS Feature Tracker (MobilityData), published via
 * File > Share > Publish to the web.
 *
 * The column contract for every tab is documented in
 * docs/gtfs-feature-tracker.md.
 */
const SHEET_BASE_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vSu9_3lyF9caXrDdlGCtO1Bg17Uhkh_L9l-REYkYVUINvrEEaVwrx1mSZ--_iKAGcJ2x8bFBzYHVU74/pub';

const TAB_GIDS = {
  /** Feature matrix: one row per GTFS feature, one column pair per consumer. */
  features: null,
  /** Consumers: id, category, last update, logo URL and public label. */
  consumers: '1998786437',
  /** GTFS field glossary, used to format field names inside detail text. */
  fields: '1909638109',
  /** Dated snapshots of the matrix: recent adoptions and recent updates. */
  history: '1659005551',
} as const;

/** Matches the page-level `revalidate`, so one ISR pass refetches every tab. */
const SHEET_REVALIDATE_SECONDS = 3600;

function tabCsvUrl(gid: string | null): string {
  return gid === null
    ? `${SHEET_BASE_URL}?output=csv`
    : `${SHEET_BASE_URL}?gid=${gid}&single=true&output=csv`;
}

const GTFS_DOCS_BASE = 'https://gtfs.org/documentation/schedule/reference/';

/**
 * Fallback documentation anchors, used only when the features tab has no
 * `documentation_url` column for a feature. Adding that column to the sheet
 * takes precedence and removes the need to touch this map.
 */
export const DOCS_URL_MAP: Record<string, string> = {
  Agency: `${GTFS_DOCS_BASE}#agencytxt`,
  Stops: `${GTFS_DOCS_BASE}#stopstxt`,
  Routes: `${GTFS_DOCS_BASE}#routestxt`,
  'Service Dates': `${GTFS_DOCS_BASE}#calendartxt`,
  Trips: `${GTFS_DOCS_BASE}#tripstxt`,
  'Stop Times': `${GTFS_DOCS_BASE}#stop_timestxt`,
  'Feed Information': `${GTFS_DOCS_BASE}#feed_infotxt`,
  Shapes: `${GTFS_DOCS_BASE}#shapestxt`,
  'Route Colors': `${GTFS_DOCS_BASE}#routestxt`,
  'Bike Allowed': `${GTFS_DOCS_BASE}#tripstxt`,
  Headsigns: `${GTFS_DOCS_BASE}#tripstxt`,
  'Location Types': `${GTFS_DOCS_BASE}#stopstxt`,
  Frequencies: `${GTFS_DOCS_BASE}#frequenciestxt`,
  Transfers: `${GTFS_DOCS_BASE}#transferstxt`,
  Translations: `${GTFS_DOCS_BASE}#translationstxt`,
  Attributions: `${GTFS_DOCS_BASE}#attributionstxt`,
  'Stops Wheelchair Accessibility': `${GTFS_DOCS_BASE}#stopstxt`,
  'Trips Wheelchair Accessibility': `${GTFS_DOCS_BASE}#tripstxt`,
  'Text-to-Speech': `${GTFS_DOCS_BASE}#stopstxt`,
  'Fare Products': `${GTFS_DOCS_BASE}#fare_productstxt`,
  'Fare Media': `${GTFS_DOCS_BASE}#fare_mediatxt`,
  'Rider Categories': `${GTFS_DOCS_BASE}#rider_categoriestxt`,
  'Route-Based Fares': `${GTFS_DOCS_BASE}#fare_rulestxt`,
  'Time-Based Fares': `${GTFS_DOCS_BASE}#fare_leg_rulestxt`,
  'Zone-Based Fares': `${GTFS_DOCS_BASE}#fare_leg_rulestxt`,
  'Fare Transfers': `${GTFS_DOCS_BASE}#fare_transfer_rulestxt`,
  'Fares V1': `${GTFS_DOCS_BASE}#fare_attributestxt`,
  'Pathway Connections': `${GTFS_DOCS_BASE}#pathwaystxt`,
  'Pathway Details': `${GTFS_DOCS_BASE}#pathwaystxt`,
  'In-Station Traversal Time': `${GTFS_DOCS_BASE}#pathwaystxt`,
  'Pathway Signs': `${GTFS_DOCS_BASE}#pathwaystxt`,
  Levels: `${GTFS_DOCS_BASE}#levelstxt`,
  'Continuous Stops': `${GTFS_DOCS_BASE}#stopstxt`,
  'Booking Rules': `${GTFS_DOCS_BASE}#booking_rulestxt`,
  'Predefined Routes with Deviation': `${GTFS_DOCS_BASE}#stop_timestxt`,
  'Zone-based Demand Responsive Services': `${GTFS_DOCS_BASE}#locationstxt`,
  'Fixed-Stops Demand Responsive Services': `${GTFS_DOCS_BASE}#stop_timestxt`,
};

async function fetchCsvRows(
  gid: string | null,
): Promise<Array<Record<string, string>>> {
  const url = tabCsvUrl(gid);
  const response = await fetch(url, {
    next: { revalidate: SHEET_REVALIDATE_SECONDS },
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch tracker CSV from ${url}: ${response.status} ${response.statusText}`,
    );
  }

  return parseCSVText(await response.text());
}

const EMPTY_TRACKER_DATA: TrackerData = {
  features: [],
  consumers: [],
  fields: [],
  recentAdoptions: [],
  updates: [],
};

export async function fetchTrackerData(): Promise<TrackerData> {
  try {
    const [featureRows, consumerRows, fieldRows, historyRows] =
      await Promise.all([
        fetchCsvRows(TAB_GIDS.features),
        fetchCsvRows(TAB_GIDS.consumers),
        fetchCsvRows(TAB_GIDS.fields),
        fetchCsvRows(TAB_GIDS.history),
      ]);

    const featureHeaders =
      featureRows.length > 0 ? Object.keys(featureRows[0]) : [];
    const consumers = orderConsumersByFeatureColumns(
      buildConsumers(consumerRows),
      featureHeaders,
    );

    return {
      consumers,
      features: buildFeatures(featureRows, consumers, DOCS_URL_MAP),
      fields: buildFields(fieldRows),
      recentAdoptions: buildRecentAdoptions(historyRows, new Date()),
      updates: buildUpdateEvents(consumers, historyRows),
    };
  } catch (error) {
    console.error('Failed to fetch GTFS feature tracker data', error);
    return EMPTY_TRACKER_DATA;
  }
}
