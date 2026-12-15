'use client';

import { memo, useCallback, useMemo, useState, type ReactElement } from 'react';
import {
  Box,
  Button,
  FormControlLabel,
  IconButton,
  InputAdornment,
  NativeSelect,
  Popover,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CloseIcon from '@mui/icons-material/Close';
import SearchIcon from '@mui/icons-material/Search';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import DatasetIcon from '@mui/icons-material/Dataset';
import type { Consumer, Feature, FeatureSupport, GtfsFieldMeta } from './types';
import {
  countAdopted,
  featureMatchesQuery,
  hasDifferences,
  type ConsumerGroup,
} from '../lib/trackerView';
import { recentAdoptionKey } from '../lib/trackerSheet';
import {
  formatDate,
  getStatusIcon,
  getStatusText,
} from './GtfsFeatureTracker.helpers';
import ConsumerLogo from './ConsumerLogo';
import FeatureDetail from './FeatureDetail';
import { toFeatureAnchor } from '../../../utils/featureAnchor';

/** Height of the site's fixed AppBar, so the sticky column heads sit under it. */
const HEADER_OFFSET = 64;
const EMPTY_SUPPORT: FeatureSupport = { rawStatus: '', details: '' };

interface ComparisonTableProps {
  categories: string[];
  featuresByCategory: Record<string, Feature[]>;
  /** The compared consumers, in column order. */
  consumers: Consumer[];
  totalConsumers: number;
  groups: ConsumerGroup[];
  maxColumns: number;
  fieldMeta: ReadonlyMap<string, GtfsFieldMeta>;
  recentAdoptionDates: ReadonlyMap<string, string>;
  collapsedCategories: ReadonlySet<string>;
  onToggleCategory: (category: string) => void;
  highlightedAnchor: string | null;
  onReplace: (slot: number, consumerId: string) => void;
  onRemove: (slot: number) => void;
}

interface OpenDetail {
  anchorEl: HTMLElement;
  featureName: string;
  consumerId: string;
  withNotes: boolean;
}

type OpenDetailHandler = (
  anchorEl: HTMLElement,
  featureName: string,
  consumerId: string,
  withNotes: boolean,
) => void;

/** One grid for heads, category headers and rows, so every column lines up. */
function gridSx(columns: number): Record<string, unknown> {
  return {
    display: 'grid',
    columnGap: { xs: 1.25, sm: 2 },
    gridTemplateColumns: {
      xs: `repeat(${columns}, minmax(0, 1fr))`,
      sm: `minmax(180px, 1.3fr) repeat(${columns}, minmax(0, 1fr))`,
    },
  };
}

/** On phones the feature name takes its own line above the columns. */
const leadSx = { gridColumn: { xs: '1 / -1', sm: 'auto' }, minWidth: 0 };

/**
 * Side-by-side comparison of up to four consumers, like a phone spec sheet:
 * one column per consumer, one row per GTFS feature, grouped by category.
 * Cells are icons only; clicking an icon shows the status, and the "i" next
 * to it opens the consumer's notes.
 */
export default function ComparisonTable({
  categories,
  featuresByCategory,
  consumers,
  totalConsumers,
  groups,
  maxColumns,
  fieldMeta,
  recentAdoptionDates,
  collapsedCategories,
  onToggleCategory,
  highlightedAnchor,
  onReplace,
  onRemove,
}: ComparisonTableProps): ReactElement {
  const [query, setQuery] = useState('');
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [detail, setDetail] = useState<OpenDetail | null>(null);

  const consumerIds = useMemo(() => consumers.map((c) => c.id), [consumers]);
  const takenIds = useMemo(() => new Set(consumerIds), [consumerIds]);
  const showGhost = consumers.length < maxColumns;
  const columns = consumers.length + (showGhost ? 1 : 0);
  const grid = gridSx(columns);

  const sections = useMemo(
    () =>
      categories
        .map((category) => {
          const all = featuresByCategory[category] ?? [];
          const shown = all.filter(
            (feature) =>
              featureMatchesQuery(feature, query, consumerIds) &&
              (!onlyDifferences || hasDifferences(feature, consumerIds)),
          );
          return { category, all, shown };
        })
        .filter((section) => section.shown.length > 0),
    [categories, featuresByCategory, query, onlyDifferences, consumerIds],
  );

  const openDetail = useCallback<OpenDetailHandler>(
    (anchorEl, featureName, consumerId, withNotes) => {
      setDetail({ anchorEl, featureName, consumerId, withNotes });
    },
    [],
  );

  const detailFeature =
    detail === null
      ? undefined
      : Object.values(featuresByCategory)
          .flat()
          .find((feature) => feature.name === detail.featureName);
  const detailConsumer =
    detail === null
      ? undefined
      : consumers.find((consumer) => consumer.id === detail.consumerId);
  const detailSupport =
    detailFeature !== undefined && detailConsumer !== undefined
      ? (detailFeature.support[detailConsumer.id] ?? EMPTY_SUPPORT)
      : EMPTY_SUPPORT;

  return (
    <Box component='section' aria-label='Comparison' sx={{ mt: 3 }}>
      <Box
        sx={{
          ...grid,
          position: 'sticky',
          top: HEADER_OFFSET,
          zIndex: 5,
          bgcolor: 'background.default',
          borderBottom: '1px solid',
          borderColor: 'divider',
          py: 1.5,
        }}
      >
        <Box
          sx={{
            ...leadSx,
            display: { xs: 'none', sm: 'flex' },
            flexDirection: 'column',
            justifyContent: 'flex-end',
          }}
        >
          <Typography fontWeight={700}>Compare</Typography>
          <Typography variant='caption' color='text.secondary'>
            {`${consumers.length} of ${totalConsumers} consumers`}
          </Typography>
        </Box>
        {consumers.map((consumer, slot) => (
          <ColumnHead
            key={consumer.id}
            consumer={consumer}
            slot={slot}
            groups={groups}
            takenIds={takenIds}
            canRemove={consumers.length > 1}
            onReplace={onReplace}
            onRemove={onRemove}
          />
        ))}
        {showGhost ? (
          <GhostHead
            groups={groups}
            takenIds={takenIds}
            onAdd={(consumerId) => {
              onReplace(consumers.length, consumerId);
            }}
          />
        ) : null}
      </Box>

      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 2,
          py: 2,
        }}
      >
        <TextField
          size='small'
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          placeholder='Search a feature or a GTFS field'
          slotProps={{
            htmlInput: { 'aria-label': 'Search features' },
            input: {
              startAdornment: (
                <InputAdornment position='start'>
                  <SearchIcon fontSize='small' />
                </InputAdornment>
              ),
            },
          }}
          sx={{ flex: '1 1 240px', maxWidth: 360 }}
        />
        <FormControlLabel
          control={
            <Switch
              size='small'
              checked={onlyDifferences}
              disabled={consumers.length < 2}
              onChange={(event) => {
                setOnlyDifferences(event.target.checked);
              }}
            />
          }
          label='Only differences'
          slotProps={{ typography: { variant: 'body2', fontWeight: 600 } }}
        />
      </Box>

      {sections.length === 0 ? (
        <Typography color='text.secondary' sx={{ py: 4, textAlign: 'center' }}>
          {
            'No feature matches. Clear the search or turn off "Only differences".'
          }
        </Typography>
      ) : (
        sections.map(({ category, all, shown }) => {
          const expanded = !collapsedCategories.has(category);
          return (
            <Box
              component='section'
              key={category}
              aria-label={category}
              sx={{ borderBottom: '1px solid', borderColor: 'divider' }}
            >
              <Box
                component='button'
                type='button'
                aria-expanded={expanded}
                onClick={() => {
                  onToggleCategory(category);
                }}
                sx={{
                  ...grid,
                  width: '100%',
                  border: 0,
                  bgcolor: 'transparent',
                  color: 'inherit',
                  font: 'inherit',
                  textAlign: 'left',
                  cursor: 'pointer',
                  alignItems: 'center',
                  py: 1.5,
                }}
              >
                <Box
                  sx={{
                    ...leadSx,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    mb: { xs: 0.5, sm: 0 },
                  }}
                >
                  <ExpandMoreIcon
                    sx={{
                      color: 'text.secondary',
                      transition: 'transform 0.15s',
                      transform: expanded ? 'none' : 'rotate(-90deg)',
                    }}
                  />
                  <Typography
                    component='span'
                    fontWeight={800}
                    sx={{ fontSize: '1.1rem', color: 'text.primary' }}
                  >
                    {category}
                  </Typography>
                  <Typography
                    component='span'
                    variant='caption'
                    color='text.secondary'
                  >
                    {`${all.length} feature${all.length !== 1 ? 's' : ''}`}
                  </Typography>
                </Box>
                {consumers.map((consumer) => {
                  const adopted = countAdopted(all, consumer.id);
                  return (
                    <Typography
                      key={consumer.id}
                      component='span'
                      variant='body2'
                      color='text.secondary'
                      aria-label={`${consumer.name}: ${adopted} of ${all.length} features used`}
                    >
                      <Box
                        component='span'
                        sx={{ fontWeight: 800, color: 'text.primary' }}
                      >
                        {adopted}
                      </Box>
                      {`/${all.length}`}
                    </Typography>
                  );
                })}
                {showGhost ? <GhostCell offset={1.5} /> : null}
              </Box>
              {expanded
                ? shown.map((feature) => {
                    const anchor = toFeatureAnchor(feature.name);
                    return (
                      <FeatureRow
                        key={feature.name}
                        feature={feature}
                        anchor={anchor}
                        consumers={consumers}
                        columns={columns}
                        showGhost={showGhost}
                        highlighted={highlightedAnchor === anchor}
                        recentAdoptionDates={recentAdoptionDates}
                        onOpenDetail={openDetail}
                      />
                    );
                  })
                : null}
            </Box>
          );
        })
      )}

      <Popover
        open={detail !== null && detailFeature !== undefined}
        anchorEl={detail?.anchorEl ?? null}
        onClose={() => {
          setDetail(null);
        }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{
          paper: { sx: { p: 2, width: 380, maxWidth: 'calc(100vw - 32px)' } },
        }}
      >
        {detail !== null &&
        detailFeature !== undefined &&
        detailConsumer !== undefined ? (
          <Box>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                mb: 1,
                minWidth: 0,
              }}
            >
              <ConsumerLogo
                name={detailConsumer.name}
                src={detailConsumer.logoUrl}
                size={20}
              />
              <Typography variant='body2' fontWeight={700}>
                {detailConsumer.name}
              </Typography>
              <Typography variant='caption' color='text.secondary' noWrap>
                {detailFeature.name}
              </Typography>
            </Box>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                mb: detail.withNotes ? 1 : 0,
              }}
            >
              {getStatusIcon(detailSupport.rawStatus, 18)}
              <Typography variant='body2' fontWeight={700}>
                {getStatusText(detailSupport.rawStatus)}
              </Typography>
            </Box>
            {detail.withNotes && detailSupport.details !== '' ? (
              <FeatureDetail
                text={detailSupport.details}
                fieldMeta={fieldMeta}
              />
            ) : null}
          </Box>
        ) : null}
      </Popover>
    </Box>
  );
}

