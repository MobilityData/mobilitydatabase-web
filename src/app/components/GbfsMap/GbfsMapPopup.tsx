'use client';

// What opens when a station, vehicle or zone is clicked on the map: a small
// card with the essentials (what it is, can I get a bike, is anything
// wrong). "Details" and the error count open the rest in place, one at a
// time, and "View raw data" at the bottom shows the GBFS record.

import {
  Block,
  CheckCircleOutline,
  ChevronRight,
  Close,
  ExpandLess,
  ExpandMore,
} from '@mui/icons-material';
import {
  Box,
  Button,
  ButtonBase,
  Collapse,
  GlobalStyles,
  IconButton,
  Tab,
  Tabs,
  Typography,
  keyframes,
} from '@mui/material';
import { useTranslations } from 'next-intl';
import React, { type ReactElement, useEffect, useRef, useState } from 'react';
import { Popup, useMap } from 'react-map-gl/maplibre';
import type {
  GbfsPricingPlan,
  GbfsVehicleType,
} from '../../services/gbfs/gbfs-feed-types';
import {
  GEOFENCE_RULE_COLORS,
  mapIconUrl,
} from '../GbfsVisualizationMap.layers';
import {
  type PopupError,
  groupErrors,
  parseErrors,
  rawData,
  stationFacts,
  vehicleFacts,
  vehicleNoun,
  zoneRules,
  zoneVerdict,
} from './popupFacts';
import type { GbfsPopupData, GbfsPopupItem, MapErrorDetails } from './types';

export type { GbfsPopupData, GbfsPopupItem } from './types';

interface GbfsMapPopupProps {
  popupData: GbfsPopupData;
  pricingPlans: GbfsPricingPlan[];
  /** Names the vehicle types of stations and vehicles. */
  vehicleTypes?: GbfsVehicleType[];
  onClose: () => void;
  onViewError?: (details: MapErrorDetails) => void;
}

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const popIn = keyframes`
  from { opacity: 0; transform: translateY(4px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
`;
const fadeIn = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;

/**
 * The popup box on the theme: the card lays itself out, 6px radius, page
 * background, tip to match. Popups render inside the map, outside MUI's
 * tree, so this is a global rule scoped by class.
 */
const POPUP_STYLES = (
  <GlobalStyles
    styles={{
      '.gbfs-popup .maplibregl-popup-content': {
        padding: 0,
        borderRadius: '6px',
        background: 'var(--mui-palette-background-default)',
        color: 'var(--mui-palette-text-primary)',
      },
      '.gbfs-popup.maplibregl-popup-anchor-bottom .maplibregl-popup-tip': {
        borderTopColor: 'var(--mui-palette-background-default)',
      },
      '.gbfs-popup.maplibregl-popup-anchor-top .maplibregl-popup-tip': {
        borderBottomColor: 'var(--mui-palette-background-default)',
      },
    }}
  />
);

const ZONE_DOT: Record<ReturnType<typeof zoneVerdict>, string> = {
  allowed: '#388e3c',
  restricted: '#e65100',
  forbidden: '#d32f2f',
  parking: GEOFENCE_RULE_COLORS.station_parking,
};

type Open = 'details' | 'errors' | null;

interface CardContent {
  icon: string | null;
  dot: string | null;
  title: string;
  summary: string;
  details: ReactElement | null;
  raw: string;
}

// ─── Main Popup Component ────────────────────────────────────────────────────

