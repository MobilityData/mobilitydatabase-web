'use client';

import {
  CheckCircleOutline,
  ErrorOutline,
  ExpandLess,
  ExpandMore,
  Language as LanguageIcon,
  Map as MapIcon,
  OpenInNew,
  WarningAmberOutlined,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Card,
  Chip,
  Collapse,
  IconButton,
  Skeleton,
  Tab,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import {
  Fragment,
  type ReactElement,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import SectionContainer from '../../components/SectionContainer';
import { langCodeToName } from '../../services/feeds/utils';
import type { GbfsFeedData } from '../../services/gbfs/gbfs-feed-types';
import type { ValidationResult } from '../../store/gbfs-validator-reducer';
import { SHARED_FILES_ID, splitBySystem } from './aggregateSystems';
import {
  distinctFiles,
  groupErrorsByFile,
  type FileError,
  type GroupedError,
  type FileGroupedErrors,
  type GbfsFile,
} from './errorGrouping';
import { errorRowLabel } from './errorLabel';
import {
  readErrorLink,
  replaceErrorLink,
  replaceSystem,
  resolveErrorLink,
} from './errorLink';
import { getErrorLocation } from './mapErrorOverlay';
import {
  initialOccurrenceCount,
  nextOccurrenceCount,
  OCCURRENCE_BATCH,
} from './occurrenceBatch';
import { recordLabel, reportedValue } from './recordLabel';
import { isInLanguage, useReportLanguage } from './reportLanguage';
import { SystemList } from './SystemList';
import {
  rowButtonOutlineErrorSx,
  rowButtonOutlinePrimarySx,
} from './ValidationReport.styles';

export interface ErrorTarget {
  fileName: string;
  fileUrl?: string;
  error: FileError;
}

type FileStatus = 'error' | 'warning' | 'success';

export function fileStatus(fg: FileGroupedErrors): FileStatus {
  if (fg.total > 0) return 'error';
  if (fg.systemErrors.length > 0) return 'warning';
  return 'success';
}

const STATUS_RANK: Record<FileStatus, number> = {
  error: 0,
  warning: 1,
  success: 2,
};

/** Error-first ordering: files with errors, then warnings, then clean files. */
export function sortFilesByStatus(
  files: FileGroupedErrors[],
): FileGroupedErrors[] {
  return [...files].sort(
    (a, b) =>
      STATUS_RANK[fileStatus(a)] - STATUS_RANK[fileStatus(b)] ||
      b.total - a.total,
  );
}

function FileStatusIcon({ fg }: { fg: FileGroupedErrors }): ReactElement {
  const s = fileStatus(fg);
  if (s === 'error') return <ErrorOutline color='error' />;
  if (s === 'warning') return <WarningAmberOutlined color='warning' />;
  return <CheckCircleOutline color='success' />;
}

/** A field name that may wrap after its underscores, not mid-word. */
function breakable(field: string): ReactElement {
  const parts = field.split('_');
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 && (
            <>
              _<wbr />
            </>
          )}
        </Fragment>
      ))}
    </>
  );
}

// One grid for the heading and every row, so the columns line up across the
// card. The count leads the row ("24×"), untitled; the chevron closes it.
// Narrow screens drop the heading and stack field, problem and path.
const COLUMNS_SX = {
  display: 'grid',
  alignItems: 'baseline',
  columnGap: 2,
  rowGap: 0.25,
  px: 1.5,
  gridTemplateColumns: {
    xs: '56px minmax(0, 1fr) 24px',
    md: '56px minmax(0, 170px) minmax(0, 1fr) minmax(0, 280px) 24px',
  },
  gridTemplateAreas: {
    xs: '"count field chevron" ". message ." ". path ."',
    md: '"count field message path chevron"',
  },
} as const;

/**
 * One occurrence: the record ("Station #2 · Émile-Duployé / Sherbrooke") and
 * the rejected value when the validator names it. Hovering draws a red
 * border and reveals Details and, when the map can place it, See on map.
 */
