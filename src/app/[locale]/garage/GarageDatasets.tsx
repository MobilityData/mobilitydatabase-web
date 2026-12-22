'use client';

import * as React from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { useTranslations } from 'next-intl';
import {
  Alert,
  Button,
  Box,
  FormControlLabel,
  IconButton,
  Link,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Switch,
  Tooltip,
  Typography,
} from '@mui/material';
import { DeleteOutlined, FileUploadOutlined } from '@mui/icons-material';
import { Link as LocaleLink, useRouter } from '../../../i18n/navigation';
import { useAuthSession } from '../../components/AuthSessionProvider';
import { AccountSectionContainer } from '../account/AccountSectionContainer';
import {
  deleteUserDataset,
  getUserDatasets,
  GARAGE_DATASET_SWR_KEY,
  GARAGE_DATASETS_SWR_KEY,
  type UserDataset,
  validateUserDataset,
} from '../../services/garage-service';
import { formatDateShort } from '../../utils/date';
import { GARAGE_TARGET } from '../../constants/Navigation';
import DatasetInfoButton from './components/DatasetInfoButton';
import DatasetStatusChip from './components/DatasetStatusChip';
import DeleteDatasetDialog from './components/DeleteDatasetDialog';
import UploadDatasetDialog from './components/UploadDatasetDialog';
import ValidationStatusChip from './components/ValidationStatusChip';
import { datasetsRefreshInterval } from './lib/garageDatasets';
import { useGaragePreferences } from './lib/useGaragePreferences';

