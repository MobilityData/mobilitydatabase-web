'use client';

import { Button } from '@mui/material';
import MapOutlinedIcon from '@mui/icons-material/MapOutlined';
import { useTranslations } from 'next-intl';
import { Link } from '../../../../i18n/navigation';
import { useUserFeatureFlags } from '../../../hooks/useUserFeatureFlags';
import { useAuthSession } from '../../../components/AuthSessionProvider';
import { GARAGE_TARGET } from '../../../constants/Navigation';

/**
 * Opens a catalog GTFS dataset in the Garage viewer, which converts it on
 * first use. Only shown to signed-in users with the Garage enabled: guests
 * (anonymous sessions) and visitors without a session never see it, whatever
 * the feature flag says.
 */
export default function ClientBrowseFeedButton({
  feedId,
  datasetId,
}: {
  feedId: string;
  datasetId: string;
}): React.ReactElement | null {
  const t = useTranslations('feeds');
  const { isAuthenticated } = useAuthSession();
  const {
    flags: { isGarageEnabled },
    isResolved,
  } = useUserFeatureFlags();

  if (!isAuthenticated || !isResolved || !isGarageEnabled) {
    return null;
  }

  return (
    <Button
      disableElevation
      variant='contained'
      component={Link}
      href={`${GARAGE_TARGET}/feeds/${encodeURIComponent(feedId)}/${encodeURIComponent(datasetId)}`}
      id='browse-feed-button'
      endIcon={<MapOutlinedIcon />}
    >
      {t('browseFeed')}
    </Button>
  );
}
