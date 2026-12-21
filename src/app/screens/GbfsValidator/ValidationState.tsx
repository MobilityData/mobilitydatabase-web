'use client';

import {
  AccountTreeOutlined,
  CheckCircle,
  ChevronLeft,
  Close,
  OpenInFull,
  Map as MapIcon,
  OpenInNew,
  Refresh,
  ReportOutlined,
  Search,
  Share,
  WarningAmberOutlined,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Chip,
  Collapse,
  Container,
  Dialog,
  IconButton,
  LinearProgress,
  Skeleton,
  Tooltip,
  Typography,
} from '@mui/material';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import {
  type ReactElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useRouter } from '../../../i18n/navigation';
import type {
  GbfsMapHandle,
  MapErrorDetails,
} from '../../components/GbfsMap/GbfsVisualizationMap';
import SectionContainer from '../../components/SectionContainer';
import { useGbfsAuth } from '../../context/GbfsAuthProvider';
import { validateStart } from '../../store/gbfs-validator-reducer';
import {
  selectGbfsValidationError,
  selectGbfsValidationLoading,
  selectGbfsValidationParams,
  selectGbfsValidationResult,
} from '../../store/gbfs-validator-selectors';
import { splitBySystem } from './aggregateSystems';
import { markOpenedFromReport } from './expandedMapNav';
import { ErrorDetailsDialog } from './components/ErrorDetailsDialog';
import { ShareReportDialog } from './components/ShareReportDialog';
import { GbfsValidateForm } from './GbfsValidateForm';
import { useGbfsFeedData } from './hooks/useGbfsFeedData';
import {
  errorIssueId,
  groupPathOf,
  readErrorLink,
  replaceErrorLink,
} from './errorLink';
import { distinctFiles } from './errorGrouping';
import { getErrorLocation } from './mapErrorOverlay';
import { isInLanguage, useReportLanguage } from './reportLanguage';
import ValidationResults, { type ErrorTarget } from './ValidationResults';
import { ValidationErrorAlert } from './ValidationErrorAlert';
import {
  feedDisplayName,
  summarizeValidation,
  type ValidationSummary,
} from './validationSummary';

const GbfsVisualizationMap = dynamic(
  async () =>
    await import('../../components/GbfsMap/GbfsVisualizationMap').then(
      (mod) => mod.GbfsVisualizationMap,
    ),
  {
    ssr: false,
    loading: () => <Skeleton variant='rectangular' height='100%' />,
  },
);

// A freshly mounted map fits itself to the feed's bounds once its data loads;
// a flyTo issued before that would be overridden, so wait this long first.
const MAP_SETTLE_MS = 900;
// Let the map section start unfolding before scrolling to it.
const MAP_REVEAL_SCROLL_DELAY_MS = 120;

/** Make the address bar point at one error occurrence (see errorLink.ts). */
function linkToError(
  { fileName, error }: Pick<ErrorTarget, 'fileName' | 'error'>,
  map: boolean,
): void {
  const path = error.instancePath ?? '';
  replaceErrorLink({
    file: fileName,
    group: groupPathOf(path),
    error: path,
    issue: errorIssueId(error),
    map,
  });
}

const countLabel = (n: number, noun: string): string =>
  `${n.toLocaleString('en')} ${noun}${n === 1 ? '' : 's'}`;

