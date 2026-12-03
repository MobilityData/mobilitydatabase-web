'use client';

import { Box, ButtonBase } from '@mui/material';
import { type ReactElement, useState } from 'react';
import type { JSONValue } from '../../errorDetailsUtils';
import { MONO } from './CodeView';
import { closestValues, type AllowedValues as Allowed } from './schemaEnum';

/** Lists this long or shorter are shown whole. */
const SHORT = 12;
/** Longer lists show this many closest values until expanded. */
const CLOSEST = 3;

const label = (v: JSONValue): string =>
  typeof v === 'string' ? v : JSON.stringify(v);

function Value({
  value,
  suggested,
}: {
  value: JSONValue;
  suggested: boolean;
}): ReactElement {
  return (
    <Box
      component='code'
      sx={{
        fontFamily: MONO,
        fontSize: 12,
        lineHeight: '20px',
        px: 0.75,
        borderRadius: '6px',
        border: '1px solid',
        borderColor: suggested ? 'success.main' : 'divider',
        color: suggested ? 'success.main' : 'text.primary',
        fontWeight: suggested ? 700 : 400,
        backgroundColor: 'background.paper',
        whiteSpace: 'nowrap',
      }}
    >
      {label(value)}
    </Box>
  );
}

/**
 * The note under an enum error: what the field accepts, closest to what was
 * found first, with the likely intended value marked as the suggestion.
 */
export function AllowedValues({
  allowed,
  found,
  suggestion,
}: {
  allowed: Allowed;
  /** The value the validator rejected, as reported. */
  found: string;
  /** JSON of the value to suggest, e.g. `"key"`. */
  suggestion?: string;
}): ReactElement {
  const [showAll, setShowAll] = useState(false);
  const { values, source } = allowed;
  const isSuggested = (v: JSONValue): boolean =>
    suggestion != null && JSON.stringify(v) === suggestion;

  if (values.length === 0) {
    return (
      <>
        {source != null
          ? `No ${source.key} values were found to check against: ${source.file} is missing from the feed or lists none. Any value here is reported until it does.`
          : 'The schema lists no allowed values here.'}
      </>
    );
  }

  const long = values.length > SHORT;
  const suggested = values.filter(isSuggested);
  const shown = long
    ? showAll
      ? values
      : closestValues(found, values, CLOSEST)
    : [...suggested, ...values.filter((v) => !isSuggested(v))];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <Box component='span'>
        {suggestion != null && (
          <>
            Try{' '}
            <Box
              component='code'
              sx={{ fontFamily: MONO, color: 'success.main', fontWeight: 700 }}
            >
              {suggestion}
            </Box>
            .{' '}
          </>
        )}
        {source != null ? (
          <>
            Expected a{' '}
            <Box component='b' sx={{ color: 'text.primary' }}>
              {source.key}
            </Box>{' '}
            defined in {source.file}
          </>
        ) : (
          <>Expected one of</>
        )}
        {long && !showAll
          ? ` (the ${CLOSEST} closest of ${values.length})`
          : ''}
        :
      </Box>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 0.5,
          ...(showAll && { maxHeight: 160, overflowY: 'auto' }),
        }}
      >
        {shown.map((v) => (
          <Value key={label(v)} value={v} suggested={isSuggested(v)} />
        ))}
        {long && (
          <ButtonBase
            onClick={() => {
              setShowAll((s) => !s);
            }}
            aria-expanded={showAll}
            sx={{
              px: 0.75,
              fontSize: 12,
              lineHeight: '20px',
              borderRadius: '6px',
              color: 'primary.main',
              fontWeight: 600,
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': { textDecoration: 'underline' },
              },
            }}
          >
            {showAll ? 'Show fewer' : `Show all ${values.length}`}
          </ButtonBase>
        )}
      </Box>
    </Box>
  );
}
