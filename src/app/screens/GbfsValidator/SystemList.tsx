'use client';

import {
  CheckCircleOutline,
  ErrorOutline,
  ExpandMore,
  FactCheckOutlined,
  WarningAmberOutlined,
} from '@mui/icons-material';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Chip,
  Typography,
  type ButtonProps,
} from '@mui/material';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import {
  type ReactElement,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useSelector } from 'react-redux';
import { Link } from '../../../i18n/navigation';
import { useGbfsAuth } from '../../context/GbfsAuthProvider';
import { selectGbfsValidationParams } from '../../store/gbfs-validator-selectors';
import {
  SHARED_FILES_ID,
  type AggregateFeed,
  type FeedSystem,
} from './aggregateSystems';
import { type GbfsFile } from './errorGrouping';
import { useGbfsCacheScope, useGbfsFetchJson } from './hooks/useGbfsFetchJson';

const failingFiles = (files: GbfsFile[]): number =>
  files.filter((f) => (f.errors?.length ?? 0) > 0).length;

const unloadedFiles = (files: GbfsFile[]): number =>
  files.filter((f) => (f.systemErrors?.length ?? 0) > 0).length;

// Systems found to publish their own gbfs.json, per credentials scope and
// URL, so reopening a row shows its button at once. A failed probe is not
// kept: it may be a passing network error, so reopening the row retries.
const ownFeedFound = new Set<string>();

/**
 * Probes `feedUrl` while `scope` is set (null: don't probe). The request is
 * aborted when the row closes or the scope changes. Aborted requests leave no
 * result, so React's development double run simply probes again.
 */
