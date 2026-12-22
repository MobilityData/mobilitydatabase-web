'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  LinearProgress,
  Typography,
} from '@mui/material';
import { UploadFileOutlined } from '@mui/icons-material';
import { useTranslations } from 'next-intl';
import {
  createUserDatasetUpload,
  deleteUserDataset,
  GarageApiError,
  uploadDatasetFile,
  type UserDataset,
} from '../../../services/garage-service';
import {
  type FileValidationError,
  formatFileSize,
  type UploadErrorKey,
  uploadErrorKey,
  validateDatasetFile,
} from '../lib/garageDatasets';

type Stage = 'idle' | 'creating' | 'uploading';

interface UploadDatasetDialogProps {
  open: boolean;
  onClose: () => void;
  /** The dataset was created and its file is being uploaded. */
  onDatasetCreated: (dataset: UserDataset) => void;
  /** A created dataset was deleted because its file never got uploaded. */
  onDatasetDiscarded: () => void;
  /** The file was uploaded; the dataset's conversion starts on its own. */
  onUploaded: (datasetId: string) => void;
  /** Offer to validate the dataset too; for users who can validate. */
  canValidate?: boolean;
  /** Whether the validation option starts checked: the user's `auto_validate`. */
  validateByDefault?: boolean;
}

const statusOf = (error: unknown): number | undefined =>
  error instanceof GarageApiError ? error.status : undefined;

