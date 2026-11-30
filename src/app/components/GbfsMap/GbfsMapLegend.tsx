'use client';

import React, { useMemo, useState } from 'react';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import { ExpandLess, ExpandMore } from '@mui/icons-material';
import { useTranslations } from 'next-intl';
import type { GbfsFeedData } from '../../services/gbfs/gbfs-feed-types';
import {
  ERROR_COLOR,
  GEOFENCE_RULE_COLORS,
  STATION_COLORS,
  mapIconUrl,
} from '../GbfsVisualizationMap.layers';

const formFactorLabel = (ff: string): string => {
  const words = ff.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function Row({
  mark,
  children,
  indent = false,
}: {
  mark: React.ReactNode;
  children: React.ReactNode;
  indent?: boolean;
}): React.ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        pl: indent ? 0.5 : 0,
        minHeight: indent ? 18 : 22,
      }}
    >
      <Box
        sx={{
          width: 20,
          display: 'flex',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {mark}
      </Box>
      <Typography variant='caption' sx={{ lineHeight: 1.3 }}>
        {children}
      </Typography>
    </Box>
  );
}

const Icon = ({ name }: { name: string }): React.ReactElement => (
  <Box
    component='img'
    alt=''
    src={mapIconUrl(name)}
    sx={{ width: 18, height: 18 }}
  />
);

const Swatch = ({
  color,
  round = false,
  outline,
  size = 10,
}: {
  color: string;
  round?: boolean;
  outline?: string;
  size?: number;
}): React.ReactElement => (
  <Box
    sx={{
      width: size,
      height: size,
      borderRadius: round ? '50%' : '3px',
      backgroundColor: color,
      border: outline != null ? `1.5px dashed ${outline}` : 'none',
    }}
  />
);

/** A marker with an error badge, as drawn on the map. */
const BadgedIcon = ({ name }: { name: string }): React.ReactElement => (
  <Box sx={{ position: 'relative', width: 20, height: 18 }}>
    <Icon name={name} />
    <Box
      sx={{
        position: 'absolute',
        top: -5,
        right: -5,
        width: 10,
        height: 10,
        borderRadius: '50%',
        backgroundColor: ERROR_COLOR,
        border: '1px solid #fff',
      }}
    ></Box>
  </Box>
);

interface GbfsMapLegendProps {
  feedData: GbfsFeedData;
  /** Vehicles drawn per form factor (after filters); only presence shows. */
  vehicleCounts: Record<string, number>;
  /** Validation errors drawn on the map; only presence shows. */
  errorCount: number;
}

/** Every kind of mark the map can draw, for the feed being shown. */
export function GbfsMapLegend({
  feedData,
  vehicleCounts,
  errorCount,
}: GbfsMapLegendProps): React.ReactElement {
  const t = useTranslations('gbfsMap');
  const [open, setOpen] = useState(true);

  const { docking, virtual, hasAreas } = useMemo(
    () => ({
      docking: feedData.stations.some((s) => s.is_virtual_station !== true),
      virtual: feedData.stations.some((s) => s.is_virtual_station === true),
      hasAreas: feedData.stations.some((s) => s.station_area != null),
    }),
    [feedData],
  );
  const zones = (feedData.geofencingZones?.features.length ?? 0) > 0;
  const vehicles = Object.entries(vehicleCounts)
    .filter(([, n]) => n > 0)
    .map(([ff]) => ff);

  return (
    <Box
      data-testid='gbfs-map-legend'
      sx={{
        // White in light mode; follows the theme in dark mode.
        backgroundColor: 'background.default',
        color: 'text.primary',
        borderRadius: '6px',
        border: '1px solid',
        borderColor: 'divider',
        px: 1.5,
        py: 1,
        maxHeight: 'calc(100% - 16px)',
        overflowY: 'auto',
        minWidth: 180,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Typography variant='caption' sx={{ fontWeight: 700 }}>
          {t('legend.title')}
        </Typography>
        <Tooltip
          title={open ? t('legend.hide') : t('legend.show')}
          placement='top'
          // Inside the map, so it shows in full screen too.
          slotProps={{ popper: { disablePortal: true } }}
        >
          <IconButton
            size='small'
            aria-expanded={open}
            aria-label={open ? t('legend.hide') : t('legend.show')}
            onClick={() => {
              setOpen((o) => !o);
            }}
            sx={{ p: 0.25 }}
          >
            {open ? (
              <ExpandMore fontSize='small' />
            ) : (
              <ExpandLess fontSize='small' />
            )}
          </IconButton>
        </Tooltip>
      </Box>

      {open && (
        <Box
          sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, mt: 0.5 }}
        >
          {docking && (
            <Row mark={<Icon name='station' />}>{t('dockingStations')}</Row>
          )}
          {virtual && (
            <Row mark={<Icon name='virtual-station' />}>
              {t('virtualStations')}
            </Row>
          )}
          {hasAreas && (
            <Row
              mark={
                <Swatch
                  color={`${STATION_COLORS.virtual}33`}
                  outline={STATION_COLORS.virtual}
                  size={14}
                />
              }
            >
              {t('legend.stationArea')}
            </Row>
          )}
          {vehicles.map((ff) => (
            <Row key={ff} mark={<Icon name={`vehicle-${ff}`} />}>
              {formFactorLabel(ff)}
            </Row>
          ))}
          {zones && (
            <>
              <Row
                mark={
                  <Swatch
                    color={GEOFENCE_RULE_COLORS.ride_allowed}
                    outline='#388e3c'
                    size={14}
                  />
                }
              >
                {t('legend.zoneAllowed')}
              </Row>
              <Row
                indent
                mark={
                  <Swatch
                    color={GEOFENCE_RULE_COLORS.ride_restricted}
                    outline='#e65100'
                    size={14}
                  />
                }
              >
                {t('legend.zoneRestricted')}
              </Row>
              <Row
                indent
                mark={
                  <Swatch
                    color={GEOFENCE_RULE_COLORS.ride_forbidden}
                    outline='#d32f2f'
                    size={14}
                  />
                }
              >
                {t('legend.zoneForbidden')}
              </Row>
              <Row
                indent
                mark={
                  <Swatch
                    color={GEOFENCE_RULE_COLORS.station_parking}
                    size={14}
                  />
                }
              >
                {t('legend.zoneParking')}
              </Row>
            </>
          )}
          {errorCount > 0 && (
            <Row mark={<BadgedIcon name='station' />}>
              {t('validationErrors')}
              <Box component='span' sx={{ color: 'text.secondary' }}>
                {` · ${t('legend.errorsHint')}`}
              </Box>
            </Row>
          )}
        </Box>
      )}
    </Box>
  );
}
