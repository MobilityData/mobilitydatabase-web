'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import {
  Box,
  Button,
  IconButton,
  Link,
  Popover,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  DeleteOutlined,
  FactCheckOutlined,
  InfoOutlined,
} from '@mui/icons-material';
import type { UserDataset } from '../../../services/garage-service';
import { displayFormattedDate, formatDateShort } from '../../../utils/date';
import { canRequestValidation, formatFileSize } from '../lib/garageDatasets';
import CopyButton from './CopyButton';
import DatasetStatusChip from './DatasetStatusChip';
import ValidationStatusChip from './ValidationStatusChip';

function InfoRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <>
      <Typography variant='body2' color='text.secondary'>
        {label}
      </Typography>
      <Typography
        component='div'
        variant='body2'
        sx={{ overflowWrap: 'anywhere', display: 'flex', alignItems: 'center' }}
      >
        {children}
      </Typography>
    </>
  );
}

/**
 * An info icon that opens a dataset's details: status, size, dates, ID, the
 * conversion error and the validation with its reports, with Validate when
 * `onValidate` is given and the dataset can be validated, and Delete when
 * `onDelete` is given. Clicks inside it never reach the row or page it sits in.
 */
export default function DatasetInfoButton({
  dataset,
  onDelete,
  onValidate,
  isValidating = false,
  align = 'right',
}: {
  dataset: UserDataset;
  onDelete?: () => void;
  /** Ask for the dataset's validation; for users who can validate. */
  onValidate?: () => void;
  isValidating?: boolean;
  /** Which edge of the icon the popover lines up with. */
  align?: 'left' | 'right';
}): React.ReactElement {
  const t = useTranslations('garage');
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);

  return (
    // React events bubble through the popover's portal to this element, so
    // stopping them here keeps a click in the popover from opening the row.
    <Box
      component='span'
      onClick={(event: React.MouseEvent) => {
        event.stopPropagation();
      }}
    >
      <Tooltip title={t('info.title')}>
        <IconButton
          color='primary'
          size='small'
          aria-label={t('info.for', { name: dataset.filename })}
          aria-haspopup='dialog'
          onClick={(event) => {
            setAnchor(event.currentTarget);
          }}
          data-testid='garageDatasetInfoButton'
        >
          <InfoOutlined fontSize='small' />
        </IconButton>
      </Tooltip>
      <Popover
        open={anchor !== null}
        anchorEl={anchor}
        onClose={() => {
          setAnchor(null);
        }}
        anchorOrigin={{ vertical: 'bottom', horizontal: align }}
        transformOrigin={{ vertical: 'top', horizontal: align }}
        slotProps={{
          paper: {
            role: 'dialog',
            'aria-label': t('info.for', { name: dataset.filename }),
            sx: { p: 2, width: 340, maxWidth: 'calc(100vw - 32px)' },
          },
        }}
      >
        <Typography
          variant='subtitle1'
          fontWeight={700}
          sx={{ overflowWrap: 'anywhere', mb: 1 }}
        >
          {dataset.filename}
        </Typography>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: '110px minmax(0, 1fr)',
            columnGap: 2,
            rowGap: 0.75,
            alignItems: 'center',
          }}
        >
          <InfoRow label={t('columns.status')}>
            <DatasetStatusChip dataset={dataset} />
          </InfoRow>
          <InfoRow label={t('columns.size')}>
            {formatFileSize(dataset.size_bytes)}
          </InfoRow>
          <InfoRow label={t('columns.uploaded')}>
            {displayFormattedDate(dataset.created_at)}
          </InfoRow>
          <InfoRow label={t('columns.expires')}>
            {dataset.expires_at != null
              ? formatDateShort(dataset.expires_at)
              : t('never')}
          </InfoRow>
          {(onValidate != null || dataset.validation != null) && (
            <InfoRow label={t('validation.label')}>
              {dataset.validation != null ? (
                <ValidationStatusChip validation={dataset.validation} />
              ) : (
                t('validation.none')
              )}
            </InfoRow>
          )}
          {dataset.validation?.status === 'completed' && (
            <InfoRow label={t('validation.report')}>
              {dataset.validation.report_html_url != null && (
                <Link
                  href={dataset.validation.report_html_url}
                  target='_blank'
                  rel='noopener noreferrer'
                  sx={{ mr: 1.5 }}
                  data-testid='garageValidationReportHtml'
                >
                  {t('validation.reportHtml')}
                </Link>
              )}
              {dataset.validation.report_json_url != null && (
                <Link
                  href={dataset.validation.report_json_url}
                  target='_blank'
                  rel='noopener noreferrer'
                  data-testid='garageValidationReportJson'
                >
                  {t('validation.reportJson')}
                </Link>
              )}
            </InfoRow>
          )}
          <InfoRow label={t('info.datasetId')}>
            <Box component='span' sx={{ fontFamily: 'monospace', mr: 0.5 }}>
              {dataset.id}
            </Box>
            <CopyButton value={dataset.id} label={t('info.copyId')} />
          </InfoRow>
        </Box>
        {dataset.status === 'failed' && (
          <Typography variant='body2' color='error' sx={{ mt: 1.5 }}>
            {dataset.error ?? t('viewer.failed')}
          </Typography>
        )}
        {dataset.validation?.status === 'failed' && (
          <Typography variant='body2' color='error' sx={{ mt: 1.5 }}>
            {dataset.validation.error ?? t('validation.failed')}
          </Typography>
        )}
        {(onDelete != null ||
          (onValidate != null && canRequestValidation(dataset.validation))) && (
          <Box
            sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 2 }}
          >
            {onValidate != null && canRequestValidation(dataset.validation) && (
              <Button
                variant='outlined'
                size='small'
                startIcon={<FactCheckOutlined />}
                disabled={isValidating}
                onClick={onValidate}
                data-testid='garageValidateDatasetButton'
              >
                {t('validation.validate')}
              </Button>
            )}
            {onDelete != null && (
              <Button
                variant='outlined'
                color='error'
                size='small'
                startIcon={<DeleteOutlined />}
                onClick={() => {
                  setAnchor(null);
                  onDelete();
                }}
                data-testid='garageDeleteDatasetButton'
              >
                {t('delete')}
              </Button>
            )}
          </Box>
        )}
      </Popover>
    </Box>
  );
}
