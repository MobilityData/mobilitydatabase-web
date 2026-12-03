'use client';

import {
  useState,
  useMemo,
  useEffect,
  useRef,
  memo,
  type ReactElement,
  Fragment,
} from 'react';
import {
  Box,
  Typography,
  Chip,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Collapse,
  LinearProgress,
  Paper,
  Tooltip,
  Link as MuiLink,
  Divider,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import DatasetIcon from '@mui/icons-material/Dataset';
import FilterAltIcon from '@mui/icons-material/FilterAlt';
import AddIcon from '@mui/icons-material/Add';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import type { Feature, GtfsFeatureTrackerProps, GtfsFieldMeta } from './types';
import {
  getStatusText,
  getStatusIcon,
  computeCategoryProgress,
  formatDate,
  tokenizeDetail,
} from './GtfsFeatureTracker.helpers';
import ConsumerLogo from './ConsumerLogo';
import {
  collectConsumerTypes,
  recentAdoptionKey,
  RECENT_ADOPTION_WINDOW_MONTHS,
} from '../lib/trackerSheet';
import { toFeatureAnchor } from '../../../utils/featureAnchor';

const CONTRIBUTE_URL = 'https://forms.gle/W3iJGgoaPDYLypZ38';

// ── FeatureDetail ─────────────────────────────────────────────────────────────
// Extracted as a memo component (rerender-memo) so each cell only re-renders
// when its own text or the field metadata changes

const FeatureDetail = memo(function FeatureDetail({
  text,
  fieldMeta,
}: {
  text: string;
  fieldMeta: Map<string, GtfsFieldMeta>;
}): ReactElement {
  const segments = tokenizeDetail(text, fieldMeta);
  return (
    <Typography
      variant='caption'
      component='span'
      sx={{
        color: 'text.secondary',
        fontStyle: 'italic',
        lineHeight: 1.6,
      }}
    >
      {segments.map((seg, i) => {
        if (seg.type === 'mdlink')
          return (
            <MuiLink
              key={i}
              href={seg.url}
              target='_blank'
              rel='noopener noreferrer'
              underline='hover'
              sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.3 }}
            >
              {seg.label}
              <OpenInNewIcon sx={{ fontSize: 'inherit' }} />
            </MuiLink>
          );
        if (seg.type === 'url')
          return (
            <MuiLink
              key={i}
              href={seg.value}
              target='_blank'
              rel='noopener noreferrer'
              underline='hover'
              sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.3 }}
            >
              Learn more
              <OpenInNewIcon fontSize='inherit' />
            </MuiLink>
          );
        if (seg.type === 'file')
          return (
            <Box
              key={i}
              component='code'
              sx={{
                fontFamily: 'monospace',
                fontSize: '0.73rem',
                fontStyle: 'normal',
                color: 'info.main',
                bgcolor: 'action.hover',
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: '3px',
                px: '4px',
                verticalAlign: 'middle',
              }}
            >
              {seg.value}
            </Box>
          );
        if (seg.type === 'field') {
          const meta = fieldMeta.get(seg.value);
          const chip = (
            <Box
              component='code'
              sx={{
                fontFamily: 'monospace',
                fontSize: '0.73rem',
                fontStyle: 'normal',
                color: 'text.secondary',
                bgcolor: 'background.default',
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: '3px',
                px: '2px',
                verticalAlign: 'middle',
                ...(meta?.description !== undefined && meta.description !== ''
                  ? { cursor: 'help', textDecoration: 'underline dotted' }
                  : null),
              }}
            >
              {seg.value}
            </Box>
          );

          if (meta === undefined || meta.description === '') {
            return <Fragment key={i}>{chip}</Fragment>;
          }

          return (
            <Tooltip
              key={i}
              arrow
              placement='top'
              title={
                <Box>
                  <Typography variant='caption' fontWeight={700} component='p'>
                    {meta.name}
                    {meta.fileName !== '' ? ` \u00b7 ${meta.fileName}` : ''}
                  </Typography>
                  {meta.presence !== '' ? (
                    <Typography variant='caption' component='p'>
                      {meta.presence}
                    </Typography>
                  ) : null}
                  <Typography variant='caption' component='p'>
                    {meta.description}
                  </Typography>
                </Box>
              }
            >
              {chip}
            </Tooltip>
          );
        }
        return <Fragment key={i}>{seg.value}</Fragment>;
      })}
    </Typography>
  );
});

// ── Main component ────────────────────────────────────────────────────────────

