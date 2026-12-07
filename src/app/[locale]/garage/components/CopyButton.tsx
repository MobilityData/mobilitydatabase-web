'use client';

import * as React from 'react';
import { IconButton, Tooltip } from '@mui/material';
import { ContentCopyOutlined } from '@mui/icons-material';
import { useTranslations } from 'next-intl';

export default function CopyButton({
  value,
  label,
}: {
  value: string;
  /** Accessible name and tooltip, such as "Copy dataset ID". */
  label: string;
}): React.ReactElement {
  const t = useTranslations('garage.info');
  const [result, setResult] = React.useState<string | null>(null);
  const resetTimer = React.useRef<ReturnType<typeof setTimeout>>(undefined);

  React.useEffect(() => () => clearTimeout(resetTimer.current), []);

  const handleCopy = (): void => {
    navigator.clipboard
      .writeText(value)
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
    <Tooltip title={result ?? label}>
      <IconButton
        color='primary'
        size='small'
        aria-label={label}
        onClick={handleCopy}
      >
        <ContentCopyOutlined fontSize='small' />
      </IconButton>
    </Tooltip>
  );
}
