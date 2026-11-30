'use client';

import { Check, Close, ContentCopy } from '@mui/icons-material';
import {
  Box,
  Button,
  Dialog,
  IconButton,
  TextField,
  Typography,
} from '@mui/material';
import { type ReactElement, useEffect, useRef, useState } from 'react';

interface ShareReportDialogProps {
  open: boolean;
  onClose: () => void;
  /** The link to share: the report as currently shown. */
  url: string;
  /** The feed needs credentials, which the link never carries. */
  requiresAuth: boolean;
  /** A link to the whole report, or to one error's details. */
  what?: 'report' | 'error';
}

const COPY = {
  report: {
    title: 'Share this report',
    lead: 'Anyone with the link sees this feed validated, opened on the same view.',
  },
  error: {
    title: 'Share this error',
    lead: "Anyone with the link sees this feed validated, with this error's details open.",
  },
} as const;

/** A copyable link to this validation report, or to one of its errors. */
export function ShareReportDialog({
  open,
  onClose,
  url,
  requiresAuth,
  what = 'report',
}: ShareReportDialogProps): ReactElement {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    },
    [],
  );

  const copy = (): void => {
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopied(true);
        if (timer.current != null) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          setCopied(false);
        }, 2000);
      })
      .catch(() => {
        setCopied(false);
      });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth='sm'
      aria-labelledby='share-report-title'
    >
      <Box sx={{ position: 'relative', p: 3 }}>
        <IconButton
          aria-label='Close'
          onClick={onClose}
          sx={{ position: 'absolute', top: 8, right: 8 }}
        >
          <Close />
        </IconButton>
        <Typography
          id='share-report-title'
          variant='h5'
          component='h2'
          sx={{ fontWeight: 700, mb: 0.5, pr: 5 }}
        >
          {COPY[what].title}
        </Typography>
        <Typography variant='body2' color='text.secondary' sx={{ mb: 2 }}>
          {COPY[what].lead}
        </Typography>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
          <TextField
            fullWidth
            size='small'
            value={url}
            onFocus={(e) => {
              e.target.select();
            }}
            slotProps={{
              htmlInput: {
                readOnly: true,
                'aria-label': 'Link to this report',
                'data-testid': 'share-report-url',
              },
            }}
          />
          <Button
            variant='contained'
            startIcon={copied ? <Check /> : <ContentCopy />}
            onClick={copy}
            sx={{ flexShrink: 0 }}
          >
            {copied ? 'Copied' : 'Copy link'}
          </Button>
        </Box>
        {requiresAuth && (
          <Typography
            variant='caption'
            color='text.secondary'
            component='p'
            sx={{ mt: 1.5 }}
          >
            The link doesn&apos;t include this feed&apos;s credentials. People
            you share it with will need their own.
          </Typography>
        )}
      </Box>
    </Dialog>
  );
}