export default function UploadDatasetDialog({
  open,
  onClose,
  onDatasetCreated,
  onDatasetDiscarded,
  onUploaded,
  canValidate = false,
  validateByDefault = false,
}: UploadDatasetDialogProps): React.ReactElement {
  const t = useTranslations('garage');
  const [file, setFile] = React.useState<File | null>(null);
  const [error, setError] = React.useState<
    FileValidationError | UploadErrorKey | null
  >(null);
  const [stage, setStage] = React.useState<Stage>('idle');
  const [percent, setPercent] = React.useState(0);
  const [isDragging, setIsDragging] = React.useState(false);
  // Null until the user changes it: the preference decides, even once it loads.
  const [validateChoice, setValidateChoice] = React.useState<boolean | null>(
    null,
  );
  const validate = validateChoice ?? validateByDefault;
  const abortController = React.useRef<AbortController | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const isBusy = stage !== 'idle';

  // Leaving the page mid-upload cancels it, rather than letting it finish
  // later and navigate from wherever the user went.
  React.useEffect(
    () => () => {
      abortController.current?.abort();
    },
    [],
  );

  const reset = (): void => {
    setFile(null);
    setError(null);
    setStage('idle');
    setPercent(0);
    setIsDragging(false);
    setValidateChoice(null);
    abortController.current = null;
  };

  const selectFile = (selected: File | undefined): void => {
    if (selected === undefined || isBusy) {
      return;
    }
    setFile(selected);
    setError(validateDatasetFile(selected));
  };

  const discardDataset = (datasetId: string): void => {
    deleteUserDataset(datasetId)
      .then(onDatasetDiscarded)
      .catch(onDatasetDiscarded);
  };

  const handleUpload = async (): Promise<void> => {
    if (file === null || validateDatasetFile(file) !== null) {
      return;
    }
    const controller = new AbortController();
    abortController.current = controller;
    setError(null);
    setStage('creating');

    let created;
    try {
      created = await createUserDatasetUpload(
        file.name,
        file.size,
        canValidate ? validate : undefined,
      );
    } catch (createError) {
      if (!controller.signal.aborted) {
        setError(uploadErrorKey(statusOf(createError), 'create'));
        setStage('idle');
      }
      return;
    }
    if (controller.signal.aborted) {
      discardDataset(created.dataset.id);
      return;
    }
    onDatasetCreated(created.dataset);

    setPercent(0);
    setStage('uploading');
    try {
      await uploadDatasetFile(
        created.upload,
        file,
        setPercent,
        controller.signal,
      );
    } catch (uploadError) {
      // A dataset without its file never converts, so don't leave it behind.
      discardDataset(created.dataset.id);
      if (!controller.signal.aborted) {
        setError(uploadErrorKey(statusOf(uploadError), 'upload'));
        setStage('idle');
      }
      return;
    }
    if (controller.signal.aborted) {
      return;
    }
    reset();
    onUploaded(created.dataset.id);
  };

  const handleCancel = (): void => {
    abortController.current?.abort();
    reset();
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!isBusy) handleCancel();
      }}
      fullWidth
      maxWidth='sm'
    >
      <DialogTitle color='primary' sx={{ fontWeight: 'bold' }}>
        {t('upload.title')}
      </DialogTitle>
      <DialogContent dividers>
        <DialogContentText color='inherit' sx={{ mb: 2 }}>
          {t('upload.description')}
        </DialogContentText>
        <Box
          data-testid='garageUploadDropZone'
          onDragOver={(event) => {
            event.preventDefault();
            if (!isBusy) setIsDragging(true);
          }}
          onDragLeave={() => {
            setIsDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            selectFile(event.dataTransfer.files[0]);
          }}
          sx={(theme) => ({
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 1,
            p: 3,
            textAlign: 'center',
            borderRadius: 1,
            border: `1px dashed ${
              isDragging
                ? theme.vars.palette.primary.main
                : theme.vars.palette.divider
            }`,
            backgroundColor: isDragging
              ? theme.vars.palette.action.hover
              : theme.vars.palette.background.default,
            transition: 'border-color 0.2s, background-color 0.2s',
          })}
        >
          <UploadFileOutlined color='primary' sx={{ fontSize: 40 }} />
          {file !== null ? (
            <Box sx={{ minWidth: 0, maxWidth: '100%' }}>
              <Typography fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>
                {file.name}
              </Typography>
              <Typography variant='body2' color='text.secondary'>
                {formatFileSize(file.size)}
              </Typography>
            </Box>
          ) : (
            <Typography color='text.secondary'>
              {t('upload.dropHint')}
            </Typography>
          )}
          <Button
            variant='outlined'
            disabled={isBusy}
            onClick={() => {
              fileInput.current?.click();
            }}
          >
            {file !== null ? t('upload.replaceFile') : t('upload.chooseFile')}
          </Button>
          <input
            ref={fileInput}
            hidden
            type='file'
            accept='.zip,application/zip'
            data-testid='garageUploadInput'
            onChange={(event) => {
              selectFile(event.target.files?.[0]);
              // Allows choosing the same file again after an error.
              event.target.value = '';
            }}
          />
        </Box>
        {canValidate && (
          <FormControlLabel
            sx={{ mt: 1 }}
            control={
              <Checkbox
                checked={validate}
                disabled={isBusy}
                onChange={(event) => {
                  setValidateChoice(event.target.checked);
                }}
                data-testid='garageUploadValidate'
              />
            }
            label={t('validation.validateOnUpload')}
          />
        )}
        {error !== null && (
          <Alert severity='error' sx={{ mt: 2 }}>
            {t(`upload.errors.${error}`)}
          </Alert>
        )}
        {isBusy && (
          <Box sx={{ mt: 2 }}>
            <Typography
              id='garage-upload-progress'
              variant='body2'
              aria-live='polite'
              sx={{ mb: 1 }}
            >
              {stage === 'creating'
                ? t('upload.creating')
                : t('upload.uploading', {
                    done: formatFileSize(
                      Math.round(((file?.size ?? 0) * percent) / 100),
                    ),
                    total: formatFileSize(file?.size ?? 0),
                  })}
            </Typography>
            <LinearProgress
              aria-labelledby='garage-upload-progress'
              variant={stage === 'creating' ? 'indeterminate' : 'determinate'}
              value={percent}
            />
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={handleCancel} color='inherit' variant='outlined'>
          {t('cancel')}
        </Button>
        <Button
          onClick={handleUpload}
          color='primary'
          variant='contained'
          disabled={
            file === null || validateDatasetFile(file) !== null || isBusy
          }
          data-testid='garageUploadSubmit'
        >
          {t('upload.upload')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