function OccurrenceRow({
  fileName,
  fileUrl,
  error,
  feedData,
  canLocate,
  active,
  onOpenDetails,
  onSeeOnMap,
}: {
  fileName: string;
  fileUrl?: string;
  error: FileError;
  feedData: GbfsFeedData | null;
  canLocate: boolean;
  /** The occurrence a shared link points at. */
  active: boolean;
  onOpenDetails: (t: ErrorTarget) => void;
  onSeeOnMap: (t: ErrorTarget) => void;
}): ReactElement {
  const path = error.instancePath ?? '#';
  const rec = recordLabel(fileName, path, feedData);
  const value = reportedValue(error);
  const target: ErrorTarget = { fileName, fileUrl, error };
  return (
    <Box
      role='button'
      tabIndex={0}
      data-error-path={path}
      aria-current={active ? 'true' : undefined}
      title={path}
      aria-label={`View details for ${rec.title}${rec.name != null ? `, ${rec.name}` : ''}`}
      onClick={() => {
        onOpenDetails(target);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenDetails(target);
        }
      }}
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: { xs: 'wrap', sm: 'nowrap' },
        columnGap: 2,
        rowGap: 0.5,
        minHeight: 40,
        px: 1.25,
        py: 0.5,
        borderRadius: '6px',
        border: '1px solid',
        borderColor: active ? 'error.main' : 'transparent',
        cursor: 'pointer',
        fontFamily: 'monospace',
        fontSize: 13,
        scrollMarginTop: 96,
        scrollMarginBottom: 32,
        transition: 'border-color 120ms ease-out',
        '&:hover, &:focus-visible': { borderColor: 'error.main' },
        '&:focus-visible': { outline: 'none' },
        '&:hover .hover-details-btn, &:focus-visible .hover-details-btn, &:focus-within .hover-details-btn':
          { opacity: 0.85, pointerEvents: 'auto' },
        // Touch screens have no hover: keep the actions visible.
        '@media (hover: none)': {
          '& .hover-details-btn': { opacity: 0.85, pointerEvents: 'auto' },
        },
      }}
    >
      <Box
        component='span'
        sx={{
          // Phones: the record takes the line, the actions go under it.
          flex: { xs: '1 1 100%', sm: 1 },
          minWidth: 0,
          overflowWrap: 'anywhere',
        }}
      >
        <b>{rec.title}</b>
        {rec.name != null && (
          <Box component='span' sx={{ color: 'text.secondary' }}>
            {' · '}
            {rec.name}
          </Box>
        )}
      </Box>
      {value != null && (
        <Box component='span' sx={{ color: 'error.main', flexShrink: 0 }}>
          {value}
        </Box>
      )}
      {/* Visual cues: the whole row is the details button. */}
      <Box
        component='span'
        sx={{ display: 'inline-flex', gap: 0.5, flexShrink: 0 }}
      >
        {/* Phones: tapping the row opens the details already. */}
        <Box
          component='span'
          sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
        >
          <Box
            component='span'
            className='hover-details-btn'
            sx={rowButtonOutlineErrorSx}
          >
            Details
          </Box>
        </Box>
        {canLocate && (
          <Box
            component='span'
            role='button'
            tabIndex={0}
            aria-label={`See ${rec.title} on the map`}
            className='hover-details-btn'
            sx={rowButtonOutlinePrimarySx}
            onClick={(e) => {
              e.stopPropagation();
              onSeeOnMap(target);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onSeeOnMap(target);
              }
            }}
          >
            <MapIcon sx={{ fontSize: 14 }} />
            See on map
          </Box>
        )}
      </Box>
    </Box>
  );
}

