'use client';

import * as React from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { useTranslations } from 'next-intl';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  IconButton,
  LinearProgress,
  Link,
  Skeleton,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  ArrowBack,
  DeleteOutlined,
  MapOutlined,
  OpenInNewOutlined,
} from '@mui/icons-material';
import { Link as LocaleLink, useRouter } from '../../../i18n/navigation';
import { useAuthSession } from '../../components/AuthSessionProvider';
import { AccountSectionContainer } from '../account/AccountSectionContainer';
import {
  deleteUserDataset,
  GARAGE_DATASET_SWR_KEY,
  GARAGE_DATASETS_SWR_KEY,
  getUserDataset,
  type UserDataset,
} from '../../services/garage-service';
import { displayFormattedDate, formatDateShort } from '../../utils/date';
import { GARAGE_TARGET } from '../../constants/Navigation';
import CopyUrlButton from './components/CopyUrlButton';
import DatasetStatusChip from './components/DatasetStatusChip';
import DeleteDatasetDialog from './components/DeleteDatasetDialog';
import { datasetRefreshInterval, formatFileSize } from './lib/garageDatasets';

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        gap: { xs: 0, sm: 2 },
        py: 0.75,
      }}
    >
      <Typography
        variant='body2'
        color='text.secondary'
        sx={{ width: { sm: 160 }, flexShrink: 0 }}
      >
        {label}
      </Typography>
      <Typography
        component='div'
        variant='body2'
        sx={{ overflowWrap: 'anywhere' }}
      >
        {children}
      </Typography>
    </Box>
  );
}

function FileUrlActions({
  url,
  name,
}: {
  url: string;
  name: string;
}): React.ReactElement {
  const t = useTranslations('garage.detail');
  return (
    <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
      <CopyUrlButton url={url} label={`${t('copyUrl')}: ${name}`} />
      <Tooltip title={t('openUrl')}>
        <IconButton
          color='primary'
          component='a'
          href={url}
          target='_blank'
          rel='noreferrer'
          aria-label={`${t('openUrl')}: ${name}`}
        >
          <OpenInNewOutlined fontSize='small' />
        </IconButton>
      </Tooltip>
    </Box>
  );
}

function DatasetProgress({
  dataset,
}: {
  dataset: UserDataset;
}): React.ReactElement | null {
  const t = useTranslations('garage.detail');
  switch (dataset.status) {
    case 'pending_upload':
      return (
        <Alert severity='info' sx={{ mt: 2 }}>
          {t('pendingUploadHint')}
        </Alert>
      );
    case 'running':
      return (
        <Box sx={{ mt: 2 }} data-testid='garageDatasetProgress'>
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              mb: 1,
              gap: 2,
            }}
          >
            <Typography variant='body2'>
              {dataset.phase ?? t('runningHint')}
            </Typography>
            {dataset.progress != null && (
              <Typography variant='body2' color='text.secondary'>
                {dataset.progress}%
              </Typography>
            )}
          </Box>
          <LinearProgress
            aria-label={t('progress')}
            variant={dataset.progress != null ? 'determinate' : 'indeterminate'}
            value={dataset.progress ?? 0}
          />
          {dataset.phase != null && (
            <Typography variant='body2' color='text.secondary' sx={{ mt: 1 }}>
              {t('runningHint')}
            </Typography>
          )}
        </Box>
      );
    case 'failed':
      return (
        <Alert severity='error' sx={{ mt: 2 }}>
          <AlertTitle>{t('failedTitle')}</AlertTitle>
          {dataset.error ?? t('failedFallback')}
        </Alert>
      );
    case 'ready':
      return null;
  }
}

