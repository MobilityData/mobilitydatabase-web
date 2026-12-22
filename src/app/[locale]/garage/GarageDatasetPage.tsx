'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import useSWR, { useSWRConfig } from 'swr';
import { useTranslations } from 'next-intl';
import {
  Alert,
  Box,
  Button,
  Skeleton,
  Snackbar,
  Typography,
} from '@mui/material';
import { ArrowBack } from '@mui/icons-material';
import { Link as LocaleLink, useRouter } from '../../../i18n/navigation';
import { useAuthSession } from '../../components/AuthSessionProvider';
import { AccountSectionContainer } from '../account/AccountSectionContainer';
import {
  deleteUserDataset,
  GARAGE_DATASET_SWR_KEY,
  GARAGE_DATASETS_SWR_KEY,
  getUserDataset,
  type UserDataset,
  validateUserDataset,
} from '../../services/garage-service';
import { GARAGE_TARGET } from '../../constants/Navigation';
import DatasetInfoButton from './components/DatasetInfoButton';
import DeleteDatasetDialog from './components/DeleteDatasetDialog';
import { datasetRefreshInterval } from './lib/garageDatasets';
import { useGaragePreferences } from './lib/useGaragePreferences';

const GarageDatasetViewer = dynamic(
  async () => await import('./components/GarageDatasetViewer'),
  {
    ssr: false,
    loading: () => <Skeleton variant='rounded' height='75vh' />,
  },
);

/**
 * One of the user's Garage datasets, opened in the viewer. A dataset still
 * uploading or converting shows its progress there and opens once it is
 * ready, so an upload can land here straight away.
 */
export default function GarageDatasetPage({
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
  const [isValidating, setIsValidating] = React.useState(false);
  const { canValidate } = useGaragePreferences();

  // While the dataset uploads or converts, the viewer polls it and hands each
  // state over through `handleUserDataset`; once it is converted, this polls
  // it while its validation is under way.
  const {
    data: dataset,
    error: loadError,
    isLoading,
    mutate,
  } = useSWR(
    isAuthenticated && uid != null
      ? [GARAGE_DATASET_SWR_KEY, uid, datasetId]
      : null,
    async ([, , id]: [string, string, string]) => await getUserDataset(id),
    { refreshInterval: datasetRefreshInterval },
  );

  const isDeletingRef = React.useRef(false);
  isDeletingRef.current = isDeleting;
  const handleUserDataset = React.useCallback(
    (polled: UserDataset | null): void => {
      // A dataset being deleted is about to be gone: showing that would flash
      // "not found" before the page navigates away.
      if (isDeletingRef.current) {
        return;
      }
      mutate(polled, { revalidate: false }).catch(() => undefined);
    },
    [mutate],
  );

  const handleValidate = (): void => {
    setIsValidating(true);
    validateUserDataset(datasetId)
      .then(async (validated) => {
        await mutate(validated, { revalidate: false });
      })
      .catch(() => {
        setActionError(t('validation.validateError'));
      })
      .finally(() => {
        setIsValidating(false);
      });
  };

  const handleDelete = (): void => {
    isDeletingRef.current = true;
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
        isDeletingRef.current = false;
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
      {t('viewer.back')}
    </Button>
  );

  if (dataset == null) {
    let message: React.ReactNode = (
      <>
        <Skeleton variant='text' width='40%' height={40} />
        <Skeleton variant='rounded' height={240} sx={{ mt: 2 }} />
      </>
    );
    if (loadError !== undefined) {
      message = <Alert severity='error'>{t('viewer.loadError')}</Alert>;
    } else if (dataset === null) {
      message = <Alert severity='warning'>{t('viewer.notFound')}</Alert>;
    }
    return (
      <Box>
        {backButton}
        <AccountSectionContainer loading={isLoading}>
          {message}
        </AccountSectionContainer>
      </Box>
    );
  }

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
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mb: 1 }}>
        <Typography
          component='h1'
          variant='h5'
          color='primary'
          sx={{ fontWeight: 'bold', overflowWrap: 'anywhere' }}
        >
          {dataset.filename}
        </Typography>
        <DatasetInfoButton
          dataset={dataset}
          align='left'
          onDelete={() => {
            setDeleteOpen(true);
          }}
          onValidate={canValidate ? handleValidate : undefined}
          isValidating={isValidating}
        />
      </Box>
      <GarageDatasetViewer
        kind='user'
        datasetId={dataset.id}
        description={dataset.filename}
        onUserDataset={handleUserDataset}
      />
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