function StatusChips({
  summary,
  systemCount,
  loading,
}: {
  summary: ValidationSummary;
  /** How many systems an aggregate feed has; undefined for other feeds. */
  systemCount?: number;
  loading: boolean;
}): ReactElement {
  const t = useTranslations('gbfsValidator.aggregate');
  if (loading) {
    return (
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        {[110, 130, 150, 120].map((w) => (
          <Skeleton key={w} variant='rounded' width={w} height={32} />
        ))}
      </Box>
    );
  }
  return (
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
      <Tooltip title='GBFS version of the feed' placement='top'>
        <Chip
          variant='outlined'
          color='primary'
          label={`GBFS ${summary.gbfsVersion}`}
        />
      </Tooltip>
      {systemCount != null && (
        <Tooltip title={t('chipTooltip')} placement='top'>
          <Chip
            variant='outlined'
            color='primary'
            icon={<AccountTreeOutlined />}
            label={t('chip', { count: systemCount })}
            data-testid='aggregate-feed-chip'
          />
        </Tooltip>
      )}
      {summary.isValidFeed ? (
        <Chip color='success' icon={<CheckCircle />} label='Valid feed' />
      ) : (
        <>
          <Tooltip
            title='This feed contains errors and does not fully comply with the GBFS specification.'
            placement='top'
          >
            <Chip
              color='error'
              icon={<ReportOutlined />}
              label='Invalid feed'
            />
          </Tooltip>
          {/* Only system errors (e.g. a file that can't be fetched): no
              zero-count chips. */}
          {summary.numberOfErrors > 0 && (
            <>
              <Chip
                variant='outlined'
                color='error'
                label={countLabel(summary.uniqueErrorCount, 'unique error')}
              />
              <Chip
                variant='outlined'
                color='error'
                label={countLabel(summary.numberOfErrors, 'total error')}
              />
            </>
          )}
          {summary.numberOfSystemErrors > 0 && (
            <Chip
              variant='outlined'
              color='warning'
              icon={<WarningAmberOutlined />}
              label={countLabel(summary.numberOfSystemErrors, 'system error')}
            />
          )}
        </>
      )}
    </Box>
  );
}

