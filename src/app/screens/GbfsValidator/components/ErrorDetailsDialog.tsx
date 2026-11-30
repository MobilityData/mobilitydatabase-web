'use client';

// The details of one validation error. The header is the data path, and each
// step of it is a stop the code can zoom out to (the field's record, the list
// it sits in, the whole file). The code is the body: the offending line is
// marked, and what is expected is written in right under it. The technical
// details (rule, data path, schema path) sit below, ready to copy.

import {
  ChevronRight,
  Close,
  ExpandLess,
  ExpandMore,
  Map as MapIcon,
  OpenInNew,
  Share,
  Update,
} from '@mui/icons-material';
import {
  Box,
  Button,
  ButtonBase,
  Collapse,
  Dialog,
  IconButton,
  Link,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { type ReactElement, type ReactNode, useMemo, useState } from 'react';
import { getPointerSegments, resolveJsonPointer } from '../errorDetailsUtils';
import type { FileError } from '../errorGrouping';
import { cleanMessage } from '../errorLabel';
import { AllowedValues } from './errorDetails/AllowedValues';
import { specLink } from './errorDetails/specLink';
import { CodeStatus, CopyButton } from './errorDetails/CodeStatus';
import { CodeView, MONO, snippetBounds, tint } from './errorDetails/CodeView';
import {
  formatJsonLines,
  recordPointer,
  targetRange,
} from './errorDetails/jsonLines';
import { type ErrorTarget, useErrorView } from './errorDetails/useErrorView';

const TITLE_ID = 'gbfs-error-details-title';
/** Containers bigger than this collapse to one line when zoomed out. */
const COLLAPSE_OVER = 8;
const MAX_LINES = 60;

const pointerOf = (segs: string[], depth: number): string =>
  depth === 0 ? '' : `/${segs.slice(0, depth).join('/')}`;

const stopSx = {
  px: 0.75,
  py: 0.25,
  borderRadius: '6px',
  color: 'error.main',
  fontWeight: 700,
  borderColor: 'error.main',
} as const;

interface ErrorDetailsDialogProps {
  open: boolean;
  onClose: () => void;
  fileName: string;
  fileUrl?: string;
  error: FileError | null;
  /** The file's JSON schema from the validation result (enum values). */
  schema?: unknown;
  /** The file's GBFS version, for the link to its documentation. */
  specVersion?: string | null;
  /** Shows "See on map" when set: the error's record has a place on the map. */
  onSeeOnMap?: () => void;
  /** Shows "Share": a link that reopens this error's details. */
  onShare?: () => void;
}

const parseFound = (found: string | undefined): string => {
  if (found == null) return '';
  try {
    const v: unknown = JSON.parse(found);
    return typeof v === 'string' ? v : found;
  } catch {
    return found;
  }
};

export function ErrorDetailsDialog({
  open,
  onClose,
  fileName,
  fileUrl,
  error,
  schema,
  specVersion,
  onSeeOnMap,
  onShare,
}: ErrorDetailsDialogProps): ReactElement {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const target = useMemo<ErrorTarget | null>(
    () => (error != null ? { fileName, fileUrl, error, schema } : null),
    [fileName, fileUrl, error, schema],
  );
  const view = useErrorView(target);
  const { facts, json, recordInfo } = view;
  const [detailsOpen, setDetailsOpen] = useState(true);

  // The path, and how far out the code is zoomed along it. The default stop
  // is the record the error belongs to (`/data/stations/12`).
  const pointer = facts?.pointer ?? '';
  const missingKey = facts?.missingKey ?? null;
  const segs = useMemo(() => getPointerSegments(pointer), [pointer]);
  const recordDepth = getPointerSegments(recordPointer(pointer)).length;
  const [zoom, setZoom] = useState<number | null>(null);
  // A missing key's path ends at the object that lacks it, so that object is
  // still a stop; otherwise the last segment is the field itself.
  const maxDepth =
    missingKey != null ? segs.length : Math.max(0, segs.length - 1);
  const depth = Math.min(zoom ?? recordDepth, maxDepth);
  const levelPointer = pointerOf(segs, depth);

  const lines = useMemo(() => {
    if (json == null) return [];
    const value = resolveJsonPointer(json, levelPointer);
    if (value === undefined) return [];
    return formatJsonLines(value, {
      basePointer: levelPointer,
      focus: pointer,
      collapseOver: COLLAPSE_OVER,
      missingKey,
    });
  }, [json, levelPointer, pointer, missingKey]);
  const range = useMemo(
    () => targetRange(lines, pointer, missingKey),
    [lines, pointer, missingKey],
  );
  const bounds = snippetBounds(
    lines.length,
    { start: 0, end: Math.max(0, lines.length - 1) },
    range,
    MAX_LINES,
  );
  const problem = cleanMessage(facts?.problem ?? '');
  // Capitalize the validator's sentence, but never the feed's own value:
  // enum titles lead with the rejected value, quoted (even when empty).
  const found = parseFound(facts?.found);
  const title =
    facts?.keyword === 'enum' && facts.found != null
      ? `${facts.found} is not a valid enum value`
      : problem === ''
        ? 'Validation error'
        : found !== '' && problem.startsWith(found)
          ? problem
          : `${problem.charAt(0).toUpperCase()}${problem.slice(1)}`;
  const errorKey = `${fileName}${error?.instancePath ?? ''}`;

  const hint =
    facts?.allowed != null ? (
      <AllowedValues
        allowed={facts.allowed}
        found={parseFound(facts.found)}
        suggestion={facts.suggestion}
      />
    ) : facts?.expected != null || facts?.suggestion != null ? (
      <>
        {facts.expected != null && (
          <>
            Expected{' '}
            <Box component='b' sx={{ color: 'text.primary' }}>
              {facts.expected}
            </Box>
            {facts.expectedNote != null ? ` (${facts.expectedNote})` : ''}
          </>
        )}
        {facts.suggestion != null && (
          <>
            {facts.expected != null ? ' · try ' : 'Try '}
            <Box
              component='code'
              sx={{ fontFamily: MONO, color: 'success.main', fontWeight: 700 }}
            >
              {facts.suggestion}
            </Box>
          </>
        )}
      </>
    ) : null;

  const docs = specLink(fileName, specVersion);

  const crumbs: ReactNode[] = [`${fileName}.json`, ...segs].map((seg, i) => {
    const isField = missingKey == null && i === segs.length;
    const isLevel = i === depth;
    const label = /^\d+$/.test(seg) ? `[${seg}]` : seg;
    return (
      <Box key={`${i}-${seg}`} sx={{ display: 'inline-flex' }}>
        {i > 0 && (
          <ChevronRight
            sx={{ fontSize: 16, color: 'text.disabled', mx: 0.25 }}
          />
        )}
        {isField ? (
          <Box component='span' sx={{ ...stopSx, border: '1px solid' }}>
            {label}
          </Box>
        ) : (
          <Tooltip
            title={isLevel ? 'Showing this level' : 'Zoom out to here'}
            placement='top'
          >
            <ButtonBase
              onClick={() => {
                setZoom(i);
              }}
              aria-pressed={isLevel}
              sx={{
                fontFamily: 'inherit',
                fontSize: 'inherit',
                px: 0.75,
                py: 0.25,
                borderRadius: '6px',
                color: isLevel ? 'primary.main' : 'text.secondary',
                fontWeight: isLevel ? 700 : 400,
                backgroundColor: isLevel ? 'action.selected' : 'transparent',
                transition: 'background-color 150ms ease-out',
                '@media (hover: hover) and (pointer: fine)': {
                  '&:hover': { backgroundColor: 'action.hover' },
                },
              }}
            >
              {label}
            </ButtonBase>
          </Tooltip>
        )}
      </Box>
    );
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth='md'
      fullWidth
      fullScreen={fullScreen}
      aria-labelledby={TITLE_ID}
      PaperProps={{
        elevation: 0,
        sx: {
          backgroundColor: 'background.default',
          borderRadius: fullScreen ? 0 : '6px',
          border: '1px solid',
          borderColor: 'divider',
        },
      }}
    >
      {/* Header: the path as zoom stops, then the problem and its record */}
      <Box
        sx={{ px: 3, pt: 2.5, display: 'flex', gap: 1, alignItems: 'start' }}
      >
        <Box
          component='nav'
          aria-label='Data path'
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            rowGap: 0.5,
            fontFamily: MONO,
            fontSize: 14,
            '& > div': { alignItems: 'center' },
          }}
        >
          {crumbs}
          {missingKey != null && (
            <Box sx={{ display: 'inline-flex' }}>
              <ChevronRight
                sx={{ fontSize: 16, color: 'text.disabled', mx: 0.25 }}
              />
              <Box component='span' sx={{ ...stopSx, border: '1px dashed' }}>
                {missingKey}
              </Box>
            </Box>
          )}
        </Box>
        <IconButton aria-label='Close' onClick={onClose} size='small'>
          <Close fontSize='small' />
        </IconButton>
      </Box>

      <Box sx={{ px: 3, pt: 1.5 }}>
        <Typography
          id={TITLE_ID}
          component='h2'
          sx={{ fontWeight: 700, fontSize: '1.125rem' }}
        >
          {title}
        </Typography>
        {recordInfo != null && recordInfo.pointer !== '' && (
          <Typography variant='body2' color='text.secondary'>
            {recordInfo.title}
            {recordInfo.name != null ? ` · ${recordInfo.name}` : ''}
          </Typography>
        )}
        {facts?.drift != null && (
          <Box
            role='status'
            sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.75, mt: 1 }}
          >
            <Update sx={{ fontSize: 18, mt: '1px', color: 'warning.main' }} />
            <Typography variant='body2' color='text.secondary'>
              {facts.drift}
            </Typography>
          </Box>
        )}
      </Box>

      {/* Code, with what is expected written in under the line */}
      <Box sx={{ px: 3, pt: 2 }}>
        <CodeStatus view={view} />
        {view.file.status === 'ready' && range != null && (
          <CodeView
            key={levelPointer}
            lines={lines}
            from={bounds.from}
            to={bounds.to}
            target={range}
            lineNumbers={false}
            scrollKey={`${errorKey}|${depth}`}
            maxHeight={fullScreen ? '55vh' : 420}
            header={
              bounds.from > 0 ? (
                <Typography
                  variant='caption'
                  color='text.secondary'
                  sx={{ display: 'block', pl: 2, fontFamily: MONO }}
                >
                  … {bounds.from} lines above
                </Typography>
              ) : undefined
            }
            footer={
              bounds.to < lines.length - 1 ? (
                <Typography
                  variant='caption'
                  color='text.secondary'
                  sx={{ display: 'block', pl: 2, fontFamily: MONO }}
                >
                  … {lines.length - 1 - bounds.to} lines below
                </Typography>
              ) : undefined
            }
            afterTarget={
              hint != null && (
                <Box
                  key={errorKey}
                  role='note'
                  sx={{
                    my: 0.75,
                    ml: 'calc(3px + 12px)',
                    mr: 2,
                    px: 1.5,
                    py: 1,
                    borderRadius: '6px',
                    backgroundColor: 'background.default',
                    border: '1px solid',
                    borderColor: tint(
                      theme.vars.palette.error.mainChannel,
                      0.4,
                    ),
                    fontFamily: theme.typography.fontFamily,
                    whiteSpace: 'normal',
                    transformOrigin: 'top left',
                    animation:
                      'gbfs-note-in 220ms cubic-bezier(0.23, 1, 0.32, 1) 120ms both',
                    '@keyframes gbfs-note-in': {
                      from: {
                        opacity: 0,
                        transform: 'translateY(-4px) scale(0.98)',
                      },
                      to: { opacity: 1, transform: 'none' },
                    },
                    '@media (prefers-reduced-motion: reduce)': {
                      animation: 'gbfs-note-fade 160ms ease-out both',
                      '@keyframes gbfs-note-fade': {
                        from: { opacity: 0 },
                        to: { opacity: 1 },
                      },
                    },
                  }}
                >
                  <Typography
                    component='div'
                    variant='body2'
                    color='text.secondary'
                  >
                    {hint}
                  </Typography>
                  {docs != null && (
                    <Link
                      href={docs.url}
                      target='_blank'
                      rel='noopener noreferrer'
                      variant='caption'
                      underline='hover'
                      data-testid='error-spec-link'
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 0.5,
                        mt: 0.75,
                        fontFamily: theme.typography.fontFamily,
                      }}
                    >
                      {`${docs.version} reference: ${docs.file}`}
                      <OpenInNew sx={{ fontSize: 13 }} />
                    </Link>
                  )}
                </Box>
              )
            }
          />
        )}
      </Box>

      {/* Technical details, open by default */}
      <Box sx={{ px: 3, pt: 1.5 }}>
        <Button
          size='small'
          color='inherit'
          onClick={() => {
            setDetailsOpen((o) => !o);
          }}
          endIcon={detailsOpen ? <ExpandLess /> : <ExpandMore />}
          aria-expanded={detailsOpen}
          sx={{ ml: -1, opacity: 0.8 }}
        >
          Technical details
        </Button>
        <Collapse in={detailsOpen} timeout={200}>
          <Box
            component='dl'
            sx={{
              m: 0,
              mt: 1,
              display: 'grid',
              gridTemplateColumns: 'max-content minmax(0, 1fr) auto',
              columnGap: 2,
              rowGap: 0.5,
              alignItems: 'center',
              '& dt': { color: 'text.secondary', fontSize: 13 },
              '& dd': {
                m: 0,
                fontFamily: MONO,
                fontSize: 12,
                overflowWrap: 'anywhere',
              },
            }}
          >
            {[
              ['Rule', facts?.keyword ?? ''],
              ['Data path', error?.instancePath ?? '#'],
              ['Schema path', facts?.schemaPath ?? ''],
            ]
              .filter(([, value]) => value !== '')
              .map(([label, value]) => (
                <Box key={label} sx={{ display: 'contents' }}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                  <CopyButton
                    value={value}
                    label={`Copy ${label.toLowerCase()}`}
                  />
                </Box>
              ))}
            {/* Without a suggestion note, the spec link lives here. */}
            {hint == null && docs != null && (
              <Box sx={{ display: 'contents' }}>
                <dt>Specification</dt>
                <dd>
                  <Link
                    href={docs.url}
                    target='_blank'
                    rel='noopener noreferrer'
                    underline='hover'
                    data-testid='error-spec-link'
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.5,
                    }}
                  >
                    {`${docs.version} reference: ${docs.file}`}
                    <OpenInNew sx={{ fontSize: 13 }} />
                  </Link>
                </dd>
                <span />
              </Box>
            )}
          </Box>
        </Collapse>
      </Box>

      <Box
        sx={{
          display: 'flex',
          justifyContent: 'flex-end',
          flexWrap: 'wrap',
          gap: 1,
          px: 3,
          py: 2,
          mt: 1,
          borderTop: '1px solid',
          borderColor: 'divider',
        }}
      >
        {fileUrl != null && fileUrl !== '' && (
          <Button
            variant='text'
            endIcon={<OpenInNew />}
            href={fileUrl}
            target='_blank'
            rel='noopener noreferrer'
          >
            Open {fileName}.json
          </Button>
        )}
        {onShare != null && (
          <Button
            variant='text'
            startIcon={<Share />}
            aria-haspopup='dialog'
            onClick={onShare}
            sx={{ mr: 'auto' }}
          >
            Share
          </Button>
        )}
        {onSeeOnMap != null && (
          <Button
            variant='outlined'
            startIcon={<MapIcon />}
            onClick={onSeeOnMap}
          >
            See on map
          </Button>
        )}
        <Button variant='contained' onClick={onClose}>
          Done
        </Button>
      </Box>
    </Dialog>
  );
}

export default ErrorDetailsDialog;