const pathOf = (error: FileError): string =>
  (error.instancePath ?? '#').replace(/^#/, '');

/**
 * An opened row's occurrences, rendered 50 at a time: the next batch loads as
 * the list scrolls near its end (or from the button, without a pointer). A
 * shared link's occurrence is always within the first render.
 */
function OccurrenceList({
  group,
  fileName,
  fileUrl,
  feedData,
  canLocate,
  activeErrorPath,
  onOpenDetails,
  onSeeOnMap,
}: {
  group: GroupedError;
  fileName: string;
  fileUrl?: string;
  feedData: GbfsFeedData | null;
  canLocate: (fileName: string, error: FileError) => boolean;
  activeErrorPath?: string;
  onOpenDetails: (t: ErrorTarget) => void;
  onSeeOnMap: (t: ErrorTarget) => void;
}): ReactElement {
  const total = group.occurrences.length;
  const [shown, setShown] = useState(() =>
    initialOccurrenceCount(
      total,
      activeErrorPath != null
        ? group.occurrences.findIndex(
            (o) => pathOf(o.error) === activeErrorPath,
          )
        : -1,
    ),
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadMore = (): void => {
    setShown((n) => nextOccurrenceCount(n, total));
  };

  // Re-observed after each batch: the sentinel has moved to the new end.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (
      sentinel == null ||
      shown >= total ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore();
      },
      { root: scrollRef.current, rootMargin: '0px 0px 240px 0px' },
    );
    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [shown, total]);

  return (
    <Box
      ref={scrollRef}
      sx={{
        backgroundColor: 'background.default',
        borderRadius: '6px',
        p: 0.5,
        maxHeight: 420,
        overflowY: 'auto',
      }}
    >
      {group.occurrences.slice(0, shown).map((occ, j) => (
        <OccurrenceRow
          key={j}
          fileName={fileName}
          fileUrl={fileUrl}
          error={occ.error}
          feedData={feedData}
          canLocate={canLocate(fileName, occ.error)}
          active={
            activeErrorPath != null && pathOf(occ.error) === activeErrorPath
          }
          onOpenDetails={onOpenDetails}
          onSeeOnMap={onSeeOnMap}
        />
      ))}
      {shown < total && (
        <Box
          ref={sentinelRef}
          data-testid='occurrence-load-more'
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1.5,
            py: 1,
          }}
        >
          <Typography variant='caption' color='text.secondary'>
            {`${shown.toLocaleString('en')} of ${total.toLocaleString('en')}`}
          </Typography>
          <Button size='small' variant='text' onClick={loadMore}>
            {`Load ${Math.min(OCCURRENCE_BATCH, total - shown)} more`}
          </Button>
        </Box>
      )}
    </Box>
  );
}

