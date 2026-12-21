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
} from '@mui/material';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { type ReactElement, type ReactNode, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import useSWR from 'swr';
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

  // The probe in flight, cancelled when the key changes or the row closes.
  const controllerRef = useRef<AbortController | null>(null);
  const probeKey = isReportsFeed ? `${scope}|${feedUrl}` : null;
  useEffect(
    () => () => {
      controllerRef.current?.abort();
      controllerRef.current = null;
    },
    [probeKey],
  );

  const { data } = useSWR(
    probeKey != null ? ['gbfs-system-feed', scope, feedUrl] : null,
    async () => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      return await fetchJson(feedUrl, controller.signal);
    },
    { revalidateOnFocus: false, errorRetryCount: 1 },
  );
  if (!isReportsFeed || data?.data == null) return null;
  return (
    <Button
      component={Link}
      href={`/gbfs-validator?AutoDiscoveryUrl=${encodeURIComponent(feedUrl)}`}
      onClick={() => {
        // The system is part of this feed: it gets the same credentials.
        setAuth(feedUrl, auth);
      }}
      variant='contained'
      startIcon={<FactCheckOutlined />}
      sx={{ alignSelf: 'flex-start' }}
    >
      {t('validateSystem')}
    </Button>
  );
}

function StatusIcon({ files }: { files: GbfsFile[] }): ReactElement {
  if (failingFiles(files) > 0) return <ErrorOutline color='error' />;
  if (unloadedFiles(files) > 0) return <WarningAmberOutlined color='warning' />;
  return <CheckCircleOutline color='success' />;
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
  onToggle: (open: boolean) => void;
  children: ReactNode;
}): ReactElement {
  const t = useTranslations('gbfsValidator.aggregate');
  const failing = failingFiles(files);
  const unloaded = unloadedFiles(files);
  return (
    <Accordion
      data-testid={`gbfs-system-${id}`}
      expanded={open}
      onChange={(_, expanded) => {
        onToggle(expanded);
      }}
      disableGutters
      elevation={0}
      // Only the open row has its files rendered: an aggregate feed can list
      // hundreds. No transition, as the files move from row to row at once.
      slotProps={{ transition: { unmountOnExit: true, timeout: 0 } }}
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
      <AccordionDetails
        sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}
      >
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
  const toggle =
    (id: string) =>
    (open: boolean): void => {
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
