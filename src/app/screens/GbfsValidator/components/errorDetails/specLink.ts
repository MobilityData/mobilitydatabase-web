// Where a GBFS file is documented. gbfs.org hosts the current version of the
// specification (v3.1); earlier and pre-release versions live in the spec's
// GitHub repository, which gbfs.org itself links to. Both put an anchor on
// each file's section ("station_status.json" -> #station_statusjson), where
// its field table is; there are no per-field anchors.

/** The version gbfs.org documents (its "Reference version"). */
export const GBFS_ORG_VERSION = '3.1';

// In v1.1 to v2.2 some file headings carry a note, which GitHub keeps in the
// anchor: "vehicle_types.json *(added in v2.1)*" -> #vehicle_typesjson-added-in-v21.
const ADDED_IN: Record<string, string> = {
  gbfs_versions: '1.1',
  vehicle_types: '2.1',
  geofencing_zones: '2.1',
};
const NOTED_VERSIONS = ['1.1', '2.0', '2.1', '2.2'];

function githubAnchor(base: string, version: string): string {
  const added = ADDED_IN[base];
  const noted =
    added != null &&
    NOTED_VERSIONS.includes(version) &&
    parseFloat(added) <= parseFloat(version);
  return noted
    ? `#${base}json-added-in-v${added.replace('.', '')}`
    : `#${base}json`;
}

const GBFS_ORG_REFERENCE = 'https://gbfs.org/documentation/reference/';
const GITHUB_SPEC = 'https://github.com/MobilityData/gbfs/blob';

export interface SpecLink {
  url: string;
  /** "GBFS v2.2" */
  version: string;
  /** "station_status.json" */
  file: string;
  site: 'gbfs.org' | 'github';
}

export function specLink(
  fileName: string,
  version: string | null | undefined,
): SpecLink | null {
  const base = fileName.trim().replace(/\.json$/, '');
  if (!/^[a-z_]+$/.test(base)) return null;
  const file = `${base}.json`;
  const anchor = `#${base}json`;
  const v = version?.trim().replace(/^v/i, '') ?? '';
  if (v === '' || v === GBFS_ORG_VERSION) {
    return {
      url: `${GBFS_ORG_REFERENCE}${anchor}`,
      version: `GBFS v${GBFS_ORG_VERSION}`,
      file,
      site: 'gbfs.org',
    };
  }
  if (!/^\d+\.\d+(-RC\d*)?$/i.test(v)) return null;
  return {
    url: `${GITHUB_SPEC}/v${v}/gbfs.md${githubAnchor(base, v)}`,
    version: `GBFS v${v}`,
    file,
    site: 'github',
  };
}