/** One file's grouped errors as a table, their occurrences, system errors. */
function FileErrors({
  fg,
  feedData,
  canLocate,
  onOpenDetails,
  onSeeOnMap,
  onToggleGroup,
  linkedGroupKeys,
  activeErrorPath,
}: {
  fg: FileGroupedErrors;
  feedData: GbfsFeedData | null;
  canLocate: (fileName: string, error: FileError) => boolean;
  onOpenDetails: (t: ErrorTarget) => void;
  onSeeOnMap: (t: ErrorTarget) => void;
  onToggleGroup: (groupPath: string, open: boolean) => void;
  /** Rows a shared link points at: open when the file first renders. */
  linkedGroupKeys: string[];
  /** The occurrence the URL points at (without `#`), shown as selected. */
  activeErrorPath?: string;
}): ReactElement {
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(linkedGroupKeys.map((k) => [k, true])),
  );
  const [showSystem, setShowSystem] = useState(false);

  const toggle = (key: string, groupPath: string): void => {
    const open = expanded[key] !== true;
    setExpanded((p) => ({ ...p, [key]: open }));
    onToggleGroup(groupPath, open);
  };

  return (
    <Box>
      {fileStatus(fg) === 'success' && (
        <Typography variant='body2' color='success.main'>
          <b>Valid</b> no errors
        </Typography>
      )}
      {fg.groups.length > 0 && (
        <Box
          sx={{
            backgroundColor: 'background.default',
            borderRadius: '6px',
            overflow: 'hidden',
          }}
        >
          {/* Column headings (visual; each row reads on its own) */}
          <Box
            aria-hidden
            sx={{
              ...COLUMNS_SX,
              display: { xs: 'none', md: 'grid' },
              py: 1.25,
              borderBottom: '1px solid',
              borderColor: 'divider',
              '& > *': { fontWeight: 700, fontSize: 14 },
            }}
          >
            <Box sx={{ gridArea: 'field' }}>Field</Box>
            <Box sx={{ gridArea: 'message' }}>Problem</Box>
            <Box sx={{ gridArea: 'path' }}>Data path</Box>
          </Box>

          {fg.groups.map((group, i) => {
            const open = expanded[group.key] === true;
            const label = errorRowLabel(group);
            const count = group.occurrences.length;
            return (
              <Box
                key={group.key}
                data-error-group={group.key}
                sx={{
                  backgroundColor: i % 2 === 0 ? 'action.hover' : 'transparent',
                  borderTop: i === 0 ? 'none' : '1px solid',
                  borderColor: 'divider',
                  scrollMarginTop: 96,
                }}
              >
                <Box
                  role='button'
                  tabIndex={0}
                  aria-expanded={open}
                  aria-label={`${count} × ${label.field ?? ''} ${label.message}`}
                  onClick={() => {
                    toggle(group.key, group.normalizedPath);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggle(group.key, group.normalizedPath);
                    }
                  }}
                  sx={{
                    ...COLUMNS_SX,
                    py: 1.25,
                    cursor: 'pointer',
                    transition: 'background-color 150ms ease-out',
                    '@media (hover: hover) and (pointer: fine)': {
                      '&:hover': { backgroundColor: 'action.selected' },
                    },
                    '&:focus-visible': {
                      outline: '2px solid',
                      outlineColor: 'primary.main',
                      outlineOffset: -2,
                    },
                  }}
                >
                  <Typography
                    component='span'
                    sx={{
                      gridArea: 'count',
                      fontWeight: 700,
                      color: 'error.main',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {count.toLocaleString('en')}×
                  </Typography>
                  <Typography
                    component='span'
                    sx={{
                      gridArea: 'field',
                      fontWeight: 700,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {label.field != null ? breakable(label.field) : '—'}
                  </Typography>
                  <Typography
                    component='span'
                    sx={{ gridArea: 'message', minWidth: 0 }}
                  >
                    {label.message}
                  </Typography>
                  <Typography
                    component='span'
                    color='text.secondary'
                    title={label.path}
                    noWrap
                    sx={{ gridArea: 'path', minWidth: 0 }}
                  >
                    {label.path}
                  </Typography>
                  <Box
                    component='span'
                    aria-hidden
                    sx={{
                      gridArea: 'chevron',
                      display: 'flex',
                      alignSelf: 'center',
                      color: 'text.secondary',
                    }}
                  >
                    {open ? (
                      <ExpandLess fontSize='small' />
                    ) : (
                      <ExpandMore fontSize='small' />
                    )}
                  </Box>
                </Box>
                <Collapse in={open} timeout='auto' unmountOnExit>
                  <Box sx={{ px: 1.5, pb: 1.5 }}>
                    <OccurrenceList
                      group={group}
                      fileName={fg.fileName}
                      fileUrl={fg.fileUrl}
                      feedData={feedData}
                      canLocate={canLocate}
                      activeErrorPath={activeErrorPath}
                      onOpenDetails={onOpenDetails}
                      onSeeOnMap={onSeeOnMap}
                    />
                  </Box>
                </Collapse>
              </Box>
            );
          })}
        </Box>
      )}
      {fg.systemErrors.length > 0 && (
        <Box sx={{ mt: fg.groups.length > 0 ? 1.5 : 0 }}>
          <Button
            size='small'
            color='warning'
            variant='outlined'
            onClick={() => {
              setShowSystem((s) => !s);
            }}
          >
            {showSystem ? 'Hide' : 'View'} {fg.systemErrors.length} system error
            details
          </Button>
          <Collapse in={showSystem} timeout={200} unmountOnExit>
            <Box sx={{ mt: 1, maxHeight: 320, overflowY: 'auto' }}>
              {fg.systemErrors.map((err, idx) => (
                <Box
                  key={idx}
                  sx={{
                    py: 1,
                    display: 'flex',
                    gap: 1.5,
                    alignItems: 'center',
                    borderTop: idx === 0 ? 'none' : '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Chip
                    size='small'
                    color='warning'
                    variant='outlined'
                    label={`#${idx + 1} · ${err.error}`}
                  />
                  <Typography variant='body2'>{err.message}</Typography>
                </Box>
              ))}
            </Box>
          </Collapse>
        </Box>
      )}
    </Box>
  );
}

/** A file as a white section card: status, name, unique errors, file link. */
function FileCard({
  fg,
  feedData,
  canLocate,
  onOpenDetails,
  onSeeOnMap,
  onToggleGroup,
  linkedGroupKeys,
  activeErrorPath,
  domId,
  showUrl,
}: {
  fg: FileGroupedErrors;
  feedData: GbfsFeedData | null;
  canLocate: (fileName: string, error: FileError) => boolean;
  onOpenDetails: (t: ErrorTarget) => void;
  onSeeOnMap: (t: ErrorTarget) => void;
  onToggleGroup: (groupPath: string, open: boolean) => void;
  linkedGroupKeys: string[];
  activeErrorPath?: string;
  /** Unique per card: shared links target the first card of a name. */
  domId: string;
  /** Several cards share this file name: say which URL this one is. */
  showUrl: boolean;
}): ReactElement {
  const hasBody = fg.groups.length > 0 || fg.systemErrors.length > 0;
  const unique = fg.groups.length;
  return (
    <Card
      variant='section'
      id={domId}
      tabIndex={-1}
      sx={{ borderRadius: '6px', p: 2, scrollMarginTop: 96 }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          mb: hasBody ? 1.5 : 0,
        }}
      >
        <FileStatusIcon fg={fg} />
        <Typography
          variant='subtitle1'
          color={fileStatus(fg) === 'error' ? 'error' : undefined}
          sx={{
            fontWeight: 700,
            flex: 1,
            minWidth: 0,
            overflowWrap: 'anywhere',
          }}
        >
          {fg.fileName}.json
          {showUrl && fg.fileUrl != null && (
            <Typography
              component='span'
              variant='caption'
              color='text.secondary'
              sx={{ display: 'block', fontWeight: 400 }}
            >
              {fg.fileUrl}
            </Typography>
          )}
        </Typography>
        {unique > 0 && (
          <Chip
            size='small'
            variant='outlined'
            color='error'
            label={`${unique.toLocaleString('en')} unique ${unique === 1 ? 'error' : 'errors'}`}
            sx={{ fontWeight: 700, flexShrink: 0 }}
          />
        )}
        {fg.fileUrl != null && fg.fileUrl !== '' && (
          <Tooltip title='View file' placement='top'>
            <IconButton
              size='small'
              href={fg.fileUrl}
              target='_blank'
              rel='noopener noreferrer'
              aria-label={`Open ${fg.fileName}.json`}
            >
              <OpenInNew fontSize='small' />
            </IconButton>
          </Tooltip>
        )}
      </Box>
      <FileErrors
        fg={fg}
        feedData={feedData}
        canLocate={canLocate}
        onOpenDetails={onOpenDetails}
        onSeeOnMap={onSeeOnMap}
        onToggleGroup={onToggleGroup}
        linkedGroupKeys={linkedGroupKeys}
        activeErrorPath={activeErrorPath}
      />
    </Card>
  );
}

interface ValidationResultsProps {
  validationResult: ValidationResult | undefined;
  loading: boolean;
  feedData: GbfsFeedData | null;
  onOpenDetails: (t: ErrorTarget) => void;
  onSeeOnMap: (t: ErrorTarget) => void;
}

/**
 * The "Validation results" section: one card per file (errors first), each
 * holding a table of its problems (count, field, problem, data path). A row
 * opens to the records it affects, each with Details and, when the map can
 * place it, See on map. Bilingual feeds get language tabs. Aggregate feeds
 * list their systems instead, and show the files of the open one.
 */
export default function ValidationResults({
  validationResult,
  loading,
  feedData,
  onOpenDetails,
  onSeeOnMap,
}: ValidationResultsProps): ReactElement {
  const allFiles: GbfsFile[] = useMemo(
    () => distinctFiles(validationResult?.summary?.files ?? []),
    [validationResult],
  );
  // The language and the linked error both live in the URL, so a copied
  // link reopens the page on the same view.
  const searchParams = useSearchParams();
  const link = useMemo(() => readErrorLink(searchParams), [searchParams]);
  const { languages, selectedLanguage } = useReportLanguage(validationResult);

  const t = useTranslations('gbfsValidator.aggregate');
  const languageFiles = useMemo(
    () => allFiles.filter((f) => isInLanguage(f, selectedLanguage)),
    [allFiles, selectedLanguage],
  );
  const aggregate = useMemo(
    () => splitBySystem(languageFiles),
    [languageFiles],
  );
  // Like the language, the open system lives in the URL.
  const selectedSystem = searchParams.get('system');
  const files = useMemo(() => {
    let shown = languageFiles;
    if (aggregate != null) {
      if (selectedSystem === SHARED_FILES_ID) shown = aggregate.sharedFiles;
      else {
        shown =
          aggregate.systems.find((s) => s.id === selectedSystem)?.files ?? [];
      }
    }
    return sortFilesByStatus(groupErrorsByFile(shown));
  }, [languageFiles, aggregate, selectedSystem]);

  const resolved = useMemo(
    () => (link != null ? resolveErrorLink(files, link) : null),
    [files, link],
  );

  // Act on the link the page was opened with, once, when the results (and,
  // for a map link, the feed's map data) are ready: open the row, scroll to
  // it, and open the error's details or show it on the map.
  const linkHandledRef = useRef(false);
  const ready = !loading && validationResult != null;
  useEffect(() => {
    if (linkHandledRef.current || !ready) return;
    if (link?.map === true && feedData == null) return;
    linkHandledRef.current = true;
    if (link == null || resolved == null) return;
    const card = document.getElementById(
      `validation-file-${resolved.fileName}`,
    );
    if (resolved.error != null) {
      const target: ErrorTarget = {
        fileName: resolved.fileName,
        fileUrl: resolved.fileUrl,
        error: resolved.error,
      };
      if (link.map === true) {
        onSeeOnMap(target);
        return;
      }
      card
        ?.querySelector(
          `[data-error-path="${CSS.escape(resolved.error.instancePath ?? '#')}"]`,
        )
        ?.scrollIntoView({ block: 'center' });
      onOpenDetails(target);
      return;
    }
    const row =
      resolved.groupKeys.length > 0
        ? card?.querySelector(
            `[data-error-group="${CSS.escape(resolved.groupKeys[0])}"]`,
          )
        : card;
    row?.scrollIntoView({ block: 'start' });
  }, [ready, link, resolved, feedData]);

  const onToggleGroup =
    (fileName: string) =>
    (groupPath: string, open: boolean): void => {
      if (open) {
        replaceErrorLink({ file: fileName, group: groupPath });
      } else if (
        link?.file === fileName &&
        link.group === groupPath.replace(/^#/, '')
      ) {
        replaceErrorLink(null);
      }
    };

  const cleanFileCount = files.filter(
    (f) => fileStatus(f) === 'success',
  ).length;

  const canLocate = (fileName: string, error: FileError): boolean =>
    feedData != null &&
    getErrorLocation(error.instancePath ?? '', fileName, feedData) != null;

  const fileCards = files.map((fg, i) => (
    <FileCard
      // Some feeds list a file twice under different URLs (e.g. a
      // gbfs.json per language), so the name alone isn't unique.
      key={`${fg.fileName}-${i}`}
      domId={
        files.findIndex((f) => f.fileName === fg.fileName) === i
          ? `validation-file-${fg.fileName}`
          : `validation-file-${fg.fileName}-${i}`
      }
      showUrl={files.filter((f) => f.fileName === fg.fileName).length > 1}
      fg={fg}
      feedData={feedData}
      canLocate={canLocate}
      onOpenDetails={onOpenDetails}
      onSeeOnMap={onSeeOnMap}
      onToggleGroup={onToggleGroup(fg.fileName)}
      linkedGroupKeys={
        resolved?.fileName === fg.fileName ? resolved.groupKeys : []
      }
      activeErrorPath={link?.file === fg.fileName ? link.error : undefined}
    />
  ));

  return (
    <SectionContainer sx={{ mt: 4 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1,
          mb: 2,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant='sectionTitle' sx={{ mb: 0 }}>
            Validation results
          </Typography>
          {loading ? (
            <Skeleton variant='text' width={200} />
          ) : (
            validationResult != null && (
              <Typography
                variant='body2'
                color='text.secondary'
                data-testid='files-without-errors'
              >
                {aggregate != null
                  ? t('systemCount', { count: aggregate.systems.length })
                  : `${cleanFileCount} of ${files.length} files have no errors`}
              </Typography>
            )
          )}
        </Box>
        {languages.length > 1 && (
          <Box
            sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}
          >
            <Tooltip title='Language of the feed' placement='top'>
              <LanguageIcon
                aria-label='Language of the feed'
                sx={{ color: 'text.secondary' }}
              />
            </Tooltip>
            <Tabs
              value={selectedLanguage}
              onChange={(_, v: string) => {
                // A linked error belongs to the other language's files.
                replaceErrorLink(null, v);
              }}
              variant='scrollable'
              sx={{
                minHeight: 40,
                '& .MuiTab-root': {
                  minHeight: 40,
                  textTransform: 'capitalize',
                },
              }}
            >
              {languages.map((lng) => (
                <Tab key={lng} value={lng} label={langCodeToName(lng)} />
              ))}
            </Tabs>
          </Box>
        )}
      </Box>
      {loading ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {[120, 64, 64, 64].map((h, i) => (
            <Skeleton key={i} variant='rounded' height={h} />
          ))}
        </Box>
      ) : (
        validationResult != null &&
        (aggregate != null ? (
          <SystemList
            aggregate={aggregate}
            selectedId={selectedSystem}
            onSelect={replaceSystem}
          >
            {fileCards}
          </SystemList>
        ) : (
          fileCards
        ))
      )}
    </SectionContainer>
  );
}
