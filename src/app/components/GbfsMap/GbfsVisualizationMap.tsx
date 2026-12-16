'use client';

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import MapGL, {
  NavigationControl,
  Source,
  Layer,
  type MapRef,
} from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { StyleSpecification } from 'maplibre-gl';
import {
  Box,
  Button,
  IconButton,
  Skeleton,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Fullscreen,
  Close as CloseIcon,
  OpenInFull,
  Refresh as RefreshIcon,
  FilterList,
} from '@mui/icons-material';
import { useTranslations } from 'next-intl';
import { useMapConfig } from '../../hooks/useMapConfig';
import type { GbfsFeedData } from '../../services/gbfs/gbfs-feed-types';
import type { ValidationResult } from '../../store/gbfs-validator-reducer';
import {
  stationsToGeoJSON,
  vehiclesToGeoJSON,
  virtualStationAreasToGeoJSON,
  computeBoundsFromGeoJSON,
  knownFormFactor,
} from '../GbfsVisualizationMap.clustering';
import {
  coordinateKey,
  errorCountsByRecord,
  errorsByCoordinate,
  withErrorCounts,
} from './errorBadges';
import {
  makeStationsClusterLayer,
  makeStationsClusterCountLayer,
  makeStationsUnclusteredLayer,
  makeVehiclesClusterLayer,
  makeVehiclesClusterCountLayer,
  makeVehiclesUnclusteredLayer,
  VEHICLE_FORM_FACTOR_COLORS,
  STATION_COLORS,
  geofencingFillLayer,
  geofencingOutlineLayer,
  virtualStationAreaFillLayer,
  virtualStationAreaOutlineLayer,
  makeErrorBadgeLayers,
  badgeTargetLayer,
  ERROR_CLUSTER_PROPERTIES,
  registerMapIcons,
} from '../GbfsVisualizationMap.layers';
import { GbfsMapPopup } from './GbfsMapPopup';
import type { GbfsPopupData, GbfsPopupItem, MapErrorDetails } from './types';
import {
  GbfsMapFilterPanel,
  defaultFilters,
  type GbfsMapFilters,
} from './GbfsMapFilterPanel';
import { buildErrorGeoJSON } from '../../screens/GbfsValidator/mapErrorOverlay';
import { GbfsMapLegend } from './GbfsMapLegend';
import { hasPosition } from '../../services/gbfs/gbfs-feed-parser';

// Smaller than MapLibre's default (50) so a city zoomed out reads as several
// small clusters rather than one big one.
const CLUSTER_RADIUS = 36;
const CLUSTER_MAX_ZOOM = 14;

// ─── Props ───────────────────────────────────────────────────────────────────

export type { MapErrorDetails } from './types';

/** Imperative handle for controlling the map from parent components */
export interface GbfsMapHandle {
  /** Fly to a specific location and open an error popup */
  flyToError: (
    lat: number,
    lon: number,
    error: {
      keyword: string;
      message: string;
      instancePath: string;
      fileName: string;
      fileUrl?: string;
    },
  ) => void;
  /** Enter or leave full screen (the browser's, on the map container). */
  toggleFullscreen: () => void;
}

export interface GbfsVisualizationMapProps {
  feedData: GbfsFeedData | null;
  loading: boolean;
  error: string | null;
  validationResult?: ValidationResult;
  onRefresh?: () => void;
  onViewError?: (details: MapErrorDetails) => void;
  /** When this value changes a different feed is being shown — filters reset to defaults */
  feedUrl?: string | null;
  /** Override the map container height. Defaults to 400. Pass '100%' to fill parent. */
  height?: number | string;
  /**
   * Show the map's own full-screen button. A page that offers full screen
   * itself passes false; the exit button still shows while in full screen.
   */
  fullscreenControl?: boolean;
  /** Square corners, for a map that runs to the edges of its container. */
  square?: boolean;
  /**
   * Shows an expand button (top right) that opens the map in its own page.
   * Takes the place of the browser full-screen button.
   */
  onExpand?: () => void;
  /** Shows a close button (top right): the map is the expanded page. */
  onCollapse?: () => void;
  /** Open with the filters showing (on screens wide enough for both). */
  defaultFiltersOpen?: boolean;
}

// ─── Component ───────────────────────────────────────────────────────────────