export default function ValidationState(): ReactElement {
  const router = useRouter();
  const t = useTranslations('common');
  const searchParams = useSearchParams();
  const dispatch = useDispatch();
  const { auth } = useGbfsAuth();
  const loadingState = useSelector(selectGbfsValidationLoading);
  const validationResult = useSelector(selectGbfsValidationResult);
  // The map loads the report's language, so errors point at its records.
  const { selectedLanguage } = useReportLanguage(validationResult);
  const validationError = useSelector(selectGbfsValidationError);
  const feedUrl = searchParams.get('AutoDiscoveryUrl');
  const [longLoadingState, setLongLoadingState] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // The link is taken when Share is clicked, so it includes the open error.
  const [share, setShare] = useState<{
    url: string;
    what: 'report' | 'error';
  } | null>(null);
  const {
    feedData,
    loading: mapLoading,
    error: mapError,
    refresh: refreshMapData,
  } = useGbfsFeedData(feedUrl, selectedLanguage);

  const hasValidationError = validationError != null && validationError !== '';
  const showSummarySkeleton = loadingState || validationResult == null;
  const files = validationResult?.summary?.files;
  const validatorVersion = validationResult?.summary?.validatorVersion;
  const summary = useMemo(
    () => summarizeValidation(files ?? [], validatorVersion),
    [files, validatorVersion],
  );
  const aggregate = useMemo(
    () =>
      splitBySystem(
        distinctFiles(files ?? []).filter((f) =>
          isInLanguage(f, selectedLanguage),
        ),
      ),
    [files, selectedLanguage],
  );
  // The map draws one system; each system's own report has its map.
  const isAggregate = aggregate != null || feedData?.isAggregate === true;
  const feedName = feedDisplayName(feedData, feedUrl ?? '');
  const operator = feedData?.systemInfo?.operator;

  const triggerDataFetch = (): void => {
    if (feedUrl !== null && feedUrl !== '') {
      dispatch(validateStart({ feedUrl, auth }));
    } else {
      router.push('/gbfs-validator');
    }
  };

  // Validate on arrival, unless this feed (with these credentials) was just
  // validated, e.g. coming back from the expanded map. Re-validate forces it.
  const validationParams = useSelector(selectGbfsValidationParams);
  useEffect(() => {
    const alreadyValidated =
      validationParams?.feedUrl === feedUrl &&
      validationParams?.auth === auth &&
      (validationResult != null || loadingState);
    if (!alreadyValidated) triggerDataFetch();
  }, [dispatch, feedUrl, auth]);

  const expandMap = (): void => {
    markOpenedFromReport();
    router.push(`/gbfs-validator/map${window.location.search}`);
  };

  useEffect(() => {
    if (!loadingState) {
      setLongLoadingState(false);
      return;
    }
    const timer = setTimeout(() => {
      setLongLoadingState(true);
    }, 5000);
    return () => {
      clearTimeout(timer);
    };
  }, [loadingState]);

  // ── Map: mounted on first reveal, then kept ────────────────────────────────

  const mapSectionRef = useRef<HTMLDivElement>(null);
  const mapHandleRef = useRef<GbfsMapHandle | null>(null);
  const mapReadyAtRef = useRef<number | null>(null);
  const pendingFlyRef = useRef<(() => void) | null>(null);
  const timersRef = useRef<number[]>([]);

  const later = (fn: () => void, ms: number): void => {
    timersRef.current.push(window.setTimeout(fn, ms));
  };

  useEffect(
    () => () => {
      timersRef.current.forEach((t) => {
        window.clearTimeout(t);
      });
    },
    [],
  );

  // The map's imperative handle appears once the dynamically imported map has
  // mounted. A "See on map" click that arrived earlier is replayed then.
  const setMapHandle = useCallback((handle: GbfsMapHandle | null): void => {
    mapHandleRef.current = handle;
    mapReadyAtRef.current = handle != null ? Date.now() : null;
    const pending = pendingFlyRef.current;
    if (handle != null && pending != null) {
      pendingFlyRef.current = null;
      timersRef.current.push(window.setTimeout(pending, MAP_SETTLE_MS));
    }
  }, []);

  const openMap = (): void => {
    setMapOpen(true);
    later(() => {
      mapSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, MAP_REVEAL_SCROLL_DELAY_MS);
  };

  const handleSeeOnMap = ({ fileName, fileUrl, error }: ErrorTarget): void => {
    if (feedData == null) return;
    linkToError({ fileName, error }, true);
    const loc = getErrorLocation(error.instancePath ?? '', fileName, feedData);
    if (loc == null) return;
    openMap();
    const fly = (): void => {
      mapHandleRef.current?.flyToError(loc.lat, loc.lon, {
        keyword: error.keyword ?? '',
        message: error.message ?? '',
        instancePath: error.instancePath ?? '',
        fileName,
        fileUrl,
      });
    };
    const readyAt = mapReadyAtRef.current;
    if (mapHandleRef.current == null || readyAt == null) {
      pendingFlyRef.current = fly;
      return;
    }
    later(fly, Math.max(0, readyAt + MAP_SETTLE_MS - Date.now()));
  };

  // One error details dialog, opened from the report or the map popup. The
  // target is kept after closing so the dialog keeps its content while it
  // animates out.
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [details, setDetails] = useState<ErrorTarget | null>(null);
  const openDetails = useCallback((target: ErrorTarget): void => {
    setDetails(target);
    setDetailsOpen(true);
    linkToError(target, false);
  }, []);
  const closeDetails = (): void => {
    setDetailsOpen(false);
    // Back to the row: the link no longer opens the dialog.
    const link = readErrorLink(new URLSearchParams(window.location.search));
    if (link != null) replaceErrorLink({ file: link.file, group: link.group });
  };
  // The file's schema carries the allowed values for enum errors.
  // Systems of an aggregate feed share file names: the URL tells them apart.
  const detailsFile = files?.find(
    (f) =>
      f.name === details?.fileName &&
      (details?.fileUrl == null ||
        details.fileUrl === '' ||
        f.url === details.fileUrl) &&
      isInLanguage(f, selectedLanguage),
  );
  const detailsSchema = detailsFile?.schema;
  const canShowDetailsOnMap =
    details != null &&
    feedData != null &&
    getErrorLocation(
      details.error.instancePath ?? '',
      details.fileName,
      feedData,
    ) != null;
  const handleViewError = useCallback(
    (d: MapErrorDetails): void => {
      openDetails({
        fileName: d.fileName,
        fileUrl: d.fileUrl,
        error: {
          keyword: d.error.keyword ?? '',
          message: d.error.message ?? '',
          instancePath: d.error.instancePath ?? '',
          schemaPath: '',
        },
      });
    },
    [openDetails],
  );

  return (
    <Container component='main' maxWidth='lg' sx={{ pb: 10 }}>
      {longLoadingState && (
        <LinearProgress
          sx={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 1300 }}
        />
      )}

      <SectionContainer>
        {/* Back always leads to the validator's landing page. */}
        <Button
          size='large'
          startIcon={<ChevronLeft />}
          color='inherit'
          onClick={() => {
            router.push('/gbfs-validator');
          }}
        >
          {t('back')}
        </Button>
        <Box sx={{ mt: 2, minWidth: 0 }}>
          {/* The feed's name comes from system_information: wait for it
              rather than flash the URL's host first. */}
          <Typography variant='h1'>
            {feedData == null && mapLoading ? (
              <Skeleton width='40%' />
            ) : (
              feedName
            )}
          </Typography>
          <Typography
            variant='body1'
            color='text.secondary'
            sx={{ mt: 0.5, mb: 2, overflowWrap: 'anywhere' }}
          >
            {operator != null && operator !== '' && operator !== feedName
              ? `${operator} · `
              : ''}
            {feedUrl}
          </Typography>
          {!hasValidationError && (
            <StatusChips
              summary={summary}
              systemCount={aggregate?.systems.length}
              loading={showSummarySkeleton}
            />
          )}
        </Box>

        {hasValidationError && (
          <Box sx={{ mt: 3 }}>
            <ValidationErrorAlert
              validationError={validationError}
              triggerDataFetch={triggerDataFetch}
            />
          </Box>
        )}

        <Box
          sx={{
            mt: 3,
            pt: 3,
            borderTop: '1px solid',
            borderColor: 'divider',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 1.5,
            alignItems: 'center',
          }}
        >
          {!hasValidationError && !isAggregate && (
            <Button
              variant={mapOpen ? 'outlined' : 'contained'}
              startIcon={mapOpen ? <Close /> : <MapIcon />}
              aria-expanded={mapOpen}
              onClick={() => {
                if (mapOpen) {
                  setMapOpen(false);
                  const link = readErrorLink(
                    new URLSearchParams(window.location.search),
                  );
                  if (link?.map === true)
                    replaceErrorLink({ ...link, map: false });
                } else openMap();
              }}
            >
              {mapOpen ? 'Hide map' : 'Visualize Validation on Map'}
            </Button>
          )}
          {/* A failed validation has its own Retry in the notice above. */}
          {!hasValidationError && (
            <Button
              variant='outlined'
              startIcon={<Refresh />}
              onClick={triggerDataFetch}
              disabled={loadingState}
            >
              Re-validate
            </Button>
          )}
          <Button
            variant='text'
            startIcon={<Search />}
            aria-haspopup='dialog'
            onClick={() => {
              setSearchOpen(true);
            }}
          >
            Validate another feed
          </Button>
          {feedUrl != null && feedUrl !== '' && (
            <Button
              variant='text'
              endIcon={<OpenInNew />}
              href={feedUrl}
              target='_blank'
              rel='noopener noreferrer'
            >
              gbfs.json
            </Button>
          )}
          {!hasValidationError && (
            <Button
              variant='text'
              startIcon={<Share />}
              aria-haspopup='dialog'
              onClick={() => {
                setShare({ url: window.location.href, what: 'report' });
              }}
              sx={{ ml: 'auto' }}
            >
              Share
            </Button>
          )}
        </Box>
      </SectionContainer>

      <Collapse in={mapOpen && !isAggregate} timeout={320} mountOnEnter>
        <Box ref={mapSectionRef} sx={{ pt: 4, scrollMarginTop: 8 }} />
        {/* The map runs to the section's edges, under its heading. */}
        <SectionContainer sx={{ pb: 0, overflow: 'hidden' }}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 2,
              flexWrap: 'wrap',
              mb: 2,
            }}
          >
            <Typography variant='sectionTitle' sx={{ mb: 0 }}>
              Feed map
            </Typography>
            <Button
              variant='outlined'
              startIcon={<OpenInFull />}
              onClick={expandMap}
            >
              Expand map
            </Button>
          </Box>
          <Box
            sx={{
              height: { xs: 420, md: 560 },
              mx: { xs: -2, sm: -3 },
            }}
          >
            <GbfsVisualizationMap
              ref={setMapHandle}
              feedData={feedData}
              loading={mapLoading}
              error={mapError}
              validationResult={validationResult}
              onRefresh={refreshMapData}
              onViewError={handleViewError}
              feedUrl={feedUrl}
              height='100%'
              onExpand={expandMap}
              square
            />
          </Box>
        </SectionContainer>
      </Collapse>

      {!hasValidationError && (
        <ValidationResults
          validationResult={validationResult}
          loading={loadingState}
          feedData={feedData}
          onOpenDetails={openDetails}
          onSeeOnMap={handleSeeOnMap}
        />
      )}

      {/* The landing page's form, so another feed starts the same way. */}
      <Dialog
        open={searchOpen}
        onClose={() => {
          setSearchOpen(false);
        }}
        fullWidth
        maxWidth='md'
        aria-labelledby='validate-another-feed-title'
      >
        <Box sx={{ position: 'relative', px: { xs: 2, sm: 4 }, py: 4 }}>
          <IconButton
            aria-label='Close'
            onClick={() => {
              setSearchOpen(false);
            }}
            sx={{ position: 'absolute', top: 8, right: 8 }}
          >
            <Close />
          </IconButton>
          <Box sx={{ textAlign: 'center', mb: 3 }}>
            <Box
              component='img'
              src='/assets/gbfs.svg'
              alt=''
              sx={{ height: 40, mb: 1.5 }}
            />
            <Typography
              id='validate-another-feed-title'
              variant='h5'
              component='h2'
              sx={{ fontWeight: 700 }}
            >
              Validate another feed
            </Typography>
          </Box>
          <GbfsValidateForm
            onNavigate={() => {
              setSearchOpen(false);
            }}
          />
        </Box>
      </Dialog>

      <ErrorDetailsDialog
        open={detailsOpen}
        onClose={closeDetails}
        fileName={details?.fileName ?? ''}
        fileUrl={details?.fileUrl}
        error={details?.error ?? null}
        schema={detailsSchema}
        specVersion={detailsFile?.version}
        onShare={() => {
          // Opening the details put this error in the address bar.
          setShare({ url: window.location.href, what: 'error' });
        }}
        onSeeOnMap={
          canShowDetailsOnMap && details != null
            ? () => {
                // Keep the link on the error (with map=1), unlike Done.
                setDetailsOpen(false);
                handleSeeOnMap(details);
              }
            : undefined
        }
      />

      <ShareReportDialog
        open={share != null}
        onClose={() => {
          setShare(null);
        }}
        url={share?.url ?? ''}
        what={share?.what ?? 'report'}
        requiresAuth={auth != null}
      />

      {/* Footnote, like the feed detail page's */}
      {validatorVersion != null && validatorVersion !== '' && (
        <Box
          sx={{
            mt: 4,
            pt: 2,
            borderTop: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Typography
            data-testid='validator-version'
            variant='caption'
            color='text.secondary'
            component='div'
          >
            {`Validated with GBFS Validator v${validatorVersion}`}
          </Typography>
        </Box>
      )}
    </Container>
  );
}