function useSystemHasOwnFeed(
  feedUrl: string,
  scope: string | null,
  fetchJson: ReturnType<typeof useGbfsFetchJson>,
): boolean | undefined {
  const key = scope != null ? `${scope}|${feedUrl}` : null;
  const [result, setResult] = useState<{ key: string; ok: boolean }>();

  useEffect(() => {
    if (key == null || ownFeedFound.has(key)) return;
    const controller = new AbortController();
    fetchJson(feedUrl, controller.signal)
      .then((json) => json.data != null)
      .catch(() => (controller.signal.aborted ? undefined : false))
      .then((ok) => {
        if (ok == null) return;
        if (ok) ownFeedFound.add(key);
        setResult({ key, ok });
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [key]);

  if (key == null) return undefined;
  if (ownFeedFound.has(key)) return true;
  return result?.key === key ? result.ok : undefined;
}

/**
 * Opens the system's own report, when it publishes its own gbfs.json.
 *
 * The probe for that gbfs.json goes through the proxy with the current
 * credentials, so it runs only while they and the page's feed are the ones
 * the report was validated with. Otherwise credentials entered for another
 * feed, set just before the page moves to it, would be sent to this one.
 */
function SystemReportButton({
  feedUrl,
}: {
  feedUrl: string;
}): ReactElement | null {
  const t = useTranslations('gbfsValidator.aggregate');
  const { auth, setAuth } = useGbfsAuth();
  const reportParams = useSelector(selectGbfsValidationParams);
  const pageFeedUrl = useSearchParams().get('AutoDiscoveryUrl');
  const scope = useGbfsCacheScope();
  const fetchJson = useGbfsFetchJson();
  const isReportsFeed =
    reportParams != null &&
    reportParams.feedUrl === pageFeedUrl &&
    reportParams.auth === auth;

  const hasOwnFeed = useSystemHasOwnFeed(
    feedUrl,
    isReportsFeed ? scope : null,
    fetchJson,
  );
  const button = (props: ButtonProps): ReactElement => (
    <Button variant='contained' startIcon={<FactCheckOutlined />} {...props}>
      {t('validateSystem')}
    </Button>
  );

  // The slot keeps the button's height in every state, so the files below
  // never move when the probe answers.
  if (!isReportsFeed || hasOwnFeed == null) {
    return (
      <Box sx={{ mb: 2 }}>
        {button({ loading: true, loadingPosition: 'start' })}
      </Box>
    );
  }
  if (!hasOwnFeed) {
    return (
      <Box
        sx={{
          mb: 2,
          display: 'grid',
          alignItems: 'center',
          justifyItems: 'start',
          '& > *': { gridArea: '1 / 1' },
        }}
      >
        {button({
          'aria-hidden': true,
          tabIndex: -1,
          sx: { visibility: 'hidden' },
        })}
        <Typography variant='body2' color='text.secondary'>
          {t('noSystemFeed')}
        </Typography>
      </Box>
    );
  }
  return (
    <Box sx={{ mb: 2 }}>
      {button({
        component: Link,
        href: `/gbfs-validator?AutoDiscoveryUrl=${encodeURIComponent(feedUrl)}`,
        onClick: () => {
          // The system is part of this feed: it gets the same credentials.
          setAuth(feedUrl, auth);
        },
      } as ButtonProps)}
    </Box>
  );
}

function StatusIcon({ files }: { files: GbfsFile[] }): ReactElement {
  if (failingFiles(files) > 0) return <ErrorOutline color='error' />;
  if (unloadedFiles(files) > 0) return <WarningAmberOutlined color='warning' />;
  return <CheckCircleOutline color='success' />;
}

/**
 * The accordion's transition slot: the row's files, rendered only while it
 * is open. MUI's Collapse removes a closed row's files one tick after the
 * next row opens, which made the page jump for a frame.
 */
function RowContent({
  in: open,
  children,
}: {
  in?: boolean;
  children?: ReactNode;
}): ReactElement | null {
  return open === true ? <>{children}</> : null;
}

function SystemRow({
  id,
  label,
  files,
  open,
  onToggle,
  children,
}: {
  id: string;
  label: string;
  files: GbfsFile[];
  open: boolean;
  onToggle: (open: boolean, row: HTMLElement | null) => void;
  children: ReactNode;
}): ReactElement {
  const t = useTranslations('gbfsValidator.aggregate');
  const rowRef = useRef<HTMLDivElement>(null);
  const failing = failingFiles(files);
  const unloaded = unloadedFiles(files);
  return (
    <Accordion
      ref={rowRef}
      data-testid={`gbfs-system-${id}`}
      expanded={open}
      onChange={(_, expanded) => {
        onToggle(expanded, rowRef.current);
      }}
      disableGutters
      elevation={0}
      // Only the open row has its files rendered: an aggregate feed can list
      // hundreds. They come and go without a transition, in the same render
      // as the row being switched to.
      slots={{ transition: RowContent }}
    >
      <AccordionSummary expandIcon={<ExpandMore />}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 1,
            width: '100%',
            mr: 1,
          }}
        >
          <StatusIcon files={files} />
          <Typography
            component='span'
            sx={{
              fontWeight: 700,
              flex: 1,
              minWidth: 0,
              overflowWrap: 'anywhere',
            }}
          >
            {label}
          </Typography>
          {failing > 0 && (
            <Chip
              size='small'
              variant='outlined'
              color='error'
              label={t('filesWithErrors', { count: failing })}
            />
          )}
          {unloaded > 0 && (
            <Chip
              size='small'
              variant='outlined'
              color='warning'
              label={t('filesNotLoaded', { count: unloaded })}
            />
          )}
          <Typography component='span' variant='body2' color='text.secondary'>
            {t('fileCount', { count: files.length })}
          </Typography>
        </Box>
      </AccordionSummary>
      {/* The cards space themselves as in a single feed's report (their own
          bottom margin, none on the last one). They are indented so their
          icons line up with the system's name: they belong to this row. */}
      <AccordionDetails sx={{ pl: 4, pr: 0, pt: 1, pb: 2 }}>
        {children}
      </AccordionDetails>
    </Accordion>
  );
}

const hasErrors = (system: FeedSystem): number =>
  failingFiles(system.files) > 0 ? 0 : 1;

/**
 * An aggregate feed's systems, one row each, with the results the validator
 * returned for its files. The open row shows `children`: the selected
 * system's results.
 */
export function SystemList({
  aggregate,
  selectedId,
  onSelect,
  children,
}: {
  aggregate: AggregateFeed;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  children: ReactNode;
}): ReactElement {
  const t = useTranslations('gbfsValidator.aggregate');
  const { sharedFiles } = aggregate;
  // Stable sort: systems with errors first, by name within each half.
  const systems = [...aggregate.systems].sort(
    (a, b) => hasErrors(a) - hasErrors(b),
  );
  // Opening a row closes the open one. When that one is above, its files
  // vanish and the clicked row would jump up, leaving the view in the middle
  // of its files: keep the clicked row where it was clicked instead. Rows
  // swap in one render (see RowContent), and this runs before the browser
  // paints it, so nothing is ever drawn in between.
  const anchor = useRef<{ row: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const pinned = anchor.current;
    anchor.current = null;
    if (pinned == null) return;
    const moved = pinned.row.getBoundingClientRect().top - pinned.top;
    if (moved !== 0) window.scrollBy({ top: moved, behavior: 'instant' });
  }, [selectedId]);

  const toggle =
    (id: string) =>
    (open: boolean, row: HTMLElement | null): void => {
      anchor.current =
        open && row != null
          ? { row, top: row.getBoundingClientRect().top }
          : null;
      onSelect(open ? id : null);
    };

  return (
    <>
      {sharedFiles.length > 0 && (
        <SystemRow
          id={SHARED_FILES_ID}
          label={t('sharedFiles')}
          files={sharedFiles}
          open={selectedId === SHARED_FILES_ID}
          onToggle={toggle(SHARED_FILES_ID)}
        >
          {children}
        </SystemRow>
      )}
      {systems.map((system) => (
        <SystemRow
          key={system.feedUrl}
          id={system.id}
          label={system.id}
          files={system.files}
          open={selectedId === system.id}
          onToggle={toggle(system.id)}
        >
          <SystemReportButton feedUrl={system.feedUrl} />
          {children}
        </SystemRow>
      ))}
    </>
  );
}
