'use client';

import { Check, ContentCopy } from '@mui/icons-material';
import {
  Box,
  CircularProgress,
  IconButton,
  Skeleton,
  Tooltip,
  Typography,
} from '@mui/material';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import type { ErrorView } from './useErrorView';

export function CopyButton({
  value,
  label,
}: {
  value: string;
  label: string;
}): ReactElement {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    },
    [],
  );
  return (
    <Tooltip title={copied ? 'Copied' : label} placement='top'>
      <IconButton
        size='small'
        aria-label={label}
        onClick={() => {
          navigator.clipboard
            .writeText(value)
            .then(() => {
              setCopied(true);
              if (timer.current != null) window.clearTimeout(timer.current);
              timer.current = window.setTimeout(() => {
                setCopied(false);
              }, 1400);
            })
            .catch(() => {
              setCopied(false);
            });
        }}
        sx={{ p: 0.5 }}
      >
        {copied ? (
          <Check sx={{ fontSize: 16 }} color='success' />
        ) : (
          <ContentCopy sx={{ fontSize: 16 }} />
        )}
      </IconButton>
    </Tooltip>
  );
}

/** Loading / failure states for the code area. */
export function CodeStatus({
  view,
  height = 240,
}: {
  view: ErrorView;
  height?: number;
}): ReactElement | null {
  if (view.file.status === 'loading') {
    return (
      <Box sx={{ position: 'relative' }}>
        <Skeleton
          variant='rounded'
          height={height}
          sx={{ borderRadius: '6px' }}
        />
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1,
            color: 'text.secondary',
          }}
        >
          <CircularProgress size={16} />
          <Typography variant='body2'>Loading the file…</Typography>
        </Box>
      </Box>
    );
  }
  if (view.file.status === 'error') {
    return (
      <Box
        sx={{
          p: 2,
          borderRadius: '6px',
          border: '1px solid',
          borderColor: 'warning.main',
          color: 'text.secondary',
        }}
      >
        <Typography variant='body2'>
          Could not load the file to show the code ({view.file.message}). The
          server may block requests from other sites; open the file directly
          instead.
        </Typography>
      </Box>
    );
  }
  if (view.target == null) {
    return (
      <Typography variant='body2' color='text.secondary'>
        This location no longer exists in the file. It may have changed since
        the validation ran.
      </Typography>
    );
  }
  return null;
}