export function GbfsMapPopup({
  popupData,
  pricingPlans,
  vehicleTypes = [],
  onClose,
  onViewError,
}: GbfsMapPopupProps): ReactElement {
  const t = useTranslations('gbfsMap');
  const tp = useTranslations('gbfsMap.popup');

  // Stations, vehicles and zones are cards (tabs when several overlap); the
  // errors at the spot belong to the station or vehicle there.
  const cards = popupData.items.filter((i) => i.type !== 'error');
  const errorItem = popupData.items.find((i) => i.type === 'error');
  const errors = parseErrors(errorItem?.properties);
  const [tab, setTab] = useState(0);
  const card: GbfsPopupItem | undefined =
    cards[Math.min(tab, cards.length - 1)];
  const errorsHere = card == null || card.type !== 'geofencing' ? errors : [];

  const [open, setOpen] = useState<Open>(
    popupData.focus === 'errors' || card == null ? 'errors' : null,
  );
  const [rawOpen, setRawOpen] = useState(false);
  const toggle = (what: Exclude<Open, null>): void => {
    setOpen((o) => (o === what ? null : what));
  };

  // The card grows upward from the marker. When it would pass the top of
  // the map, nudge the map down so all of it stays in view.
  const { current: mapRef } = useMap();
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const map = mapRef?.getMap();
    if (map == null) return;
    const fit = (): void => {
      // Never interrupt a flight (e.g. "See on map"): wait for it to land.
      if (map.isMoving()) {
        void map.once('moveend', fit);
        return;
      }
      const card = cardRef.current;
      if (card == null) return;
      const margin = 12;
      const over =
        map.getContainer().getBoundingClientRect().top +
        margin -
        card.getBoundingClientRect().top;
      if (over > 0) map.panBy([0, -over], { duration: 200 });
    };
    const id = window.setTimeout(fit, 200); // after the sections open
    return () => {
      window.clearTimeout(id);
      map.off('moveend', fit);
    };
  }, [open, rawOpen, tab]);

  const content =
    card != null
      ? cardContent(card, { t, tp, vehicleTypes, pricingPlans })
      : {
          icon: null,
          dot: null,
          title: tp('errorsHere', { count: errors.length }),
          summary: '',
          details: null,
          raw: rawData(errorItem?.properties ?? {}),
        };

  return (
    <Popup
      longitude={popupData.longitude}
      latitude={popupData.latitude}
      anchor='bottom'
      offset={14}
      closeButton={false}
      closeOnClick={false}
      onClose={onClose}
      maxWidth='300px'
      className='gbfs-popup'
    >
      {POPUP_STYLES}
      <Box
        ref={cardRef}
        data-testid='gbfs-map-popup'
        sx={{
          width: 272,
          transformOrigin: 'bottom center',
          animation: `${popIn} 180ms ${EASE_OUT} both`,
          '@media (prefers-reduced-motion: reduce)': {
            animation: `${fadeIn} 120ms ${EASE_OUT} both`,
          },
        }}
      >
        {cards.length > 1 && (
          <Tabs
            value={Math.min(tab, cards.length - 1)}
            onChange={(_, v: number) => {
              setTab(v);
              setOpen(null);
              setRawOpen(false);
            }}
            variant='fullWidth'
            sx={{
              minHeight: 34,
              borderBottom: 1,
              borderColor: 'divider',
              '& .MuiTab-root': {
                minHeight: 34,
                py: 0.5,
                textTransform: 'capitalize',
              },
            }}
          >
            {cards.map((c, i) => (
              <Tab
                key={i}
                value={i}
                label={
                  c.type === 'station'
                    ? t('tabStation')
                    : c.type === 'vehicle'
                      ? t('tabVehicle')
                      : t('tabZone')
                }
              />
            ))}
          </Tabs>
        )}

        <Box sx={{ p: 1.5 }}>
          {/* What it is */}
          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
            {content.icon != null && (
              <Box
                component='img'
                alt=''
                src={mapIconUrl(content.icon)}
                sx={{ width: 20, height: 20, flexShrink: 0 }}
              />
            )}
            <Typography
              variant='subtitle2'
              component='h3'
              sx={{
                fontWeight: 700,
                flex: 1,
                minWidth: 0,
                lineHeight: 1.35,
                overflowWrap: 'anywhere',
                color: card == null ? 'error.main' : 'text.primary',
              }}
            >
              {content.title}
            </Typography>
            <IconButton
              size='small'
              aria-label={tp('close')}
              onClick={onClose}
              sx={{ p: 0.25, mt: -0.25, color: 'text.secondary' }}
            >
              <Close fontSize='small' />
            </IconButton>
          </Box>

          {/* The one line that matters */}
          {content.summary !== '' && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                mt: 0.5,
                pl: content.icon != null ? 3.5 : 0,
              }}
            >
              {content.dot != null && (
                <Box
                  sx={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    flexShrink: 0,
                    backgroundColor: content.dot,
                  }}
                />
              )}
              <Typography variant='body2'>{content.summary}</Typography>
            </Box>
          )}

          {/* The rest, one at a time */}
          {(content.details != null || errorsHere.length > 0) &&
            card != null && (
              <Box
                sx={{
                  mt: 1.25,
                  pt: 1,
                  borderTop: '1px solid',
                  borderColor: 'divider',
                  display: 'flex',
                  gap: 0.5,
                }}
              >
                {content.details != null && (
                  <Button
                    size='small'
                    variant='text'
                    color='inherit'
                    aria-expanded={open === 'details'}
                    endIcon={
                      open === 'details' ? <ExpandLess /> : <ExpandMore />
                    }
                    onClick={() => {
                      toggle('details');
                    }}
                    sx={{ minWidth: 0, px: 1 }}
                  >
                    {tp('details')}
                  </Button>
                )}
                {errorsHere.length > 0 && (
                  <Button
                    size='small'
                    variant='text'
                    color='error'
                    aria-expanded={open === 'errors'}
                    endIcon={
                      open === 'errors' ? <ExpandLess /> : <ExpandMore />
                    }
                    onClick={() => {
                      toggle('errors');
                    }}
                    sx={{ minWidth: 0, px: 1, ml: 'auto' }}
                  >
                    {tp('errors', { count: errorsHere.length })}
                  </Button>
                )}
              </Box>
            )}

          <Collapse in={open === 'details'} timeout={180} unmountOnExit>
            <Box sx={{ pt: 1 }}>{content.details}</Box>
          </Collapse>
          <Collapse
            in={open === 'errors' && errorsHere.length > 0}
            timeout={180}
            unmountOnExit
          >
            <ErrorList
              errors={errorsHere}
              onViewError={onViewError}
              feedLabel={tp('feed')}
            />
          </Collapse>

          {/* The GBFS record itself */}
          <Box
            sx={{
              mt: 1,
              pt: 0.5,
              borderTop: '1px solid',
              borderColor: 'divider',
            }}
          >
            <ButtonBase
              aria-expanded={rawOpen}
              onClick={() => {
                setRawOpen((o) => !o);
              }}
              sx={{
                width: '100%',
                justifyContent: 'space-between',
                py: 0.5,
                px: 0.5,
                borderRadius: '6px',
                '&:hover': { backgroundColor: 'action.hover' },
              }}
            >
              <Typography variant='caption' sx={{ fontWeight: 700 }}>
                {t('viewRawData')}
              </Typography>
              {rawOpen ? (
                <ExpandLess fontSize='small' />
              ) : (
                <ExpandMore fontSize='small' />
              )}
            </ButtonBase>
            <Collapse in={rawOpen} timeout={180} unmountOnExit>
              <Box
                component='pre'
                sx={{
                  m: 0,
                  mt: 0.5,
                  p: 1,
                  maxHeight: 220,
                  overflow: 'auto',
                  fontSize: 11,
                  borderRadius: '6px',
                  backgroundColor: 'background.paper',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-all',
                }}
              >
                {content.raw}
              </Box>
            </Collapse>
          </Box>
        </Box>
      </Box>
    </Popup>
  );
}

