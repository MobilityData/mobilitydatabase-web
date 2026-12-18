'use client';

import { memo, useState, type ReactElement } from 'react';
import { Box } from '@mui/material';

interface ConsumerLogoProps {
  name: string;
  /** Absolute URL from the consumers tab of the sheet. May be empty. */
  src: string;
  size: number;
}

/**
 * Consumer logos are authored in the spreadsheet as absolute URLs on arbitrary
 * hosts, so they are rendered with a plain `img` rather than `next/image`:
 * the optimizer would require every host to be whitelisted in
 * `next.config.mjs`, which is exactly the per-consumer code change this page
 * is meant to avoid. Logos are favicon-sized, so the optimizer buys little.
 *
 * A missing or broken URL degrades to the consumer's initial instead of an
 * empty box, so a consumer added to the sheet is always legible.
 */
const ConsumerLogo = memo(function ConsumerLogo({
  name,
  src,
  size,
}: ConsumerLogoProps): ReactElement {
  const [failed, setFailed] = useState(false);
  const showImage = src !== '' && !failed;

  if (showImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=''
        width={size}
        height={size}
        loading='lazy'
        decoding='async'
        referrerPolicy='no-referrer'
        onError={() => {
          setFailed(true);
        }}
        style={{
          width: size,
          height: size,
          objectFit: 'contain',
          borderRadius: 6,
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <Box
      aria-hidden='true'
      sx={{
        width: size,
        height: size,
        borderRadius: '6px',
        bgcolor: 'action.hover',
        border: '1px solid',
        borderColor: 'divider',
        color: 'text.secondary',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: Math.round(size * 0.5),
        fontWeight: 700,
        lineHeight: 1,
        flexShrink: 0,
      }}
    >
      {name.charAt(0).toUpperCase()}
    </Box>
  );
});

export default ConsumerLogo;
