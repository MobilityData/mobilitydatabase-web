# GTFS Features Adoption Tracker — sheet contract

The tracker at `/gtfs-feature-tracker` renders entirely from one published Google
Sheet. Nothing about a consumer — its name, logo, category or support — lives in
the code. **Adding or editing a consumer is a sheet edit, never a PR.**

Route code: `src/app/[locale]/gtfs-feature-tracker/`

- `lib/fetchTrackerData.ts` — tab URLs, fetching, assembly
- `lib/trackerSheet.ts` — the pure sheet → view-model transformations
- `lib/csv.ts` — RFC-4180 CSV parser

## Freshness

The page is `force-static` with `revalidate = 3600`, and each tab is fetched with a
matching one-hour `next.revalidate`. A sheet edit is live within an hour. There is
no deploy step and no cache to purge by hand.

If a tab fetch fails, the page renders empty rather than stale-and-wrong, and the
error goes to the server log.

## The tabs

All four are tabs of the same spreadsheet, published through
**File → Share → Publish to the web** as CSV. The gids are in `TAB_GIDS`.

### features — the first tab

| Column               | Required | Meaning                                          |
| -------------------- | -------- | ------------------------------------------------ |
| `Feature`            | yes      | Row label, and the anchor `/feeds` deep-links to |
| `Type`               | yes      | Category heading; blank falls back to `Other`    |
| `Description`        | no       | Shown under the feature name                     |
| `documentation_url`  | no       | Spec link; overrides the built-in `DOCS_URL_MAP` |
| `{consumer}_use`     | yes      | Support status for that consumer                 |
| `{consumer}_details` | no       | Free-form note shown under the status            |

Category sections appear in the order the rows first use them, so moving a row can
move a whole section.

`{consumer}` is matched against the consumers tab case-insensitively and ignoring
spaces. If `{consumer}_details` is missing or misspelled, the column immediately
after `{consumer}_use` is used instead, as long as it ends in `_details` and no
other consumer owns it. (The sheet currently ships `Pantorgaph_details`.)

Status strings understood today:

| Value                          | Rendered as                |
| ------------------------------ | -------------------------- |
| `YES - for every feed`         | Every feed                 |
| `YES - for some feeds`         | Some feeds                 |
| `Some fields are ignored`      | Some fields ignored        |
| `Partial integration`          | Partial integration        |
| `Integration planned`          | Planned                    |
| `Test in progress`             | Test in progress           |
| `NO - Integration not planned` | No                         |
| `N/A`, blank, anything else    | Shown verbatim, or Unknown |

Only values starting with `YES` count toward a category's progress percentage.

### consumers — gid `1998786437`

| Column                  | Required | Meaning                                                       |
| ----------------------- | -------- | ------------------------------------------------------------- |
| `consumer`              | yes      | Id; must match the `{consumer}_use` column prefix             |
| `consumer_public_label` | no       | Display name; falls back to the id capitalized                |
| `type`                  | no       | Free-form category; each distinct value becomes a filter chip |
| `last_update`           | no       | `YYYY-MM-DD`, shown under the consumer in the table header    |
| `logo_url`              | no       | Absolute URL; falls back to the consumer's initial            |

**To add a consumer:** add a row here, then add a `{consumer}_use` column pair to
the features tab. A consumer with no columns yet still appears, with blank cells.

Column order in the features tab sets left-to-right display order; consumers with
no columns are appended.

`logo_url` can point anywhere. Logos render through a plain `<img>`, not
`next/image`, precisely so that a new host needs no `next.config.mjs` change.
Prefer a stable host — the `gtfs.org` repo hosts most of them. Avoid
`encrypted-tbn0.gstatic.com` URLs: that is Google's image cache and they expire.

### fields — gid `1909638109`

| Column        | Required | Meaning                                                 |
| ------------- | -------- | ------------------------------------------------------- |
| `field_name`  | yes      | Detected inside detail text and rendered as a code chip |
| `file_name`   | no       | Shown in the chip's tooltip                             |
| `gtfs_module` | no       | Reserved; not displayed yet                             |
| `presence`    | no       | Shown in the chip's tooltip                             |
| `description` | no       | Shown in the chip's tooltip; no tooltip without it      |

A field name only formats if it appears here, so a new GTFS field needs a row.

### history — gid `1659005551`

Dated snapshots of the matrix: one row per consumer, feature and date.

| Column     | Required | Meaning                                           |
| ---------- | -------- | ------------------------------------------------- |
| `consumer` | yes      | Matches the consumers tab id                      |
| `Feature`  | yes      | Matches the features tab `Feature`                |
| `date`     | yes      | `YYYY-MM-DD` snapshot date                        |
| `use`      | yes      | The status at that date, same vocabulary as above |
| `details`  | no       | Not displayed                                     |

This drives the discreet **Recently adopted** marker. A consumer/feature pair is
marked when, within `RECENT_ADOPTION_WINDOW_MONTHS` (6):

1. it has **at least two** snapshots, and
2. the latest snapshot is an adopted status (`YES…`, `Some fields are ignored`,
   `Partial integration`), and
3. the one before it is not.

A pair with a single snapshot is never marked: a consumer's first snapshot is a
baseline, so marking it would flag every feature of a newly added consumer.

**To record an adoption:** append a full snapshot for that consumer under a new
date. Editing an existing snapshot in place rewrites history and removes the
marker.
