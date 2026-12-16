'use client';

import React, { useMemo } from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import { KeyboardDoubleArrowLeft } from '@mui/icons-material';
import { useTranslations } from 'next-intl';
import NestedCheckboxList, {
  type CheckboxStructure,
} from '../NestedCheckboxList';
import { SearchHeader } from '../../styles/Filters.styles';

// ─── Filter State Types ──────────────────────────────────────────────────────

export interface GbfsMapFilters {
  showStations: boolean;
  showVirtualStations: boolean;
  showPhysicalStations: boolean;
  showVehicles: boolean;
  vehicleFormFactors: Record<string, boolean>;
  showGeofencing: boolean;
  showErrors: boolean;
}

export const defaultFilters: GbfsMapFilters = {
  showStations: true,
  showVirtualStations: true,
  showPhysicalStations: true,
  showVehicles: true,
  vehicleFormFactors: {
    bicycle: true,
    scooter: true,
    scooter_standing: true,
    scooter_seated: true,
    car: true,
    moped: true,
    cargo_bicycle: true,
    other: true,
  },
  showGeofencing: true,
  showErrors: true,
};

const formFactorLabel = (ff: string): string => {
  const words = ff.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// ─── Component ───────────────────────────────────────────────────────────────

interface GbfsMapFilterPanelProps {
  filters: GbfsMapFilters;
  onFiltersChange: (filters: GbfsMapFilters) => void;
  availableFormFactors: string[];
  hasStations: boolean;
  hasPhysicalStations: boolean;
  hasVirtualStations: boolean;
  hasVehicles: boolean;
  hasGeofencing: boolean;
  hasErrors: boolean;
  onClose: () => void;
}

/**
 * The map's filters, styled like the feed detail page's full map: underlined
 * section headings over a checkbox list.
 */
export function GbfsMapFilterPanel({
  filters,
  onFiltersChange,
  availableFormFactors,
  hasStations,
  hasPhysicalStations,
  hasVirtualStations,
  hasVehicles,
  hasGeofencing,
  hasErrors,
  onClose,
}: GbfsMapFilterPanelProps): React.ReactElement {
  const t = useTranslations('gbfsMap');

  const update = (partial: Partial<GbfsMapFilters>): void => {
    onFiltersChange({ ...filters, ...partial });
  };

  const stationItems = useMemo<CheckboxStructure[]>(
    () => [
      ...(hasPhysicalStations
        ? [
            {
              title: t('dockingStations'),
              type: 'checkbox' as const,
              checked: filters.showStations && filters.showPhysicalStations,
              props: { key: 'physical' },
            },
          ]
        : []),
      ...(hasVirtualStations
        ? [
            {
              title: t('virtualStations'),
              type: 'checkbox' as const,
              checked: filters.showStations && filters.showVirtualStations,
              props: { key: 'virtual' },
            },
          ]
        : []),
    ],
    [filters, hasPhysicalStations, hasVirtualStations, t],
  );

  const vehicleItems = useMemo<CheckboxStructure[]>(
    () =>
      availableFormFactors.map((ff) => ({
        title: formFactorLabel(ff),
        type: 'checkbox' as const,
        // A form factor the filters don't know yet is shown, not hidden.
        checked:
          filters.showVehicles && filters.vehicleFormFactors[ff] !== false,
        props: { key: ff },
      })),
    [filters, availableFormFactors],
  );

  const geofencingItems = useMemo<CheckboxStructure[]>(
    () => [
      {
        title: t('geofencingZones'),
        type: 'checkbox',
        checked: filters.showGeofencing,
      },
    ],
    [filters.showGeofencing, t],
  );

  const errorItems = useMemo<CheckboxStructure[]>(
    () => [
      {
        title: t('errorLocations'),
        type: 'checkbox',
        checked: filters.showErrors,
      },
    ],
    [filters.showErrors, t],
  );

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        boxSizing: 'border-box',
        overflowY: 'auto',
        px: 2,
        pb: 2,
        backgroundColor: 'background.paper',
      }}
    >
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', pt: 1 }}>
        <Tooltip
          title={t('hideFilters')}
          placement='left'
          // Inside the map, so it shows in full screen too.
          slotProps={{ popper: { disablePortal: true } }}
        >
          <IconButton
            size='small'
            onClick={onClose}
            aria-label={t('hideFilters')}
          >
            <KeyboardDoubleArrowLeft fontSize='small' />
          </IconButton>
        </Tooltip>
      </Box>

      {/* Errors first: this map is mostly read for its validation. */}
      {hasErrors && (
        <>
          <SearchHeader variant='h6' className='no-collapse'>
            {t('validationErrors')}
          </SearchHeader>
          <NestedCheckboxList
            checkboxData={errorItems}
            onCheckboxChange={(items) => {
              update({ showErrors: items[0]?.checked ?? true });
            }}
          />
        </>
      )}

      {hasStations && stationItems.length > 0 && (
        <>
          <SearchHeader variant='h6' className='no-collapse'>
            {t('stations')}
          </SearchHeader>
          <NestedCheckboxList
            checkboxData={stationItems}
            onCheckboxChange={(items) => {
              const on = (key: string): boolean =>
                items.find((i) => i.props?.key === key)?.checked ?? true;
              update({
                showStations: true,
                showPhysicalStations: on('physical'),
                showVirtualStations: on('virtual'),
              });
            }}
          />
        </>
      )}

      {hasVehicles && vehicleItems.length > 0 && (
        <>
          <SearchHeader variant='h6' className='no-collapse'>
            {t('vehicles')}
          </SearchHeader>
          <NestedCheckboxList
            checkboxData={vehicleItems}
            onCheckboxChange={(items) => {
              const next = { ...filters.vehicleFormFactors };
              for (const item of items) {
                const key = item.props?.key;
                if (key != null) next[key] = item.checked;
              }
              update({ showVehicles: true, vehicleFormFactors: next });
            }}
          />
        </>
      )}

      {hasGeofencing && (
        <>
          <SearchHeader variant='h6' className='no-collapse'>
            {t('geofencing')}
          </SearchHeader>
          <NestedCheckboxList
            checkboxData={geofencingItems}
            onCheckboxChange={(items) => {
              update({ showGeofencing: items[0]?.checked ?? true });
            }}
          />
        </>
      )}
    </Box>
  );
}