export default function GtfsFeatureTracker({
  features,
  consumers,
  fields,
  recentAdoptions,
}: GtfsFeatureTrackerProps): ReactElement {
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [highlightedFeatureAnchor, setHighlightedFeatureAnchor] = useState<
    string | null
  >(null);
  const [expandedCategories, setExpandedCategories] = useState<
    Record<string, boolean>
  >({});
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const fieldMeta = useMemo(
    () => new Map(fields.map((field) => [field.name, field])),
    [fields],
  );

  // Consumer categories are whatever the sheet declares, so a new category
  // ("Arrival prediction app", "GIS & Professional Tool", ...) shows up as a
  // filter chip on its own.
  const consumerTypes = useMemo(
    () => collectConsumerTypes(consumers),
    [consumers],
  );

  const recentAdoptionDates = useMemo(
    () =>
      new Map(
        recentAdoptions.map((adoption) => [
          recentAdoptionKey(adoption.consumerId, adoption.featureName),
          adoption.date,
        ]),
      ),
    [recentAdoptions],
  );

  const filteredConsumers = useMemo(() => {
    if (selectedType === null) return consumers;
    const matching = consumers.filter((c) => c.type === selectedType);
    return matching.length > 0 ? matching : consumers;
  }, [consumers, selectedType]);

  // Combined into one loop (js-combine-iterations): avoids iterating `features` twice
  const { categories, featuresByCategory } = useMemo(() => {
    const cats: string[] = [];
    const map: Record<string, Feature[]> = {};
    for (const f of features) {
      if (map[f.category] === undefined) {
        cats.push(f.category);
        map[f.category] = [];
      }
      map[f.category].push(f);
    }
    return { categories: cats, featuresByCategory: map };
  }, [features]);

  const toggleCategory = (category: string): void => {
    setExpandedCategories((prev) => ({
      ...prev,
      [category]: !(prev[category] ?? true),
    }));
  };

  const isCategoryExpanded = (category: string): boolean => {
    return expandedCategories[category] ?? true;
  };

  useEffect(function highlightRowFromAnchor() {
    const clearHighlightTimeout = (): void => {
      if (highlightTimeoutRef.current != null) {
        clearTimeout(highlightTimeoutRef.current);
        highlightTimeoutRef.current = null;
      }
    };

    const revealFromHash = (): void => {
      const hash = window.location.hash;
      if (hash === '') return;

      const anchor = decodeURIComponent(hash.replace(/^#/, ''));
      if (anchor === '') return;

      const targetElement = document.getElementById(anchor);
      if (targetElement == null) return;

      setHighlightedFeatureAnchor(anchor);
      targetElement.scrollIntoView({ behavior: 'smooth', block: 'center' });

      clearHighlightTimeout();
      highlightTimeoutRef.current = setTimeout(() => {
        setHighlightedFeatureAnchor((prev) => (prev === anchor ? null : prev));
      }, 2800);
    };

    revealFromHash();
    window.addEventListener('hashchange', revealFromHash);

    return () => {
      clearHighlightTimeout();
      window.removeEventListener('hashchange', revealFromHash);
    };
  }, []);

  return (
    <Box
      sx={(theme) => ({
        maxWidth: theme.breakpoints.values.xl,
        mx: 'auto',
      })}
    >
      <Typography
        variant='h1'
        sx={(theme) => ({
          maxWidth: theme.breakpoints.values.xl,
          mx: 3,
          mb: 3,
        })}
      >
        GTFS Features Adoption Tracker
      </Typography>
      <Box
        sx={{
          mx: 3,
          bgcolor: 'background.paper',
          borderRadius: 3,
          p: 3,
        }}
      >
        <Typography variant='h5' sx={{ mb: 2, opacity: 0.7 }}>
          Consumers
        </Typography>
        {/* Consumer Legend */}
        <Box
          sx={{
            display: 'flex',
            gap: { xs: 2, md: 4 },
            mb: 2,
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          {filteredConsumers.map((consumer) => {
            return (
              <Box
                key={consumer.id}
                sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
              >
                <ConsumerLogo
                  name={consumer.name}
                  src={consumer.logoUrl}
                  size={28}
                />
                <Typography
                  variant='body1'
                  fontWeight={700}
                  fontSize={'1.25rem'}
                >
                  {consumer.name}
                </Typography>
              </Box>
            );
          })}
        </Box>
        <Box
          sx={{
            display: 'flex',
            gap: 1,
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <FilterAltIcon sx={{ verticalAlign: 'middle' }} />
          {consumerTypes.map((type) => (
            <Chip
              key={type}
              size='small'
              label={type}
              color={selectedType === type ? 'primary' : 'default'}
              variant={selectedType === type ? 'filled' : 'outlined'}
              onClick={() => {
                setSelectedType(selectedType === type ? null : type);
              }}
            />
          ))}
        </Box>
        {recentAdoptions.length > 0 ? (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              mt: 1.5,
              color: 'text.secondary',
            }}
          >
            <AutoAwesomeIcon sx={{ fontSize: 13, color: 'success.main' }} />
            <Typography variant='caption'>
              {`"Recently adopted" marks support added in the last ${RECENT_ADOPTION_WINDOW_MONTHS} months.`}
            </Typography>
          </Box>
        ) : null}
        <Divider sx={{ my: 3 }} />
        <Box
          sx={{ display: 'flex', gap: 2, mb: 3, alignItems: 'center', mt: 3 }}
        >
          <Button
            variant='contained'
            size='small'
            href={CONTRIBUTE_URL}
            target='_blank'
            rel='noopener noreferrer'
            endIcon={<AddIcon></AddIcon>}
          >
            Add Consumer
          </Button>
          <Button
            variant='outlined'
            size='small'
            href='https://gtfs.org'
            target='_blank'
            rel='noopener noreferrer'
            endIcon={<OpenInNewIcon />}
          >
            gtfs.org
          </Button>
        </Box>

        {/* Category Sections */}
        {categories.map((category) => {
          const categoryFeatures = featuresByCategory[category] ?? [];
          const progress = computeCategoryProgress(
            categoryFeatures,
            filteredConsumers,
          );
          const expanded = isCategoryExpanded(category);

          return (
            <Paper
              key={category}
              elevation={1}
              sx={{ mb: 3, overflow: 'hidden', borderRadius: '6px' }}
            >
              {/* Category Header */}
              <Box
                onClick={() => {
                  toggleCategory(category);
                }}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 2,
                  cursor: 'pointer',
                  backgroundColor: 'background.default',

                  px: 3,
                  py: 1.5,
                  userSelect: 'none',
                }}
              >
                <IconButton size='small' sx={{ color: 'inherit', p: 0 }}>
                  {expanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                </IconButton>
                <Typography variant='h6' fontWeight={600}>
                  {category}
                </Typography>
                <Chip
                  label={`${categoryFeatures.length} feature${categoryFeatures.length !== 1 ? 's' : ''}`}
                  size='small'
                  sx={(theme) => ({
                    bgcolor: `rgba(${theme.vars.palette.common.onBackgroundChannel} / 0.1)`,
                  })}
                />
                <Box sx={{ flexGrow: 1 }} />
                <Tooltip
                  placement='top'
                  title='Adoption of this category across selected consumers'
                  arrow
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      minWidth: 200,
                    }}
                  >
                    <LinearProgress
                      variant='determinate'
                      value={progress}
                      color={'primary'}
                      sx={{
                        flexGrow: 1,
                        height: 8,
                        borderRadius: 4,
                      }}
                    />
                    <Typography variant='body2' fontWeight={600}>
                      {progress}%
                    </Typography>
                  </Box>
                </Tooltip>
              </Box>

              {/* Feature Table */}
              <Collapse in={expanded}>
                <TableContainer sx={{ overflowX: 'auto' }}>
                  <Table size='small'>
                    <TableHead>
                      <TableRow
                        sx={{
                          bgcolor: 'background.default',
                          borderTop: '1px solid',
                          borderColor: 'divider',
                        }}
                      >
                        <TableCell
                          sx={{
                            fontWeight: 600,
                            color: 'text.secondary',
                            fontSize: 12,
                            textTransform: 'uppercase',
                            letterSpacing: 0.5,
                            minWidth: 210,
                            position: 'sticky',
                            left: 0,
                            zIndex: 10,
                            bgcolor: 'background.default',
                          }}
                        >
                          Feature
                        </TableCell>
                        {filteredConsumers.map((consumer) => {
                          return (
                            <TableCell
                              key={consumer.id}
                              sx={{
                                minWidth: '150px',
                                width:
                                  'calc(100% / ' +
                                  filteredConsumers.length +
                                  ')',
                              }}
                            >
                              <Box
                                sx={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 0.25,
                                }}
                              >
                                <Box
                                  sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 1,
                                  }}
                                >
                                  <ConsumerLogo
                                    name={consumer.name}
                                    src={consumer.logoUrl}
                                    size={32}
                                  />
                                  <Typography variant='body2' fontWeight={600}>
                                    {consumer.name}
                                  </Typography>
                                </Box>
                                {consumer.lastUpdate != null ? (
                                  <Typography
                                    variant='caption'
                                    color='text.secondary'
                                  >
                                    {`Updated ${formatDate(consumer.lastUpdate)}`}
                                  </Typography>
                                ) : null}
                              </Box>
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {categoryFeatures.map((feature) => {
                        const featureAnchor = toFeatureAnchor(feature.name);
                        const isHighlighted =
                          highlightedFeatureAnchor === featureAnchor;

                        return (
                          <TableRow
                            key={feature.name}
                            id={featureAnchor}
                            sx={(theme) => ({
                              borderBottom: '1px solid',
                              borderColor: 'divider',
                              height: 72,
                              ...(isHighlighted
                                ? {
                                    animation:
                                      'feature-row-highlight 2.8s cubic-bezier(0.22, 1, 0.36, 1) 1',
                                    '@keyframes feature-row-highlight': {
                                      '0%': {
                                        backgroundColor: `rgba(${theme.vars.palette.warning.mainChannel} / 0.36)`,
                                      },
                                      '100%': {
                                        backgroundColor: 'transparent',
                                      },
                                    },
                                  }
                                : null),
                              '&:hover .feature-links': {
                                opacity: 1,
                              },
                            })}
                          >
                            <TableCell
                              sx={(theme) => ({
                                position: 'sticky',
                                left: 0,
                                zIndex: 10,
                                bgcolor: isHighlighted
                                  ? `rgba(${theme.vars.palette.warning.mainChannel} / 0.20)`
                                  : 'background.default',
                                verticalAlign: 'middle',
                                minWidth: 210,
                              })}
                            >
                              <Box
                                sx={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 1,
                                }}
                              >
                                <Typography
                                  variant='body2'
                                  fontWeight={600}
                                  sx={{ maxWidth: '125px' }}
                                >
                                  {feature.name}
                                </Typography>
                                <Box
                                  className='feature-links'
                                  sx={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'flex-start',
                                    flexShrink: 0,
                                    gap: 0,
                                    opacity: 0,
                                    transition: 'opacity 0.15s',
                                  }}
                                >
                                  {feature.documentationUrl != null ? (
                                    <Button
                                      component='a'
                                      href={feature.documentationUrl}
                                      target='_blank'
                                      rel='noopener noreferrer'
                                      variant='text'
                                      size='small'
                                      startIcon={
                                        <MenuBookIcon sx={{ fontSize: 13 }} />
                                      }
                                      sx={{
                                        color: 'text.secondary',
                                        minWidth: 0,
                                        px: 0.5,
                                      }}
                                    >
                                      Docs
                                    </Button>
                                  ) : null}
                                  {feature.category.toLowerCase() !==
                                    'base' && (
                                    <Button
                                      component='a'
                                      href={`/feeds?features=${encodeURIComponent(feature.name)}`}
                                      target='_blank'
                                      rel='noopener noreferrer'
                                      variant='text'
                                      size='small'
                                      startIcon={
                                        <DatasetIcon sx={{ fontSize: 13 }} />
                                      }
                                      sx={{
                                        color: 'text.secondary',
                                        minWidth: 0,
                                        px: 0.5,
                                      }}
                                    >
                                      Feeds
                                    </Button>
                                  )}
                                </Box>
                              </Box>
                            </TableCell>
                            {filteredConsumers.map((consumer) => {
                              const support = feature.support[consumer.id] ?? {
                                rawStatus: '',
                                details: '',
                              };
                              const statusText = getStatusText(
                                support.rawStatus,
                              );
                              const adoptedOn = recentAdoptionDates.get(
                                recentAdoptionKey(consumer.id, feature.name),
                              );
                              return (
                                <TableCell
                                  key={consumer.id}
                                  sx={(theme) => ({
                                    verticalAlign: 'middle',
                                    backgroundColor: isHighlighted
                                      ? `rgba(${theme.vars.palette.warning.mainChannel} / 0.14)`
                                      : 'background.default',
                                  })}
                                >
                                  <Box
                                    sx={{
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 0.5,
                                    }}
                                  >
                                    <Box
                                      sx={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 0.5,
                                      }}
                                    >
                                      {getStatusIcon(support.rawStatus)}
                                      <Typography
                                        variant='body2'
                                        fontWeight={500}
                                      >
                                        {statusText}
                                      </Typography>
                                    </Box>
                                    {adoptedOn !== undefined ? (
                                      <Tooltip
                                        arrow
                                        placement='top'
                                        title={`${consumer.name} started supporting this feature on ${formatDate(adoptedOn)}`}
                                      >
                                        <Box
                                          sx={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            alignSelf: 'flex-start',
                                            gap: 0.4,
                                            color: 'success.main',
                                            cursor: 'help',
                                          }}
                                        >
                                          <AutoAwesomeIcon
                                            sx={{ fontSize: 12 }}
                                          />
                                          <Typography
                                            variant='caption'
                                            sx={{
                                              fontSize: '0.68rem',
                                              fontWeight: 600,
                                              letterSpacing: 0.2,
                                            }}
                                          >
                                            Recently adopted
                                          </Typography>
                                        </Box>
                                      </Tooltip>
                                    ) : null}
                                    {support.details != null &&
                                    support.details !== '' ? (
                                      <FeatureDetail
                                        text={support.details}
                                        fieldMeta={fieldMeta}
                                      />
                                    ) : null}
                                  </Box>
                                </TableCell>
                              );
                            })}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Collapse>
            </Paper>
          );
        })}
      </Box>
    </Box>
  );
}