// Stable across renders: react-map-gl compares these by reference, and a new
// style object makes MapLibre reload the style, which flickers every layer.
const INTERACTIVE_LAYER_IDS = [
  'stations-physical-unclustered',
  'stations-physical-cluster',
  'stations-virtual-unclustered',
  'stations-virtual-cluster',
  ...Object.keys(VEHICLE_FORM_FACTOR_COLORS).map(
    (ff) => `vehicles-unclustered-${ff}`,
  ),
  ...Object.keys(VEHICLE_FORM_FACTOR_COLORS).map(
    (ff) => `vehicles-cluster-${ff}`,
  ),
  'geofencing-fill',
  'virtual-station-areas-fill',
];

// The drawer curve: fast start, long gentle settle.
const EASE_DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)';

// Tooltips render inside the map, not in a portal on <body>: in full screen
// only the map's own subtree is on screen.
const TOOLTIP_IN_MAP = { popper: { disablePortal: true } } as const;

// Error badge layers of every station and vehicle source, for click lookup.
const BADGE_LAYER_IDS = [
  ...['stations-physical', 'stations-virtual'].flatMap((src) =>
    makeErrorBadgeLayers(src, 'station').map((l) => l.id ?? ''),
  ),
  ...Object.keys(VEHICLE_FORM_FACTOR_COLORS).flatMap((ff) =>
    makeErrorBadgeLayers(`vehicles-${ff}`, 'vehicle').map((l) => l.id ?? ''),
  ),
];

const MAP_BUTTON_SX = {
  backgroundColor: 'background.default',
  border: '1px solid',
  borderColor: 'divider',
  '&:hover': { backgroundColor: 'action.hover' },
} as const;

export const GbfsVisualizationMap = forwardRef<
  GbfsMapHandle,
  GbfsVisualizationMapProps