function ConsumerOptions({
  groups,
  takenIds,
  current,
}: {
  groups: ConsumerGroup[];
  takenIds: ReadonlySet<string>;
  current: string | null;
}): ReactElement {
  return (
    <>
      {groups.map((group) => (
        <optgroup key={group.type} label={group.type}>
          {group.consumers.map((consumer) => (
            <option
              key={consumer.id}
              value={consumer.id}
              disabled={consumer.id !== current && takenIds.has(consumer.id)}
            >
              {consumer.name}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

function ColumnHead({
  consumer,
  slot,
  groups,
  takenIds,
  canRemove,
  onReplace,
  onRemove,
}: {
  consumer: Consumer;
  slot: number;
  groups: ConsumerGroup[];
  takenIds: ReadonlySet<string>;
  canRemove: boolean;
  onReplace: (slot: number, consumerId: string) => void;
  onRemove: (slot: number) => void;
}): ReactElement {
  return (
    <Box
      sx={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 0.5,
        minWidth: 0,
      }}
    >
      {canRemove ? (
        <IconButton
          size='small'
          aria-label={`Remove ${consumer.name} from the comparison`}
          onClick={() => {
            onRemove(slot);
          }}
          sx={{ position: 'absolute', top: -6, right: -4 }}
        >
          <CloseIcon fontSize='small' />
        </IconButton>
      ) : null}
      <ConsumerLogo name={consumer.name} src={consumer.logoUrl} size={40} />
      <NativeSelect
        disableUnderline
        value={consumer.id}
        onChange={(event) => {
          onReplace(slot, event.target.value);
        }}
        inputProps={{ 'aria-label': `Consumer in column ${slot + 1}` }}
        sx={{
          maxWidth: '100%',
          fontWeight: 800,
          fontSize: '1rem',
          '& .MuiNativeSelect-select': {
            py: 0.25,
            textOverflow: 'ellipsis',
          },
        }}
      >
        <ConsumerOptions
          groups={groups}
          takenIds={takenIds}
          current={consumer.id}
        />
      </NativeSelect>
      {consumer.lastUpdate !== '' ? (
        <Typography variant='caption' color='text.secondary'>
          {`Updated ${formatDate(consumer.lastUpdate)}`}
        </Typography>
      ) : null}
    </Box>
  );
}

function GhostHead({
  groups,
  takenIds,
  onAdd,
}: {
  groups: ConsumerGroup[];
  takenIds: ReadonlySet<string>;
  onAdd: (consumerId: string) => void;
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'flex-start',
        gap: 1,
        border: '1.5px dashed',
        borderColor: 'text.disabled',
        borderRadius: 3,
        bgcolor: 'action.hover',
        p: 1.5,
        minWidth: 0,
      }}
    >
      <Typography variant='body2' fontWeight={700} color='text.secondary'>
        Choose another to compare
      </Typography>
      <NativeSelect
        value=''
        onChange={(event) => {
          if (event.target.value !== '') onAdd(event.target.value);
        }}
        inputProps={{ 'aria-label': 'Add a consumer to the comparison' }}
        sx={{ maxWidth: '100%', fontSize: '0.85rem' }}
      >
        <option value=''>{'Choose…'}</option>
        <ConsumerOptions groups={groups} takenIds={takenIds} current={null} />
      </NativeSelect>
    </Box>
  );
}

/** The grayed column that invites one more consumer, carried down every row. */
function GhostCell({ offset }: { offset: number }): ReactElement {
  return (
    <Box
      aria-hidden
      sx={{
        alignSelf: 'stretch',
        bgcolor: 'action.hover',
        mt: { xs: 0, sm: -offset },
        mb: -offset,
      }}
    />
  );
}

const FeatureRow = memo(function FeatureRow({
  feature,
  anchor,
  consumers,
  columns,
  showGhost,
  highlighted,
  recentAdoptionDates,
  onOpenDetail,
}: {
  feature: Feature;
  anchor: string;
  consumers: Consumer[];
  columns: number;
  showGhost: boolean;
  highlighted: boolean;
  recentAdoptionDates: ReadonlyMap<string, string>;
  onOpenDetail: OpenDetailHandler;
}): ReactElement {
  return (
    <Box
      id={anchor}
      sx={(theme) => ({
        ...gridSx(columns),
        alignItems: 'center',
        py: 1.25,
        borderTop: '1px solid',
        borderColor: 'divider',
        scrollMarginTop: HEADER_OFFSET + 140,
        '&:hover .feature-links, &:focus-within .feature-links': { opacity: 1 },
        ...(highlighted
          ? {
              animation:
                'feature-row-highlight 2.8s cubic-bezier(0.22, 1, 0.36, 1) 1',
              '@keyframes feature-row-highlight': {
                '0%': {
                  backgroundColor: `rgba(${theme.vars.palette.warning.mainChannel} / 0.36)`,
                },
                '100%': { backgroundColor: 'transparent' },
              },
            }
          : null),
      })}
    >
      <Box
        sx={{
          ...leadSx,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          mb: { xs: 0.5, sm: 0 },
        }}
      >
        <Typography variant='body2' fontWeight={600}>
          {feature.name}
        </Typography>
        <Box
          className='feature-links'
          sx={{
            display: 'flex',
            flexShrink: 0,
            opacity: { xs: 1, sm: 0 },
            transition: 'opacity 0.15s',
          }}
        >
          {feature.documentationUrl != null ? (
            <Button
              component='a'
              href={feature.documentationUrl}
              target='_blank'
              rel='noopener noreferrer'
              size='small'
              startIcon={<MenuBookIcon sx={{ fontSize: 13 }} />}
              sx={{ color: 'text.secondary', minWidth: 0, px: 0.5 }}
            >
              Docs
            </Button>
          ) : null}
          {feature.category.toLowerCase() !== 'base' ? (
            <Button
              component='a'
              href={`/feeds?features=${encodeURIComponent(feature.name)}`}
              target='_blank'
              rel='noopener noreferrer'
              size='small'
              startIcon={<DatasetIcon sx={{ fontSize: 13 }} />}
              sx={{ color: 'text.secondary', minWidth: 0, px: 0.5 }}
            >
              Feeds
            </Button>
          ) : null}
        </Box>
      </Box>
      {consumers.map((consumer) => (
        <StatusCell
          key={consumer.id}
          feature={feature}
          consumer={consumer}
          adoptedOn={recentAdoptionDates.get(
            recentAdoptionKey(consumer.id, feature.name),
          )}
          onOpenDetail={onOpenDetail}
        />
      ))}
      {showGhost ? <GhostCell offset={1.25} /> : null}
    </Box>
  );
});

function StatusCell({
  feature,
  consumer,
  adoptedOn,
  onOpenDetail,
}: {
  feature: Feature;
  consumer: Consumer;
  adoptedOn: string | undefined;
  onOpenDetail: OpenDetailHandler;
}): ReactElement {
  const support = feature.support[consumer.id] ?? EMPTY_SUPPORT;
  const status = getStatusText(support.rawStatus);
  const hasNotes = support.details !== '';

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 0.25,
        minWidth: 0,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
        <IconButton
          size='small'
          aria-label={`${consumer.name}, ${feature.name}: ${status}`}
          onClick={(event) => {
            onOpenDetail(event.currentTarget, feature.name, consumer.id, false);
          }}
          sx={{
            p: 0.5,
            transition: 'transform 0.12s ease',
            '&:hover': { transform: 'scale(1.2)', bgcolor: 'transparent' },
          }}
        >
          {getStatusIcon(support.rawStatus)}
        </IconButton>
        {hasNotes ? (
          <IconButton
            size='small'
            aria-label={`Notes from ${consumer.name} on ${feature.name}`}
            onClick={(event) => {
              onOpenDetail(
                event.currentTarget,
                feature.name,
                consumer.id,
                true,
              );
            }}
            sx={{
              p: 0.5,
              color: 'text.secondary',
              '&:hover': { color: 'primary.main' },
            }}
          >
            <InfoOutlinedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        ) : null}
      </Box>
      {adoptedOn !== undefined ? (
        <Tooltip
          arrow
          placement='top'
          title={`${consumer.name} started supporting this feature on ${formatDate(adoptedOn)}`}
        >
          <Box
            tabIndex={0}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.4,
              pl: 0.5,
              color: 'success.main',
              cursor: 'help',
            }}
          >
            <AutoAwesomeIcon sx={{ fontSize: 12 }} />
            <Typography
              variant='caption'
              sx={{ fontSize: '0.68rem', fontWeight: 600 }}
            >
              Recently adopted
            </Typography>
          </Box>
        </Tooltip>
      ) : null}
    </Box>
  );
}
