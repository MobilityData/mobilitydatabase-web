'use client';

import * as React from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import { useTranslations } from 'next-intl';

interface DeleteDatasetDialogProps {
  open: boolean;
  datasetName: string;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function DeleteDatasetDialog({
  open,
  datasetName,
  isDeleting,
  onCancel,
  onConfirm,
}: DeleteDatasetDialogProps): React.ReactElement {
  const t = useTranslations('account.garage');
  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!isDeleting) onCancel();
      }}
    >
      <DialogTitle color='primary' sx={{ fontWeight: 'bold' }}>
        {t('deleteDialog.title')}
      </DialogTitle>
      <DialogContent dividers>
        <DialogContentText color='inherit'>
          {t('deleteDialog.description', { name: datasetName })}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button
          onClick={onCancel}
          color='inherit'
          variant='outlined'
          disabled={isDeleting}
        >
          {t('cancel')}
        </Button>
        <Button
          onClick={onConfirm}
          color='error'
          variant='contained'
          loading={isDeleting}
          data-testid='confirmDeleteDatasetButton'
        >
          {t('deleteDialog.confirm')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
