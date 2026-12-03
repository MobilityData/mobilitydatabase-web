'use client';

// The feed map as its own page (/gbfs-validator/map?AutoDiscoveryUrl=…):
// the map fills the window, filters open, with a close button back to the
// report. Unlike the browser's full screen, dialogs (error details),
// tooltips and Escape all keep working, and the view has its own URL.

import { Box, Skeleton } from '@mui/material';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import {
  type ReactElement,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useRouter } from '../../../i18n/navigation';
import type {
  GbfsMapHandle,
  MapErrorDetails,
} from '../../components/GbfsMap/GbfsVisualizationMap';
import { useGbfsAuth } from '../../context/GbfsAuthProvider';
import { validateStart } from '../../store/gbfs-validator-reducer';
import {
  selectGbfsValidationLoading,
  selectGbfsValidationParams,
  selectGbfsValidationResult,
} from '../../store/gbfs-validator-selectors';
import { ErrorDetailsDialog } from './components/ErrorDetailsDialog';
import type { FileError } from './errorGrouping';
import { matchesErrorLink, readErrorLink } from './errorLink';
import { takeOpenedFromReport } from './expandedMapNav';
import { useGbfsFeedData } from './hooks/useGbfsFeedData';
import { getErrorLocation } from './mapErrorOverlay';
import { isInLanguage, useReportLanguage } from './reportLanguage';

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

// Let a freshly loaded map fit the feed before flying to a linked error.
const MAP_SETTLE_MS = 900;

interface Details {
  fileName: string;
  fileUrl?: string;
  error: FileError;
}

export default function ExpandedMapView(): ReactElement {
  const router = useRouter();
  const dispatch = useDispatch();
  const searchParams = useSearchParams();
  const feedUrl = searchParams.get('AutoDiscoveryUrl');
  const { auth } = useGbfsAuth();
  const validationResult = useSelector(selectGbfsValidationResult);
  // The report's language: the map draws its files, and a linked error is
  // looked up in them.
  const { selectedLanguage } = useReportLanguage(validationResult);
  const validationParams = useSelector(selectGbfsValidationParams);
  const validating = useSelector(selectGbfsValidationLoading);
  const {
    feedData,
    loading: mapLoading,
    error: mapError,
    refresh,
  } = useGbfsFeedData(feedUrl, selectedLanguage);

  // Reuse the report's validation when it is for this feed.
  const sameFeed = validationParams?.feedUrl === feedUrl;
  useEffect(() => {
    if (feedUrl == null || feedUrl === '') {
      router.push('/gbfs-validator');
      return;
    }
    if (!sameFeed || (validationResult == null && !validating)) {
      dispatch(validateStart({ feedUrl, auth }));
    }
  }, [feedUrl]);

  // Back to the report: through history when we came from it.
  const openedFromReport = useRef(takeOpenedFromReport());
  const close = useCallback((): void => {
    if (openedFromReport.current) {
      router.back();
      return;
    }
    const params = new URLSearchParams(window.location.search);
    params.delete('map');
    router.push(`/gbfs-validator?${params.toString()}`);
  }, [router]);

  const [details, setDetails] = useState<Details | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Escape leaves the expanded map, unless a dialog is open (it closes first).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('.MuiDialog-root') != null) return;
      close();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [close]);

  // A link with an error in it (from "See on map") opens on that error.
  const handleRef = useRef<GbfsMapHandle | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const setHandle = useCallback((h: GbfsMapHandle | null): void => {
    handleRef.current = h;
    setMapReady(h != null);
  }, []);
  const flownRef = useRef(false);
  useEffect(() => {
    if (flownRef.current || !mapReady || feedData == null) return;
    const link = readErrorLink(searchParams);
    if (link?.error == null || validationResult == null) return;
    const file = validationResult.summary?.files?.find(
      (f) => f.name === link.file && isInLanguage(f, selectedLanguage),
    );
    const error = file?.errors?.find((e) => matchesErrorLink(e, link));
    if (file == null || error == null) return;
    const loc = getErrorLocation(error.instancePath ?? '', link.file, feedData);
    if (loc == null) return;
    flownRef.current = true;
    const id = window.setTimeout(() => {
      handleRef.current?.flyToError(loc.lat, loc.lon, {
        keyword: error.keyword ?? '',
        message: error.message ?? '',
        instancePath: error.instancePath ?? '',
        fileName: link.file,
        fileUrl: file.url,
      });
    }, MAP_SETTLE_MS);
    return () => {
      window.clearTimeout(id);
    };
  }, [mapReady, feedData, validationResult, selectedLanguage]);

  const files = validationResult?.summary?.files;
  const detailsFile = files?.find(
    (f) => f.name === details?.fileName && isInLanguage(f, selectedLanguage),
  );
  const detailsLocation =
    details != null && feedData != null
      ? getErrorLocation(
          details.error.instancePath ?? '',
          details.fileName,
          feedData,
        )
      : null;

  return (
    <Box
      component='main'
      sx={{
        // Over the site header: the map is the whole page.
        position: 'fixed',
        inset: 0,
        zIndex: (theme) => theme.zIndex.appBar + 1,
        backgroundColor: 'background.default',
        p: { xs: 1, md: 3 },
      }}
    >
      <Box sx={{ height: '100%', borderRadius: '6px', overflow: 'hidden' }}>
        <GbfsVisualizationMap
          ref={setHandle}
          feedData={feedData}
          loading={mapLoading}
          error={mapError}
          validationResult={validationResult}
          onRefresh={refresh}
          onViewError={(d: MapErrorDetails) => {
            setDetails({
              fileName: d.fileName,
              fileUrl: d.fileUrl,
              error: {
                keyword: d.error.keyword ?? '',
                message: d.error.message ?? '',
                instancePath: d.error.instancePath ?? '',
                schemaPath: '',
              },
            });
            setDetailsOpen(true);
          }}
          onCollapse={close}
          defaultFiltersOpen
          feedUrl={feedUrl}
          height='100%'
        />
      </Box>

      <ErrorDetailsDialog
        open={detailsOpen}
        onClose={() => {
          setDetailsOpen(false);
        }}
        fileName={details?.fileName ?? ''}
        fileUrl={details?.fileUrl}
        error={details?.error ?? null}
        schema={detailsFile?.schema}
        specVersion={detailsFile?.version}
        onSeeOnMap={
          details != null && detailsLocation != null
            ? () => {
                setDetailsOpen(false);
                handleRef.current?.flyToError(
                  detailsLocation.lat,
                  detailsLocation.lon,
                  {
                    keyword: details.error.keyword ?? '',
                    message: details.error.message ?? '',
                    instancePath: details.error.instancePath ?? '',
                    fileName: details.fileName,
                    fileUrl: details.fileUrl,
                  },
                );
              }
            : undefined
        }
      />
    </Box>
  );
}
