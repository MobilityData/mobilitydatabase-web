'use client';

import { memo, type ReactElement } from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import type { Consumer } from './types';
import type { ConsumerGroup } from '../lib/trackerView';
import ConsumerLogo from './ConsumerLogo';

interface ConsumerPickerProps {
  groups: ConsumerGroup[];
  total: number;
  selectedIds: string[];
  maxColumns: number;
  onToggle: (consumerId: string) => void;
}

/**
 * Every tracked consumer, always visible, grouped by category. Picking one
 * adds it to the comparison; once the comparison is full the others gray out
 * until one is unselected, so the limit is visible rather than surprising.
 */
export default function ConsumerPicker({
  groups,
  total,
  selectedIds,
  maxColumns,
  onToggle,
}: ConsumerPickerProps): ReactElement {
  const full = selectedIds.length >= maxColumns;
  const note = full
    ? `${selectedIds.length} of ${maxColumns} selected. Unselect one to choose another.`
    : `${selectedIds.length} selected. You can add ${maxColumns - selectedIds.length} more.`;

  return (
    <Box
      component='section'
      aria-labelledby='tracked-consumers-title'
      sx={{
        mt: 3,
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 3,
        p: { xs: 1.5, sm: 2 },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 1,
          mb: 1.5,
        }}
      >
        <Typography
          id='tracked-consumers-title'
          variant='sectionTitle'
          component='h2'
        >
          Tracked consumers
          <Typography
            component='span'
            variant='caption'
            sx={{ ml: 1, color: 'text.secondary', fontFamily: 'monospace' }}
          >
            {total}
          </Typography>
        </Typography>
        <Typography variant='caption' color='text.secondary' aria-live='polite'>
          {note}
        </Typography>
      </Box>
      {/* On phones the groups sit in one row that scrolls sideways, so the
          comparison stays within the first screen. */}
      <Box
        sx={{
          display: 'flex',
          flexWrap: { xs: 'nowrap', sm: 'wrap' },
          overflowX: { xs: 'auto', sm: 'visible' },
          gap: { xs: 2, md: 3.5 },
          pb: { xs: 1, sm: 0 },
          mx: { xs: -1.5, sm: 0 },
          px: { xs: 1.5, sm: 0 },
          scrollSnapType: { xs: 'x proximity', sm: 'none' },
        }}
      >
        {groups.map((group) => (
          <Box key={group.type} sx={{ minWidth: 0, flexShrink: 0 }}>
            <Typography
              component='h3'
              sx={{
                fontFamily: 'monospace',
                fontSize: '0.66rem',
                fontWeight: 600,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: 'text.secondary',
                whiteSpace: { xs: 'nowrap', sm: 'normal' },
                mb: 0.75,
              }}
            >
              {group.type}
            </Typography>
            <Box
              sx={{
                display: 'flex',
                flexWrap: { xs: 'nowrap', sm: 'wrap' },
                gap: 1,
              }}
            >
              {group.consumers.map((consumer) => {
                const selected = selectedIds.includes(consumer.id);
                return (
                  <ConsumerTile
                    key={consumer.id}
                    consumer={consumer}
                    selected={selected}
                    disabled={!selected && full}
                    onToggle={onToggle}
                  />
                );
              })}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

const ConsumerTile = memo(function ConsumerTile({
  consumer,
  selected,
  disabled,
  onToggle,
}: {
  consumer: Consumer;
  selected: boolean;
  disabled: boolean;
  onToggle: (consumerId: string) => void;
}): ReactElement {
  return (
    <ButtonBase
      aria-pressed={selected}
      disabled={disabled}
      title={
        disabled
          ? 'The comparison is full. Unselect a consumer first.'
          : selected
            ? `Remove ${consumer.name} from the comparison`
            : `Add ${consumer.name} to the comparison`
      }
      onClick={() => {
        onToggle(consumer.id);
      }}
      sx={(theme) => ({
        position: 'relative',
        width: { xs: 84, sm: 96 },
        flexShrink: 0,
        scrollSnapAlign: 'start',
        flexDirection: 'column',
        gap: 0.75,
        p: 1,
        pt: 1.25,
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 3,
        bgcolor: 'background.default',
        '&:hover': { borderColor: 'text.secondary' },
        '&.Mui-disabled': { opacity: 0.35, filter: 'grayscale(1)' },
        '&.Mui-focusVisible': {
          outline: `2px solid ${theme.vars.palette.primary.main}`,
          outlineOffset: 2,
        },
        ...(selected
          ? {
              borderColor: 'primary.main',
              boxShadow: `inset 0 0 0 1px ${theme.vars.palette.primary.main}`,
              bgcolor: `rgba(${theme.vars.palette.primary.mainChannel} / 0.08)`,
              '&:hover': { borderColor: 'primary.main' },
            }
          : null),
      })}
    >
      {selected ? (
        <CheckCircleIcon
          color='primary'
          aria-hidden
          sx={{ position: 'absolute', top: 4, right: 4, fontSize: 16 }}
        />
      ) : null}
      <ConsumerLogo name={consumer.name} src={consumer.logoUrl} size={36} />
      <Typography
        variant='caption'
        fontWeight={700}
        sx={{
          maxWidth: '100%',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          color: 'text.primary',
        }}
      >
        {consumer.name}
      </Typography>
    </ButtonBase>
  );
});