// ─── Card content per kind ───────────────────────────────────────────────────

type Translate = ReturnType<typeof useTranslations>;

function cardContent(
  card: GbfsPopupItem,
  {
    t,
    tp,
    vehicleTypes,
    pricingPlans,
  }: {
    t: Translate;
    tp: Translate;
    vehicleTypes: GbfsVehicleType[];
    pricingPlans: GbfsPricingPlan[];
  },
): CardContent {
  const p = card.properties;

  if (card.type === 'station') {
    const s = stationFacts(p, vehicleTypes);
    const out = !s.renting || !s.installed;
    return {
      icon: s.isVirtual ? 'virtual-station' : 'station',
      dot: null,
      title: s.name ?? t('unknownStation'),
      summary: out
        ? tp('notRentingNow')
        : [
            s.bikes != null
              ? tp(
                  vehicleNoun(vehicleTypes) === 'bike' ? 'bikes' : 'vehicles',
                  {
                    count: s.bikes,
                  },
                )
              : null,
            s.docks != null ? tp('docksFree', { count: s.docks }) : null,
          ]
            .filter((x): x is string => x != null)
            .join(' · '),
      details: (
        <Box>
          {s.capacity != null && (
            <Row
              label={t('capacity')}
              value={tp('docks', { count: s.capacity })}
            />
          )}
          {s.types.map((type) => (
            <Row
              key={type.label}
              label={type.label}
              value={String(type.count)}
            />
          ))}
          <Row
            label={tp('status')}
            value={[
              s.renting ? t('renting') : tp('notRenting'),
              s.returning ? t('returning') : tp('notReturning'),
              s.installed ? null : tp('notInstalled'),
            ]
              .filter((x): x is string => x != null)
              .join(' · ')}
          />
          {s.address !== '' && <Row label={tp('address')} value={s.address} />}
        </Box>
      ),
      raw: rawData(p),
    };
  }

  if (card.type === 'vehicle') {
    const v = vehicleFacts(p, vehicleTypes);
    const plan = pricingPlans.find((pp) => pp.plan_id === v.pricingPlanId);
    return {
      icon: `vehicle-${v.formFactor}`,
      dot: null,
      title: v.label ?? t('vehicle'),
      summary: [
        v.disabled
          ? t('disabled')
          : v.reserved
            ? t('reserved')
            : t('available'),
        v.battery != null
          ? tp('batteryValue', { percent: Math.round(v.battery) })
          : null,
      ]
        .filter((x): x is string => x != null)
        .join(' · '),
      details:
        v.rangeKm != null || v.id !== '' || plan != null ? (
          <Box>
            {v.rangeKm != null && (
              <Row label={t('range')} value={`${v.rangeKm.toFixed(1)} km`} />
            )}
            {plan != null && (
              <Row
                label={t('pricingPlan')}
                value={`${plan.name} · ${plan.currency} ${plan.price}`}
              />
            )}
            {v.id !== '' && <Row label={tp('vehicleId')} value={v.id} />}
          </Box>
        ) : null,
      raw: rawData(p),
    };
  }

  // Geofencing zone: the first (highest-precedence) zone at the spot.
  const rules = zoneRules(p);
  const verdict = zoneVerdict(rules[0]);
  const others = (card.overlappingZones?.length ?? 1) - 1;
  const verdictLabel: Record<typeof verdict, string> = {
    allowed: tp('zoneAllowed'),
    restricted: tp('zoneRestricted'),
    forbidden: tp('zoneForbidden'),
    parking: tp('zoneParking'),
  };
  return {
    icon: null,
    dot: ZONE_DOT[verdict],
    title:
      typeof p.name === 'string' && p.name !== ''
        ? p.name
        : t('geofencingZone'),
    summary: verdictLabel[verdict],
    details: (
      <Box>
        {rules.length === 0 ? (
          <Typography variant='caption' color='text.secondary'>
            {t('noRules')}
          </Typography>
        ) : (
          rules.map((rule, i) => (
            <Box key={i} sx={{ py: 0.25 }}>
              <RuleRow
                label={t('rideStart')}
                allowed={rule.ride_start_allowed}
              />
              <RuleRow label={t('rideEnd')} allowed={rule.ride_end_allowed} />
              <RuleRow
                label={t('rideThrough')}
                allowed={rule.ride_through_allowed}
              />
              {rule.station_parking === true && (
                <RuleRow label={t('stationParking')} allowed />
              )}
            </Box>
          ))
        )}
        {others > 0 && (
          <Typography
            variant='caption'
            color='text.secondary'
            component='p'
            sx={{ mt: 0.5 }}
          >
            {tp('otherZones', { count: others })}
          </Typography>
        )}
      </Box>
    ),
    raw: rawData(p),
  };
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

function ErrorList({
  errors,
  onViewError,
  feedLabel,
}: {
  errors: PopupError[];
  onViewError?: (details: MapErrorDetails) => void;
  feedLabel: string;
}): ReactElement {
  const groups = groupErrors(errors);
  return (
    <Box sx={{ pt: 0.5, maxHeight: 240, overflowY: 'auto' }}>
      {groups.map((g) => {
        const label = (
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              variant='caption'
              component='div'
              sx={{ fontWeight: 700 }}
            >
              {g.field ?? feedLabel}
              {g.count > 1 && (
                <Box component='span' sx={{ color: 'error.main' }}>
                  {` ${g.count}×`}
                </Box>
              )}
            </Typography>
            <Typography
              variant='caption'
              component='div'
              color='text.secondary'
              noWrap
              title={g.message}
            >
              {g.message}
            </Typography>
          </Box>
        );
        const key = `${g.field ?? ''}|${g.message}`;
        const rowSx = {
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          textAlign: 'left',
          py: 0.75,
          px: 0.5,
          borderRadius: '6px',
        } as const;
        if (onViewError == null || g.first.fileName === '') {
          return (
            <Box key={key} sx={rowSx}>
              {label}
            </Box>
          );
        }
        return (
          <ButtonBase
            key={key}
            onClick={() => {
              onViewError({
                fileName: g.first.fileName,
                fileUrl: g.first.fileUrl !== '' ? g.first.fileUrl : undefined,
                error: {
                  keyword: g.first.keyword,
                  message: g.first.message,
                  instancePath: g.first.instancePath,
                },
              });
            }}
            sx={{ ...rowSx, '&:hover': { backgroundColor: 'action.hover' } }}
          >
            {label}
            <ChevronRight fontSize='small' sx={{ color: 'text.secondary' }} />
          </ButtonBase>
        );
      })}
    </Box>
  );
}

function Row({ label, value }: { label: string; value: string }): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        gap: 2,
        py: 0.25,
      }}
    >
      <Typography
        variant='caption'
        color='text.secondary'
        sx={{ flexShrink: 0 }}
      >
        {label}
      </Typography>
      <Typography
        variant='caption'
        sx={{ fontWeight: 700, textAlign: 'right', overflowWrap: 'anywhere' }}
      >
        {value}
      </Typography>
    </Box>
  );
}

function RuleRow({
  label,
  allowed,
}: {
  label: string;
  allowed: boolean;
}): ReactElement {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, py: 0.25 }}>
      {allowed ? (
        <CheckCircleOutline sx={{ fontSize: 14, color: 'success.main' }} />
      ) : (
        <Block sx={{ fontSize: 14, color: 'error.main' }} />
      )}
      <Typography variant='caption'>{label}</Typography>
    </Box>
  );
}

export default GbfsMapPopup;