export default function GarageDatasetDetail({
  datasetId,
}: {
  datasetId: string;
}): React.ReactElement {
  const t = useTranslations('garage');
  const { isAuthenticated, uid } = useAuthSession();
  const router = useRouter();
  const { mutate: mutateCache } = useSWRConfig();
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const {
    data: dataset,
    error: loadError,
    isLoading,
  } = useSWR(
    isAuthenticated && uid != null
      ? [GARAGE_DATASET_SWR_KEY, uid, datasetId]
      : null,
    async ([, , id]: [string, string, string]) => await getUserDataset(id),
    {
      // A dataset being deleted is about to be gone: polling it would flash
      // "not found" before the page navigates away.
      refreshInterval: (current) =>
        isDeleting ? 0 : datasetRefreshInterval(current),
    },
  );

  const handleDelete = (): void => {
    setIsDeleting(true);
    deleteUserDataset(datasetId)
      .then(async () => {
        await mutateCache<UserDataset[]>(
          [GARAGE_DATASETS_SWR_KEY, uid],
          (current) => current?.filter((item) => item.id !== datasetId),
          { revalidate: false },
        );
        router.push(GARAGE_TARGET);
        await mutateCache([GARAGE_DATASET_SWR_KEY, uid, datasetId], undefined, {
          revalidate: false,
        });
      })
      .catch(() => {
        setIsDeleting(false);
        setActionError(t('deleteError'));
      });
  };

  const backButton = (
    <Button
      component={LocaleLink}
      href={GARAGE_TARGET}
      startIcon={<ArrowBack />}
      sx={{ mb: 2 }}
    >
      {t('detail.back')}
    </Button>
  );

  if (dataset === undefined) {
    return (
      <Box>
        {backButton}
        <AccountSectionContainer loading={isLoading}>
          {loadError !== undefined ? (
            <Alert severity='error'>{t('detail.loadError')}</Alert>
          ) : (
            <>
              <Skeleton variant='text' width='40%' height={40} />
              <Skeleton variant='text' width='60%' />
              <Skeleton variant='text' width='50%' />
            </>
          )}
        </AccountSectionContainer>
      </Box>
    );
  }

  if (dataset === null) {
    return (
      <Box>
        {backButton}
        <AccountSectionContainer>
          <Alert severity='warning'>{t('detail.notFound')}</Alert>
        </AccountSectionContainer>
      </Box>
    );
  }

  const files = dataset.status === 'ready' ? dataset.files : undefined;

  return (
    <Box>
      {backButton}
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

      <AccountSectionContainer
        title={dataset.filename}
        sx={{ '& .MuiTypography-sectionTitle': { overflowWrap: 'anywhere' } }}
        action={
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {files != null && (
              <Button
                variant='contained'
                startIcon={<MapOutlined />}
                component={LocaleLink}
                href={`${GARAGE_TARGET}/${encodeURIComponent(dataset.id)}/browse`}
                data-testid='garageBrowseDatasetButton'
              >
                {t('detail.browse')}
              </Button>
            )}
            <Button
              variant='outlined'
              color='error'
              startIcon={<DeleteOutlined />}
              onClick={() => {
                setDeleteOpen(true);
              }}
              data-testid='garageDeleteDatasetButton'
            >
              {t('delete')}
            </Button>
          </Box>
        }
      >
        <DatasetStatusChip dataset={dataset} />
        <DatasetProgress dataset={dataset} />
        <Box sx={{ mt: 2 }}>
          <DetailRow label={t('columns.size')}>
            {formatFileSize(dataset.size_bytes)}
          </DetailRow>
          <DetailRow label={t('columns.uploaded')}>
            {displayFormattedDate(dataset.created_at)}
          </DetailRow>
          <DetailRow label={t('columns.expires')}>
            {dataset.expires_at != null
              ? formatDateShort(dataset.expires_at)
              : t('never')}
          </DetailRow>
          <DetailRow label={t('detail.datasetId')}>{dataset.id}</DetailRow>
        </Box>
      </AccountSectionContainer>

      {files != null && (
        <AccountSectionContainer
          title={t('detail.filesTitle')}
          subtitle={t('detail.filesSubtitle')}
          sx={{ mt: 3 }}
        >
          <TableContainer
            sx={{ backgroundColor: 'background.default', borderRadius: 1 }}
          >
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>
                    <Typography fontWeight={600}>{t('detail.file')}</Typography>
                  </TableCell>
                  <TableCell sx={{ width: 112 }} aria-label={t('actions')} />
                </TableRow>
              </TableHead>
              <TableBody>
                <TableRow hover>
                  <TableCell sx={{ overflowWrap: 'anywhere' }}>
                    <Link
                      href={files.manifest_url}
                      target='_blank'
                      rel='noreferrer'
                    >
                      manifest.json
                    </Link>
                    <Typography
                      component='span'
                      variant='body2'
                      color='text.secondary'
                      sx={{ ml: 1 }}
                    >
                      {t('detail.manifest')}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <FileUrlActions
                      url={files.manifest_url}
                      name='manifest.json'
                    />
                  </TableCell>
                </TableRow>
                {files.files.map((file) => (
                  <TableRow key={file.url} hover data-testid='garageFileRow'>
                    <TableCell sx={{ overflowWrap: 'anywhere' }}>
                      <Link href={file.url} target='_blank' rel='noreferrer'>
                        {file.filename}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <FileUrlActions url={file.url} name={file.filename} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </AccountSectionContainer>
      )}

      <DeleteDatasetDialog
        open={deleteOpen}
        datasetName={dataset.filename}
        isDeleting={isDeleting}
        onCancel={() => {
          setDeleteOpen(false);
        }}
        onConfirm={handleDelete}
      />
    </Box>
  );
}