>(function GbfsVisualizationMap(
  {
    feedData,
    loading,
    error,
    validationResult,
    onRefresh,
    onViewError,
    feedUrl,
    height: heightProp = 400,
    fullscreenControl = true,
    square = false,
    onExpand,
    onCollapse,
    defaultFiltersOpen = false,
  },
  ref,
) {
  const mapCfg = useMapConfig();
  const basemapTileUrl = mapCfg.basemapTileUrl;
  const mapStyle = useMemo<StyleSpecification>(
    () => ({
      version: 8,
      sources: {
        'raster-tiles': {
          type: 'raster',
          tiles: [basemapTileUrl],
          tileSize: 256,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        },
      },
      layers: [
        {
          id: 'basemap',
          type: 'raster',
          source: 'raster-tiles',
          minzoom: 0,
          maxzoom: 22,
        },
      ],
      glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    }),
    [basemapTileUrl],
  );
  const mapRef = useRef<MapRef>(null);
  const t = useTranslations('gbfsMap');

  const [popupData, setPopupData] = useState<GbfsPopupData | null>(null);
  const [filters, setFilters] = useState<GbfsMapFilters>(defaultFilters);
  const [showFilterPanel, setShowFilterPanel] = useState(
    () =>
      defaultFiltersOpen &&
      typeof window !== 'undefined' &&
      window.matchMedia('(min-width: 900px)').matches,
  );

  // Reset filters when the user switches to a different feed
  useEffect(() => {
    setFilters(defaultFilters);
  }, [feedUrl]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [iconsReady, setIconsReady] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapLoadedRef = useRef(false);

  // ─── Derived GeoJSON Data ────────────────────────────────────────────────

  const errorsGeoJSON = useMemo(() => {
    if (validationResult == null || feedData == null) return null;
    return buildErrorGeoJSON(validationResult, feedData);
  }, [validationResult, feedData]);

  // Errors are badges on their station or vehicle marker.
  const showErrors = filters.showErrors;
  const errorsAtCoordinate = useMemo(
    () => errorsByCoordinate(showErrors ? errorsGeoJSON : null),
    [errorsGeoJSON, showErrors],
  );
  const errorsAtCoordinateRef = useRef(errorsAtCoordinate);
  errorsAtCoordinateRef.current = errorsAtCoordinate;
  const errorCounts = useMemo(
    () => errorCountsByRecord(showErrors ? errorsGeoJSON : null),
    [errorsGeoJSON, showErrors],
  );

  const stationsGeoJSON = useMemo(() => {
    if (feedData == null) return null;
    return withErrorCounts(
      stationsToGeoJSON(feedData.stations, filters),
      errorCounts,
    );
  }, [feedData, filters, errorCounts]);

  const vehiclesGeoJSON = useMemo(() => {
    if (feedData == null) return null;
    return withErrorCounts(
      vehiclesToGeoJSON(feedData.vehicles, feedData.vehicleTypes, filters),
      errorCounts,
    );
  }, [feedData, filters, errorCounts]);

  // Every marker by its coordinates, so "See on map" can open its card.
  const markersRef = useRef<
    Array<{
      key: string;
      type: 'station' | 'vehicle';
      properties: Record<string, unknown>;
    }>
  >([]);
  markersRef.current = useMemo(
    () => [
      ...(stationsGeoJSON?.features ?? []).map((f) => ({
        key: coordinateKey(f.geometry.coordinates),
        type: 'station' as const,
        properties: f.properties ?? {},
      })),
      ...(vehiclesGeoJSON?.features ?? []).map((f) => ({
        key: coordinateKey(f.geometry.coordinates),
        type: 'vehicle' as const,
        properties: f.properties ?? {},
      })),
    ],
    [stationsGeoJSON, vehiclesGeoJSON],
  );

  const virtualStationAreasGeoJSON = useMemo(() => {
    if (
      feedData == null ||
      !filters.showStations ||
      !filters.showVirtualStations
    )
      return null;
    return virtualStationAreasToGeoJSON(feedData.stations);
  }, [feedData, filters.showStations, filters.showVirtualStations]);

  const geofencingGeoJSON = useMemo(() => {
    if (feedData?.geofencingZones == null) return null;
    // Flatten rules into top-level properties for MapLibre expressions
    return {
      type: 'FeatureCollection' as const,
      features: feedData.geofencingZones.features.map((f, index) => ({
        ...f,
        properties: {
          ...f.properties,
          name: f.properties.name ?? '',
          ride_start_allowed: f.properties.rules[0]?.ride_start_allowed ?? true,
          ride_end_allowed: f.properties.rules[0]?.ride_end_allowed ?? true,
          ride_through_allowed:
            f.properties.rules[0]?.ride_through_allowed ?? true,
          station_parking: f.properties.rules[0]?.station_parking ?? false,
          _rules: JSON.stringify(f.properties.rules),
          _raw: JSON.stringify(f.properties._raw),
          _precedence_index: index,
        },
      })),
    };
  }, [feedData]);

  // ─── Available form factors for filter panel ─────────────────────────────

  const availableFormFactors = useMemo(() => {
    if (feedData == null) return [];
    const factors = new Set(
      feedData.vehicleTypes.map((vt) => knownFormFactor(vt.form_factor)),
    );
    // Also check vehicles that might not have a type mapping
    for (const v of feedData.vehicles) {
      if (v.vehicle_type_id == null) factors.add('other');
    }
    return Array.from(factors);
  }, [feedData]);

  // Split stations GeoJSON by physical vs virtual for per-type coloured clusters
  const physicalStationsGeoJSON = useMemo(() => {
    if (stationsGeoJSON == null) return null;
    const features = stationsGeoJSON.features.filter(
      (f) => f.properties?.is_virtual !== true,
    );
    return features.length > 0
      ? { type: 'FeatureCollection' as const, features }
      : null;
  }, [stationsGeoJSON]);

  const virtualStationsGeoJSON = useMemo(() => {
    if (stationsGeoJSON == null) return null;
    const features = stationsGeoJSON.features.filter(
      (f) => f.properties?.is_virtual === true,
    );
    return features.length > 0
      ? { type: 'FeatureCollection' as const, features }
      : null;
  }, [stationsGeoJSON]);

  // Split vehicles GeoJSON by form factor for per-type coloured clusters
  const vehiclesByFormFactor = useMemo(() => {
    if (vehiclesGeoJSON == null)
      return {} as Record<string, GeoJSON.FeatureCollection<GeoJSON.Point>>;
    const byFF: Record<string, GeoJSON.FeatureCollection<GeoJSON.Point>> = {};
    for (const feature of vehiclesGeoJSON.features) {
      const ff = String(feature.properties?.form_factor ?? 'other');
      if (byFF[ff] == null) {
        byFF[ff] = { type: 'FeatureCollection', features: [] };
      }
      byFF[ff].features.push(feature);
    }
    return byFF;
  }, [vehiclesGeoJSON]);

  // ─── Auto-fit bounds when data loads ─────────────────────────────────────

  // Fit once per feed, from all its data: changing a filter or reloading the
  // data must not move the map away from where the user is looking.
  const fittedForRef = useRef<unknown>(null);
  const feedKeyRef = useRef<unknown>(null);
  feedKeyRef.current = feedUrl ?? feedData;
  // A "See on map" that arrives before the map has loaded flies on load.
  const pendingCenterRef = useRef<[number, number] | null>(null);
  const fitBoundsToData = useCallback(() => {
    if (feedData == null || mapRef.current == null) return;
    const feedKey = feedUrl ?? feedData;
    if (fittedForRef.current === feedKey) return;
    fittedForRef.current = feedKey;
    const bounds = computeBoundsFromGeoJSON(
      stationsToGeoJSON(feedData.stations),
      vehiclesToGeoJSON(feedData.vehicles, feedData.vehicleTypes),
      geofencingGeoJSON as GeoJSON.FeatureCollection | undefined,
    );
    if (bounds != null) {
      mapRef.current.fitBounds(
        [
          [bounds.minLng, bounds.minLat],
          [bounds.maxLng, bounds.maxLat],
        ],
        { padding: 60, duration: 800 },
      );
    }
  }, [feedData, feedUrl, geofencingGeoJSON]);

  const handleMapLoad = useCallback(() => {
    mapLoadedRef.current = true;
    const map = mapRef.current?.getMap();
    if (map != null) {
      void registerMapIcons(map).then(() => {
        setIconsReady(true);
      });
    }
    const pending = pendingCenterRef.current;
    if (map != null && pending != null) {
      pendingCenterRef.current = null;
      map.jumpTo({ center: pending, zoom: 16 });
    } else {
      fitBoundsToData();
    }
  }, [fitBoundsToData]);

  useEffect(() => {
    if (mapLoadedRef.current) {
      fitBoundsToData();
    }
  }, [fitBoundsToData]);

  // ─── Imperative handle for parent components ───────────────────────────

  const toggleFullscreenRef = useRef<() => void>(() => undefined);

  useImperativeHandle(
    ref,
    () => ({
      toggleFullscreen() {
        toggleFullscreenRef.current();
      },
      flyToError(lat, lon, err) {
        // Flying to an error replaces the first fit to the whole feed, which
        // would otherwise zoom back out if the map finishes loading later.
        fittedForRef.current = feedKeyRef.current;
        const map = mapRef.current?.getMap();
        if (map != null && mapLoadedRef.current) {
          map.flyTo({ center: [lon, lat], zoom: 16, duration: 1200 });
        } else {
          pendingCenterRef.current = [lon, lat];
        }
        // Open the card of the station or vehicle there, errors showing; a
        // spot without a marker gets an errors-only card.
        const key = coordinateKey([lon, lat]);
        const marker = markersRef.current.find((m) => m.key === key);
        const errorsHere = errorsAtCoordinateRef.current.get(key) ?? {
          errorCount: 1,
          _errors: JSON.stringify([err]),
          _raw: JSON.stringify({ errors: [err] }),
        };
        setPopupData({
          longitude: lon,
          latitude: lat,
          focus: 'errors',
          items: [
            ...(marker != null
              ? [{ type: marker.type, properties: marker.properties }]
              : []),
            { type: 'error', properties: errorsHere },
          ],
        });
      },
    }),
    [],
  );

  // ─── Click handling ──────────────────────────────────────────────────────

  const handleMapClick = useCallback(
    (
      event: maplibregl.MapMouseEvent & {
        features?: maplibregl.MapGeoJSONFeature[];
      },
    ) => {
      // Prevent flickering: ignore clicks that originate from a popup
      const target = event.originalEvent?.target;
      if (
        target instanceof HTMLElement &&
        target.closest('.maplibregl-popup') != null
      ) {
        return;
      }

      const map = mapRef.current?.getMap();
      if (map == null) return;

      const rendered = map.queryRenderedFeatures(event.point, {
        layers: [
          'stations-physical-unclustered',
          'stations-physical-cluster',
          'stations-virtual-unclustered',
          'stations-virtual-cluster',
          ...Object.keys(VEHICLE_FORM_FACTOR_COLORS).flatMap((ff) => [
            `vehicles-unclustered-${ff}`,
            `vehicles-cluster-${ff}`,
          ]),
          'geofencing-fill',
          ...BADGE_LAYER_IDS,
        ].filter((id) => {
          try {
            return map.getLayer(id) != null;
          } catch {
            return false;
          }
        }),
      });

      if (rendered.length === 0) {
        setPopupData(null);
        return;
      }
      // A click on an error badge counts as one on the marker under it.
      const features = rendered.map((f) => ({
        layerId: badgeTargetLayer(f.layer.id),
        properties: f.properties,
      }));

      const coords = event.lngLat;

      // Handle cluster expansion (takes precedence over individual feature popup)
      const clusterFeature = features.find(
        (f) =>
          f.layerId === 'stations-physical-cluster' ||
          f.layerId === 'stations-virtual-cluster' ||
          f.layerId.startsWith('vehicles-cluster-'),
      );
      if (clusterFeature != null) {
        const fLayerId = clusterFeature.layerId;
        const sourceId =
          fLayerId === 'stations-physical-cluster'
            ? 'stations-physical'
            : fLayerId === 'stations-virtual-cluster'
              ? 'stations-virtual'
              : fLayerId.replace('vehicles-cluster-', 'vehicles-');
        const source = map.getSource(sourceId);
        if (source != null && 'getClusterExpansionZoom' in source) {
          const clusterId = clusterFeature.properties.cluster_id as number;
          void (source as maplibregl.GeoJSONSource)
            .getClusterExpansionZoom(clusterId)
            .then((zoom) => {
              map.easeTo({ center: coords, zoom: Math.min(zoom, 18) });
            });
        }
        return;
      }

      // Collect one popup item per distinct feature type
      const items: GbfsPopupItem[] = [];
      const seenTypes = new Set<string>();
      let errorsHere: Record<string, unknown> | undefined;
      for (const f of features) {
        const fLayerId = f.layerId;
        const errorKey = f.properties?.error_key;
        if (
          errorsHere == null &&
          typeof errorKey === 'string' &&
          errorKey !== '' &&
          (fLayerId.endsWith('-unclustered') ||
            fLayerId.startsWith('vehicles-unclustered-'))
        ) {
          errorsHere = errorsAtCoordinateRef.current.get(errorKey);
        }
        if (
          (fLayerId === 'stations-physical-unclustered' ||
            fLayerId === 'stations-virtual-unclustered') &&
          !seenTypes.has('station')
        ) {
          seenTypes.add('station');
          items.push({
            type: 'station',
            properties: f.properties as Record<string, unknown>,
          });
        } else if (
          fLayerId.startsWith('vehicles-unclustered-') &&
          !seenTypes.has('vehicle')
        ) {
          seenTypes.add('vehicle');
          items.push({
            type: 'vehicle',
            properties: f.properties as Record<string, unknown>,
          });
        } else if (
          fLayerId === 'geofencing-fill' &&
          !seenTypes.has('geofencing')
        ) {
          seenTypes.add('geofencing');
          const geoFeatures = map.queryRenderedFeatures(event.point, {
            layers: ['geofencing-fill'],
          });
          const allZones = geoFeatures
            .map((gf) => gf.properties as Record<string, unknown>)
            .sort(
              (a, b) =>
                (Number(a._precedence_index) || 0) -
                (Number(b._precedence_index) || 0),
            );
          items.push({
            type: 'geofencing',
            properties: allZones[0] ?? {},
            overlappingZones: allZones.length > 1 ? allZones : undefined,
          });
        }
      }
      // The marker's errors get their own tab in its popup.
      if (errorsHere != null) {
        items.push({ type: 'error', properties: errorsHere });
      }

      if (items.length === 0) {
        setPopupData(null);
        return;
      }

      setPopupData({
        longitude: coords.lng,
        latitude: coords.lat,
        items,
      });
    },
    [],
  );

  // ─── Fullscreen toggle ───────────────────────────────────────────────────

  // Full screen opens the filters; leaving it puts them back as they were.
  const panelBeforeFullscreenRef = useRef<boolean | null>(null);
  const toggleFullscreen = useCallback(() => {
    if (containerRef.current == null) return;
    if (document.fullscreenElement == null) {
      setShowFilterPanel((open) => {
        panelBeforeFullscreenRef.current = open;
        return true;
      });
      void containerRef.current.requestFullscreen().then(() => {
        setIsFullscreen(true);
      });
    } else {
      void document.exitFullscreen().then(() => {
        setIsFullscreen(false);
      });
    }
  }, []);

  toggleFullscreenRef.current = toggleFullscreen;

  useEffect(() => {
    const handler = (): void => {
      const full = document.fullscreenElement != null;
      setIsFullscreen(full);
      // Full screen has room for the filters: open them (they can be hidden).
      if (full) {
        setShowFilterPanel(true);
      } else if (panelBeforeFullscreenRef.current != null) {
        setShowFilterPanel(panelBeforeFullscreenRef.current);
        panelBeforeFullscreenRef.current = null;
      }
    };
    document.addEventListener('fullscreenchange', handler);
    return () => {
      document.removeEventListener('fullscreenchange', handler);
    };
  }, []);

  // ─── Loading, error and empty states ────────────────────────────────────

  // The map's own controls only render with the map, so a page that relies
  // on onCollapse to leave (the expanded map) keeps a close button here.
  const withCollapse = (content: React.ReactElement): React.ReactElement =>
    onCollapse == null ? (
      content
    ) : (
      <Box sx={{ position: 'relative', height: heightProp }}>
        {content}
        <Box sx={{ position: 'absolute', top: 8, right: 8, zIndex: 1 }}>
          <Tooltip title={t('closeExpandedMap')} placement='bottom'>
            <IconButton
              size='small'
              onClick={onCollapse}
              aria-label={t('closeExpandedMap')}
              sx={MAP_BUTTON_SX}
            >
              <CloseIcon fontSize='small' />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>
    );

  if (loading && feedData == null) {
    return withCollapse(
      <Box sx={{ borderRadius: 1, overflow: 'hidden' }}>
        <Skeleton variant='rectangular' height={500} />
      </Box>,
    );
  }

  if (error != null && feedData == null) {
    return withCollapse(
      <Box
        sx={{
          height: 200,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'column',
          gap: 1,
        }}
      >
        <Typography variant='body2' color='error'>
          {t('loadError')}: {error}
        </Typography>
        {onRefresh != null && (
          <Button size='small' onClick={onRefresh} startIcon={<RefreshIcon />}>
            {t('retry')}
          </Button>
        )}
      </Box>,
    );
  }

  // Something to draw: an empty zones file or docked-only vehicles isn't.
  const hasData =
    feedData != null &&
    (feedData.stations.length > 0 ||
      feedData.vehicles.some(hasPosition) ||
      (feedData.geofencingZones?.features.length ?? 0) > 0);

  if (!hasData && !loading) {
    return withCollapse(
      <Box
        sx={{
          height: 200,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Typography variant='body2' color='text.secondary'>
          {t('noMapData')}
        </Typography>
      </Box>,
    );
  }

  // ─── Render ──────────────────────────────────────────────────────────────

  return (
    <Box
      ref={containerRef}
      sx={{
        position: 'relative',
        height: isFullscreen ? '100vh' : heightProp,
        borderRadius: square || isFullscreen ? 0 : 1,
        overflow: 'hidden',
        display: 'flex',
        backgroundColor: 'background.paper',
      }}
    >
      {/* Filter Panel: a drawer over the map's left edge. It slides over
          the map rather than pushing it, so the map never resizes mid-way. */}
      <Box
        inert={!showFilterPanel}
        aria-hidden={!showFilterPanel}
        sx={{
          position: 'absolute',
          zIndex: 10,
          top: 0,
          bottom: 0,
          left: 0,
          width: { xs: '100%', md: 280 },
          borderRight: '1px solid',
          borderColor: 'divider',
          transform: showFilterPanel ? 'translateX(0)' : 'translateX(-100%)',
          visibility: showFilterPanel ? 'visible' : 'hidden',
          // Open 280ms, close 200ms; visibility flips after the close.
          transition: showFilterPanel
            ? `transform 280ms ${EASE_DRAWER}, visibility 0s`
            : `transform 200ms ${EASE_DRAWER}, visibility 0s linear 200ms`,
          '@media (prefers-reduced-motion: reduce)': {
            transform: 'none',
            opacity: showFilterPanel ? 1 : 0,
            transition: showFilterPanel
              ? 'opacity 150ms ease-out, visibility 0s'
              : 'opacity 150ms ease-out, visibility 0s linear 150ms',
          },
        }}
      >
        <GbfsMapFilterPanel
          filters={filters}
          onFiltersChange={setFilters}
          availableFormFactors={availableFormFactors}
          hasStations={feedData != null && feedData.stations.length > 0}
          hasPhysicalStations={
            feedData != null &&
            feedData.stations.some((s) => !s.is_virtual_station)
          }
          hasVirtualStations={
            feedData != null &&
            feedData.stations.some((s) => s.is_virtual_station === true)
          }
          hasVehicles={feedData != null && feedData.vehicles.some(hasPosition)}
          hasGeofencing={
            feedData?.geofencingZones != null &&
            feedData.geofencingZones.features.length > 0
          }
          hasErrors={errorsGeoJSON != null && errorsGeoJSON.features.length > 0}
          onClose={() => {
            setShowFilterPanel(false);
          }}
        />
      </Box>

      {/* Map */}
      <Box sx={{ flex: 1, position: 'relative' }}>
        <MapGL
          ref={mapRef}
          initialViewState={{
            longitude: 0,
            latitude: 0,
            zoom: 2,
          }}
          onLoad={handleMapLoad}
          onClick={handleMapClick}
          style={{ width: '100%', height: '100%' }}
          mapStyle={mapStyle}
          interactiveLayerIds={INTERACTIVE_LAYER_IDS}
          cursor='pointer'
        >
          <NavigationControl position='top-right' />

          {/* Virtual Station Areas (rendered behind everything) */}
          {virtualStationAreasGeoJSON != null && (
            <Source
              id='virtual-station-areas'
              type='geojson'
              data={virtualStationAreasGeoJSON}
            >
              <Layer {...virtualStationAreaFillLayer} />
              <Layer {...virtualStationAreaOutlineLayer} />
            </Source>
          )}

          {/* Geofencing Source + Layers */}
          {geofencingGeoJSON != null && filters.showGeofencing && (
            <Source
              id='geofencing'
              type='geojson'
              data={geofencingGeoJSON as unknown as GeoJSON.FeatureCollection}
            >
              <Layer {...geofencingFillLayer} />
              <Layer {...geofencingOutlineLayer} />
            </Source>
          )}

          {/* Physical Stations Source + Layers */}
          {physicalStationsGeoJSON != null && (
            <Source
              id='stations-physical'
              type='geojson'
              data={physicalStationsGeoJSON}
              cluster={true}
              clusterMaxZoom={CLUSTER_MAX_ZOOM}
              clusterRadius={CLUSTER_RADIUS}
              clusterProperties={ERROR_CLUSTER_PROPERTIES}
            >
              <Layer
                {...makeStationsClusterLayer(
                  'stations-physical',
                  STATION_COLORS.physical,
                )}
              />
              <Layer {...makeStationsClusterCountLayer('stations-physical')} />
              {iconsReady && (
                <Layer
                  {...makeStationsUnclusteredLayer('stations-physical', false)}
                />
              )}
              {/* Badges mount with the icons, so they draw on top. */}
              {iconsReady &&
                makeErrorBadgeLayers('stations-physical', 'station').map(
                  (layer) => <Layer key={layer.id} {...layer} />,
                )}
            </Source>
          )}

          {/* Virtual Stations Source + Layers */}
          {virtualStationsGeoJSON != null && (
            <Source
              id='stations-virtual'
              type='geojson'
              data={virtualStationsGeoJSON}
              cluster={true}
              clusterMaxZoom={CLUSTER_MAX_ZOOM}
              clusterRadius={CLUSTER_RADIUS}
              clusterProperties={ERROR_CLUSTER_PROPERTIES}
            >
              <Layer
                {...makeStationsClusterLayer(
                  'stations-virtual',
                  STATION_COLORS.virtual,
                )}
              />
              <Layer {...makeStationsClusterCountLayer('stations-virtual')} />
              {iconsReady && (
                <Layer
                  {...makeStationsUnclusteredLayer('stations-virtual', true)}
                />
              )}
              {/* Badges mount with the icons, so they draw on top. */}
              {iconsReady &&
                makeErrorBadgeLayers('stations-virtual', 'station').map(
                  (layer) => <Layer key={layer.id} {...layer} />,
                )}
            </Source>
          )}

          {/* Vehicles – one source+layer set per form factor for per-type colours */}
          {Object.entries(vehiclesByFormFactor).map(([ff, geoJson]) =>
            geoJson.features.length > 0 ? (
              <Source
                key={ff}
                id={`vehicles-${ff}`}
                type='geojson'
                data={geoJson}
                cluster={true}
                clusterMaxZoom={CLUSTER_MAX_ZOOM}
                clusterRadius={CLUSTER_RADIUS}
                clusterProperties={ERROR_CLUSTER_PROPERTIES}
              >
                <Layer {...makeVehiclesClusterLayer(ff)} />
                <Layer {...makeVehiclesClusterCountLayer(ff)} />
                {iconsReady && <Layer {...makeVehiclesUnclusteredLayer(ff)} />}
                {iconsReady &&
                  makeErrorBadgeLayers(`vehicles-${ff}`, 'vehicle').map(
                    (layer) => <Layer key={layer.id} {...layer} />,
                  )}
              </Source>
            ) : null,
          )}

          {/* Popup */}
          {popupData != null && (
            <GbfsMapPopup
              key={`${popupData.longitude}-${popupData.latitude}`}
              popupData={popupData}
              pricingPlans={feedData?.pricingPlans ?? []}
              vehicleTypes={feedData?.vehicleTypes ?? []}
              onClose={() => {
                setPopupData(null);
              }}
              onViewError={
                onViewError != null
                  ? (err) => {
                      onViewError(err);
                    }
                  : undefined
              }
            />
          )}
        </MapGL>

        {/* Map Controls Overlay */}
        {!showFilterPanel && (
          <Box
            sx={{
              position: 'absolute',
              top: 10,
              left: 10,
              zIndex: 5,
            }}
          >
            <Tooltip
              title={t('showFilters')}
              placement='right'
              slotProps={TOOLTIP_IN_MAP}
            >
              <IconButton
                size='small'
                aria-label={t('showFilters')}
                onClick={() => {
                  setShowFilterPanel(true);
                }}
                sx={MAP_BUTTON_SX}
              >
                <FilterList fontSize='small' />
              </IconButton>
            </Tooltip>
          </Box>
        )}

        <Box
          sx={{
            position: 'absolute',
            top: 10,
            right: 50,
            display: 'flex',
            gap: 0.5,
            zIndex: 5,
          }}
        >
          {onRefresh != null && (
            <Tooltip
              title={t('refreshData')}
              placement='bottom'
              slotProps={TOOLTIP_IN_MAP}
            >
              {/* span: a disabled button can't anchor a tooltip */}
              <span>
                <IconButton
                  size='small'
                  onClick={onRefresh}
                  disabled={loading}
                  aria-label={t('refreshData')}
                  sx={MAP_BUTTON_SX}
                >
                  <RefreshIcon fontSize='small' />
                </IconButton>
              </span>
            </Tooltip>
          )}
          {onExpand != null && (
            <Tooltip
              title={t('expandMap')}
              placement='bottom'
              slotProps={TOOLTIP_IN_MAP}
            >
              <IconButton
                size='small'
                onClick={onExpand}
                aria-label={t('expandMap')}
                sx={MAP_BUTTON_SX}
              >
                <OpenInFull fontSize='small' />
              </IconButton>
            </Tooltip>
          )}
          {onCollapse != null && (
            <Tooltip
              title={t('closeExpandedMap')}
              placement='bottom'
              slotProps={TOOLTIP_IN_MAP}
            >
              <IconButton
                size='small'
                onClick={onCollapse}
                aria-label={t('closeExpandedMap')}
                sx={MAP_BUTTON_SX}
              >
                <CloseIcon fontSize='small' />
              </IconButton>
            </Tooltip>
          )}
          {onExpand == null &&
            onCollapse == null &&
            fullscreenControl &&
            !isFullscreen && (
              <Tooltip
                title={t('fullscreen')}
                placement='bottom'
                slotProps={TOOLTIP_IN_MAP}
              >
                <IconButton
                  size='small'
                  onClick={toggleFullscreen}
                  aria-label={t('fullscreen')}
                  sx={MAP_BUTTON_SX}
                >
                  <Fullscreen fontSize='small' />
                </IconButton>
              </Tooltip>
            )}
          {/* Always offered in full screen, whoever opened it. */}
          {isFullscreen && (
            <Button
              size='small'
              variant='contained'
              startIcon={<CloseIcon />}
              onClick={toggleFullscreen}
              sx={{ height: 30 }}
            >
              {t('exitFullscreen')}
            </Button>
          )}
        </Box>

        {/* Loading overlay */}
        {loading && feedData != null && (
          <Box
            sx={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'rgba(0,0,0,0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 4,
              pointerEvents: 'none',
            }}
          >
            <Typography
              variant='body2'
              sx={{
                backgroundColor: 'background.paper',
                px: 2,
                py: 1,
                borderRadius: 1,
                boxShadow: 2,
              }}
            >
              {t('refreshing')}
            </Typography>
          </Box>
        )}

        {/* Legend */}
        {feedData != null && (
          <Box
            sx={{
              position: 'absolute',
              bottom: 10,
              left: 10,
              top: 56,
              zIndex: 5,
              display: 'flex',
              alignItems: 'flex-end',
              pointerEvents: 'none',
              '& > *': { pointerEvents: 'auto' },
              // Step aside with the filter drawer (wide screens; on phones
              // the drawer covers the whole map anyway).
              transform: {
                xs: 'none',
                md: showFilterPanel ? 'translateX(280px)' : 'none',
              },
              transition: `transform ${showFilterPanel ? 280 : 200}ms ${EASE_DRAWER}`,
              '@media (prefers-reduced-motion: reduce)': {
                transition: 'none',
              },
            }}
          >
            <GbfsMapLegend
              feedData={feedData}
              vehicleCounts={Object.fromEntries(
                Object.entries(vehiclesByFormFactor).map(([ff, fc]) => [
                  ff,
                  fc.features.length,
                ]),
              )}
              errorCount={
                filters.showErrors
                  ? (errorsGeoJSON?.features.reduce(
                      (sum, f) => sum + (Number(f.properties?.errorCount) || 0),
                      0,
                    ) ?? 0)
                  : 0
              }
            />
          </Box>
        )}
      </Box>
    </Box>
  );
});
