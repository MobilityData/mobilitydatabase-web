'use client';

import * as React from 'react';
import { IconButton, Tooltip } from '@mui/material';
import { ContentCopyOutlined } from '@mui/icons-material';
import { useTranslations } from 'next-intl';

export default function CopyUrlButton({
  url,
  label,
}: {
  url: string;
  /** Accessible name, such as "Copy URL of stops.parquet". */
  label: string;
}): React.ReactElement {
  const t = useTranslations('account.garage.detail');
  const [result, setResult] = React.useState<string | null>(null);
  const resetTimer = React.useRef<ReturnType<typeof setTimeout>>(undefined);

  React.useEffect(() => () => clearTimeout(resetTimer.current), []);

  const handleCopy = (): void => {
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setResult(t('copied'));
      })
      .catch(() => {
        setResult(t('copyFailed'));
      })
      .finally(() => {
        clearTimeout(resetTimer.current);
        resetTimer.current = setTimeout(() => {
          setResult(null);
        }, 1000);
      });
  };

  return (
    <Tooltip title={result ?? t('copyUrl')}>
      <IconButton color='primary' aria-label={label} onClick={handleCopy}>
        <ContentCopyOutlined fontSize='small' />
      </IconButton>
    </Tooltip>
  );
}
