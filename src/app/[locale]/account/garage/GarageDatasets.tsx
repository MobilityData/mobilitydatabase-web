'use client';

import * as React from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { useTranslations } from 'next-intl';
import {
  Alert,
  Button,
  IconButton,
  Link,
  Menu,
  MenuItem,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { FileUploadOutlined, MoreVert } from '@mui/icons-material';
import { Link as LocaleLink, useRouter } from '../../../../i18n/navigation';
import { useAuthSession } from '../../../components/AuthSessionProvider';
import { AccountSectionContainer } from '../AccountSectionContainer';
import {
  deleteUserDataset,
  getUserDatasets,
  GARAGE_DATASET_SWR_KEY,
  GARAGE_DATASETS_SWR_KEY,
  type UserDataset,
} from '../../../services/garage-service';
import { displayFormattedDate, formatDateShort } from '../../../utils/date';
import { ACCOUNT_GARAGE_TARGET } from '../../../constants/Navigation';
import DatasetStatusChip from './components/DatasetStatusChip';
import DeleteDatasetDialog from './components/DeleteDatasetDialog';
import UploadDatasetDialog from './components/UploadDatasetDialog';
import { datasetsRefreshInterval, formatFileSize } from './lib/garageDatasets';

export default function GarageDatasets(): React.ReactElement {
  const t = useTranslations('account.garage');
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
  const [menuAnchor, setMenuAnchor] = React.useState<HTMLElement | null>(null);
  // Kept after the menu and dialog close so their text doesn't change while
  // they fade out.
  const [selected, setSelected] = React.useState<UserDataset | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);

  const datasetHref = (id: string): string =>
    `${ACCOUNT_GARAGE_TARGET}/${encodeURIComponent(id)}`;

  const handleMenuClose = (): void => {
    setMenuAnchor(null);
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
    <AccountSectionContainer
      title={t('title')}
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
                <Typography fontWeight={600}>{t('columns.status')}</Typography>
              </TableCell>
              <TableCell sx={{ width: 100 }}>
                <Typography fontWeight={600}>{t('columns.size')}</Typography>
              </TableCell>
              <TableCell sx={{ width: 190 }}>
                <Typography fontWeight={600}>
                  {t('columns.uploaded')}
                </Typography>
              </TableCell>
              <TableCell sx={{ width: 130 }}>
                <Typography fontWeight={600}>{t('columns.expires')}</Typography>
              </TableCell>
              <TableCell sx={{ width: 56 }} aria-label={t('actions')} />
            </TableRow>
          </TableHead>
          <TableBody>
            {(datasets ?? []).map((dataset) => (
              <TableRow key={dataset.id} hover data-testid='garageDatasetRow'>
                <TableCell sx={{ overflowWrap: 'anywhere' }}>
                  <Link component={LocaleLink} href={datasetHref(dataset.id)}>
                    {dataset.filename}
                  </Link>
                </TableCell>
                <TableCell>
                  <DatasetStatusChip dataset={dataset} />
                </TableCell>
                <TableCell>{formatFileSize(dataset.size_bytes)}</TableCell>
                <TableCell>
                  {displayFormattedDate(dataset.created_at)}
                </TableCell>
                <TableCell>
                  {dataset.expires_at != null
                    ? formatDateShort(dataset.expires_at)
                    : t('never')}
                </TableCell>
                <TableCell sx={{ textAlign: 'right' }}>
                  <IconButton
                    size='small'
                    aria-label={t('actionsFor', { name: dataset.filename })}
                    onClick={(event) => {
                      setMenuAnchor(event.currentTarget);
                      setSelected(dataset);
                    }}
                  >
                    <MoreVert fontSize='small' />
                  </IconButton>
                </TableCell>
              </TableRow>
            ))}
            {datasets?.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} align='center'>
                  <Typography color='text.secondary' sx={{ py: 4 }}>
                    {t('empty')}
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Menu
        anchorEl={menuAnchor}
        open={menuAnchor !== null}
        onClose={handleMenuClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem
          onClick={() => {
            handleMenuClose();
            if (selected !== null) {
              router.push(datasetHref(selected.id));
            }
          }}
        >
          {t('open')}
        </MenuItem>
        <MenuItem
          onClick={() => {
            handleMenuClose();
            setDeleteOpen(true);
          }}
          sx={{ color: 'error.main' }}
        >
          {t('delete')}
        </MenuItem>
      </Menu>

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
  );
}
