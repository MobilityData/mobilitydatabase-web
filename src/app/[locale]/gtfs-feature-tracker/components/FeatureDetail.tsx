'use client';

import { Fragment, memo, type ReactElement } from 'react';
import {
  Box,
  Button,
  Link as MuiLink,
  Tooltip,
  Typography,
} from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import type { GtfsFieldMeta } from './types';
import {
  linkLabel,
  splitDocLinks,
  tokenizeDetail,
} from './GtfsFeatureTracker.helpers';

const codeSx = {
  fontFamily: 'monospace',
  fontSize: '0.75rem',
  border: '1px solid',
  borderColor: 'divider',
  borderRadius: '4px',
  px: '3px',
  verticalAlign: 'baseline',
} as const;

/**
 * A consumer's free-form note. GTFS field names are set in strong code chips
 * (with their glossary entry on hover), file names in the accent colour, and
 * bare URLs become buttons to the consumer's own documentation.
 */
const FeatureDetail = memo(function FeatureDetail({
  text,
  fieldMeta,
}: {
  text: string;
  fieldMeta: ReadonlyMap<string, GtfsFieldMeta>;
}): ReactElement {
  const { inline, links } = splitDocLinks(tokenizeDetail(text, fieldMeta));

  return (
    <Box>
      {inline.length > 0 ? (
        <Typography
          variant='body2'
          component='p'
          sx={{ lineHeight: 1.7, m: 0 }}
        >
          {inline.map((seg, i) => {
            if (seg.type === 'mdlink')
              return (
                <MuiLink
                  key={i}
                  href={seg.url}
                  target='_blank'
                  rel='noopener noreferrer'
                >
                  {seg.label}
                </MuiLink>
              );
            if (seg.type === 'file')
              return (
                <Box
                  key={i}
                  component='code'
                  sx={{ ...codeSx, color: 'primary.main' }}
                >
                  {seg.value}
                </Box>
              );
            if (seg.type === 'field') {
              const meta = fieldMeta.get(seg.value);
              const hasDescription =
                meta !== undefined && meta.description !== '';
              const chip = (
                <Box
                  component='code'
                  sx={{
                    ...codeSx,
                    color: 'text.primary',
                    fontWeight: 700,
                    bgcolor: 'background.default',
                    ...(hasDescription ? { cursor: 'help' } : null),
                  }}
                >
                  {seg.value}
                </Box>
              );
              if (!hasDescription) return <Fragment key={i}>{chip}</Fragment>;
              return (
                <Tooltip
                  key={i}
                  arrow
                  placement='top'
                  title={
                    <Box>
                      <Typography
                        variant='caption'
                        fontWeight={700}
                        component='p'
                      >
                        {meta.name}
                        {meta.fileName !== '' ? ` · ${meta.fileName}` : ''}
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
            if (seg.type === 'text')
              return <Fragment key={i}>{seg.value}</Fragment>;
            return null;
          })}
        </Typography>
      ) : null}
      {links.length > 0 ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
          {links.map((url) => (
            <Button
              key={url}
              href={url}
              target='_blank'
              rel='noopener noreferrer'
              variant='outlined'
              size='small'
              endIcon={<OpenInNewIcon sx={{ fontSize: 14 }} />}
              sx={{ textTransform: 'none' }}
            >
              {linkLabel(url)}
            </Button>
          ))}
        </Box>
      ) : null}
    </Box>
  );
});

export default FeatureDetail;