export default function GarageDatasets(): React.ReactElement {
  const t = useTranslations('garage');
  const { isAuthenticated, uid } = useAuthSession();
  const router = useRouter();
  const { mutate: mutateCache } = useSWRConfig();

  const {
    data: datasets,
    error: loadError,
    isLoading,
    mutate,
  } = useSWR<UserDataset[]>(
    isAuthenticated && uid != null ? [GARAGE_DATASETS_SWR_KEY, uid] : null,
    getUserDatasets,
    { refreshInterval: datasetsRefreshInterval },
  );

  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  // Kept after the dialog closes so its text doesn't change while it fades
  // out.
  const [selected, setSelected] = React.useState<UserDataset | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [validatingId, setValidatingId] = React.useState<string | null>(null);
  const { preferences, canValidate, setAutoValidate } = useGaragePreferences();

  const datasetHref = (id: string): string =>
    `${GARAGE_TARGET}/${encodeURIComponent(id)}`;

  const handleValidate = (id: string): void => {
    setValidatingId(id);
    validateUserDataset(id)
      .then(async (validated) => {
        await mutate(
          (current) =>
            (current ?? []).map((dataset) =>
              dataset.id === id ? validated : dataset,
            ),
          { revalidate: false },
        );
      })
      .catch(() => {
        setActionError(t('validation.validateError'));
      })
      .finally(() => {
        setValidatingId((current) => (current === id ? null : current));
      });
  };

  const handleDelete = (): void => {
    if (selected === null) {
      return;
    }
    const { id } = selected;
    setIsDeleting(true);
    mutate(
      deleteUserDataset(id).then(() => undefined),
      {
        optimisticData: (current) =>
          (current ?? []).filter((dataset) => dataset.id !== id),
        rollbackOnError: true,
        populateCache: (_, current) =>
          (current ?? []).filter((dataset) => dataset.id !== id),
        revalidate: false,
      },
    )
      .then(async () => {
        setDeleteOpen(false);
        await mutateCache([GARAGE_DATASET_SWR_KEY, uid, id], undefined, {
          revalidate: false,
        });
      })
      .catch(() => {
        setActionError(t('deleteError'));
      })
      .finally(() => {
        setIsDeleting(false);
      });
  };

  return (
    <>
      <Typography
        component='h1'
        variant='h4'
        color='primary'
        sx={{ fontWeight: 'bold', mb: 2 }}
      >
        {t('title')}
      </Typography>
      <AccountSectionContainer
        subtitle={t('subtitle')}
        loading={isLoading}
        action={
          <Button
            variant='contained'
            startIcon={<FileUploadOutlined />}
            onClick={() => {
              setUploadOpen(true);
            }}
            data-testid='garageUploadButton'
          >
            {t('uploadDataset')}
          </Button>
        }
      >
        <Snackbar
          open={actionError !== null}
          autoHideDuration={4000}
          onClose={() => {
            setActionError(null);
          }}
          anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        >
          <Alert
            severity='error'
            onClose={() => {
              setActionError(null);
            }}
            sx={{ width: '100%' }}
          >
            {actionError}
          </Alert>
        </Snackbar>

        {canValidate && (
          <FormControlLabel
            sx={{ mb: 1 }}
            control={
              <Switch
                checked={preferences?.auto_validate === true}
                onChange={(event) => {
                  setAutoValidate(event.target.checked).catch(() => {
                    setActionError(t('validation.autoValidateError'));
                  });
                }}
                inputProps={{ 'aria-describedby': 'garage-auto-validate-hint' }}
                data-testid='garageAutoValidateSwitch'
              />
            }
            label={
              <>
                {t('validation.autoValidate')}
                <Typography
                  id='garage-auto-validate-hint'
                  component='span'
                  variant='body2'
                  color='text.secondary'
                  sx={{ display: 'block' }}
                >
                  {t('validation.autoValidateHint')}
                </Typography>
              </>
            }
          />
        )}
        {loadError !== undefined && (
          <Alert severity='error' sx={{ mb: 2 }}>
            {t('loadError')}
          </Alert>
        )}
        <TableContainer
          sx={{ backgroundColor: 'background.default', borderRadius: 1 }}
        >
          <Table>
            <TableHead>
              <TableRow>
                <TableCell sx={{ minWidth: 200 }}>
                  <Typography fontWeight={600}>{t('columns.name')}</Typography>
                </TableCell>
                <TableCell sx={{ width: 170 }}>
                  <Typography fontWeight={600}>
                    {t('columns.status')}
                  </Typography>
                </TableCell>
                {canValidate && (
                  <TableCell sx={{ width: 150 }}>
                    <Typography fontWeight={600}>
                      {t('columns.validation')}
                    </Typography>
                  </TableCell>
                )}
                <TableCell sx={{ width: 130 }}>
                  <Typography fontWeight={600}>
                    {t('columns.expires')}
                  </Typography>
                </TableCell>
                <TableCell sx={{ width: 96 }} aria-label={t('actions')} />
              </TableRow>
            </TableHead>
            <TableBody>
              {(datasets ?? []).map((dataset) => (
                <TableRow
                  key={dataset.id}
                  hover
                  // The name is the row's link for keyboard and screen reader
                  // users; the rest of the row is a larger target for a pointer.
                  onClick={() => {
                    router.push(datasetHref(dataset.id));
                  }}
                  sx={{ cursor: 'pointer' }}
                  data-testid='garageDatasetRow'
                >
                  <TableCell sx={{ overflowWrap: 'anywhere' }}>
                    <Link
                      component={LocaleLink}
                      href={datasetHref(dataset.id)}
                      onClick={(event: React.MouseEvent) => {
                        event.stopPropagation();
                      }}
                    >
                      {dataset.filename}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <DatasetStatusChip dataset={dataset} />
                  </TableCell>
                  {canValidate && (
                    <TableCell>
                      {dataset.validation != null ? (
                        <ValidationStatusChip validation={dataset.validation} />
                      ) : (
                        <Typography variant='body2' color='text.secondary'>
                          {t('validation.none')}
                        </Typography>
                      )}
                    </TableCell>
                  )}
                  <TableCell>
                    {dataset.expires_at != null
                      ? formatDateShort(dataset.expires_at)
                      : t('never')}
                  </TableCell>
                  <TableCell>
                    <Box
                      sx={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                        gap: 0.5,
                      }}
                    >
                      <DatasetInfoButton
                        dataset={dataset}
                        onValidate={
                          canValidate
                            ? () => {
                                handleValidate(dataset.id);
                              }
                            : undefined
                        }
                        isValidating={validatingId === dataset.id}
                      />
                      <Tooltip title={t('delete')}>
                        <IconButton
                          color='error'
                          size='small'
                          aria-label={t('deleteFor', {
                            name: dataset.filename,
                          })}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelected(dataset);
                            setDeleteOpen(true);
                          }}
                          data-testid='garageRowDeleteButton'
                        >
                          <DeleteOutlined fontSize='small' />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  </TableCell>
                </TableRow>
              ))}
              {datasets?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={canValidate ? 5 : 4} align='center'>
                    <Typography color='text.secondary' sx={{ py: 4 }}>
                      {t('empty')}
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>

        <DeleteDatasetDialog
          open={deleteOpen}
          datasetName={selected?.filename ?? ''}
          isDeleting={isDeleting}
          onCancel={() => {
            setDeleteOpen(false);
          }}
          onConfirm={handleDelete}
        />

        <UploadDatasetDialog
          open={uploadOpen}
          canValidate={canValidate}
          validateByDefault={preferences?.auto_validate === true}
          onClose={() => {
            setUploadOpen(false);
          }}
          onDatasetCreated={(dataset) => {
            mutate(
              (current) => [
                dataset,
                ...(current ?? []).filter((item) => item.id !== dataset.id),
              ],
              { revalidate: false },
            ).catch(() => undefined);
          }}
          onDatasetDiscarded={() => {
            mutate().catch(() => undefined);
          }}
          onUploaded={(datasetId) => {
            setUploadOpen(false);
            router.push(datasetHref(datasetId));
          }}
        />
      </AccountSectionContainer>
    </>
  );
}
