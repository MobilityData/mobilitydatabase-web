'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type SyntheticEvent,
} from 'react';
import {
  Box,
  Tab,
  Tabs,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import type { Consumer, Feature, GtfsFeatureTrackerProps } from './types';
import { recentAdoptionKey } from '../lib/trackerSheet';
import {
  defaultComparison,
  groupConsumersByType,
  MAX_COMPARED,
} from '../lib/trackerView';
import { toFeatureAnchor } from '../../../utils/featureAnchor';
import ConsumerPicker from './ConsumerPicker';
import ComparisonTable from './ComparisonTable';
import AboutPanel from './AboutPanel';

type TrackerTab = 'features' | 'about';
const HIGHLIGHT_MS = 2800;

export default function GtfsFeatureTracker({
  features,
  consumers,
  fields,
  recentAdoptions,
  updates,
}: GtfsFeatureTrackerProps): ReactElement {
  const theme = useTheme();
  const isPhone = useMediaQuery(theme.breakpoints.down('sm'));
  const isTablet = useMediaQuery(theme.breakpoints.down('md'));
  // Fewer columns on narrow screens, so every cell stays readable.
  const maxColumns = isPhone ? 2 : isTablet ? 3 : MAX_COMPARED;

  const [tab, setTab] = useState<TrackerTab>('features');
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    defaultComparison(consumers),
  );
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null);
  const [highlightedAnchor, setHighlightedAnchor] = useState<string | null>(
    null,
  );
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const fieldMeta = useMemo(
    () => new Map(fields.map((field) => [field.name, field])),
    [fields],
  );
  const recentAdoptionDates = useMemo(
    () =>
      new Map(
        recentAdoptions.map((adoption) => [
          recentAdoptionKey(adoption.consumerId, adoption.featureName),
          adoption.date,
        ]),
      ),
    [recentAdoptions],
  );
  const groups = useMemo(() => groupConsumersByType(consumers), [consumers]);
  const consumersById = useMemo(
    () => new Map(consumers.map((consumer) => [consumer.id, consumer])),
    [consumers],
  );
  const visibleIds = useMemo(
    () => selectedIds.slice(0, maxColumns),
    [selectedIds, maxColumns],
  );
  const compared = useMemo(
    () =>
      visibleIds
        .map((id) => consumersById.get(id))
        .filter((consumer): consumer is Consumer => consumer !== undefined),
    [visibleIds, consumersById],
  );

  // Combined into one loop (js-combine-iterations): avoids iterating `features` twice
  const { categories, featuresByCategory } = useMemo(() => {
    const cats: string[] = [];
    const map: Record<string, Feature[]> = {};
    for (const f of features) {
      if (map[f.category] === undefined) {
        cats.push(f.category);
        map[f.category] = [];
      }
      map[f.category].push(f);
    }
    return { categories: cats, featuresByCategory: map };
  }, [features]);

  const toggleConsumer = useCallback(
    (consumerId: string): void => {
      setSelectedIds((prev) => {
        const visible = prev.slice(0, maxColumns);
        if (visible.includes(consumerId)) {
          return visible.length > 1
            ? visible.filter((id) => id !== consumerId)
            : visible;
        }
        return visible.length < maxColumns ? [...visible, consumerId] : visible;
      });
    },
    [maxColumns],
  );

  const replaceConsumer = useCallback(
    (slot: number, consumerId: string): void => {
      setSelectedIds((prev) => {
        const next = prev.slice(0, maxColumns);
        if (slot >= next.length) next.push(consumerId);
        else next[slot] = consumerId;
        return [...new Set(next)].slice(0, maxColumns);
      });
    },
    [maxColumns],
  );

  const removeConsumer = useCallback(
    (slot: number): void => {
      setSelectedIds((prev) => {
        const next = prev.slice(0, maxColumns);
        if (next.length > 1) next.splice(slot, 1);
        return next;
      });
    },
    [maxColumns],
  );

  const toggleCategory = useCallback((category: string): void => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  }, []);

  // From "Recent updates": compare that consumer and jump to the feature row.
  const showFeature = useCallback(
    (consumerId: string, featureName: string): void => {
      setSelectedIds((prev) => {
        const visible = prev.slice(0, maxColumns);
        if (visible.includes(consumerId)) return visible;
        return visible.length < maxColumns
          ? [...visible, consumerId]
          : [...visible.slice(0, -1), consumerId];
      });
      setPendingAnchor(toFeatureAnchor(featureName));
    },
    [maxColumns],
  );

  // Feature anchors (e.g. /gtfs-feature-tracker#stops, linked from the feed
  // pages) open the Features tab on that row and highlight it briefly.
  useEffect(function readAnchorFromHash() {
    const read = (): void => {
      const anchor = decodeURIComponent(window.location.hash.replace(/^#/, ''));
      if (anchor !== '') setPendingAnchor(anchor);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => {
      window.removeEventListener('hashchange', read);
    };
  }, []);

  useEffect(
    function revealPendingAnchor() {
      if (pendingAnchor === null) return;
      const anchor = pendingAnchor;
      setPendingAnchor(null);
      const feature = features.find((f) => toFeatureAnchor(f.name) === anchor);
      if (feature === undefined) return;

      setTab('features');
      setCollapsed((prev) => {
        if (!prev.has(feature.category)) return prev;
        const next = new Set(prev);
        next.delete(feature.category);
        return next;
      });

      // Wait for the tab and section to render before scrolling.
      if (scrollTimeoutRef.current !== null)
        clearTimeout(scrollTimeoutRef.current);
      scrollTimeoutRef.current = setTimeout(() => {
        document
          .getElementById(anchor)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedAnchor(anchor);
        if (highlightTimeoutRef.current !== null)
          clearTimeout(highlightTimeoutRef.current);
        highlightTimeoutRef.current = setTimeout(() => {
          setHighlightedAnchor((prev) => (prev === anchor ? null : prev));
        }, HIGHLIGHT_MS);
      }, 60);
    },
    [pendingAnchor, features],
  );

  useEffect(function clearTimersOnUnmount() {
    return () => {
      if (scrollTimeoutRef.current !== null)
        clearTimeout(scrollTimeoutRef.current);
      if (highlightTimeoutRef.current !== null)
        clearTimeout(highlightTimeoutRef.current);
    };
  }, []);

  const hasData = consumers.length > 0 && features.length > 0;

  return (
    <Box
      sx={(t) => ({
        maxWidth: t.breakpoints.values.xl,
        mx: 'auto',
        px: { xs: 2, sm: 3 },
        pb: 6,
      })}
    >
      <Typography variant='h1'>GTFS Features Adoption Tracker</Typography>
      {hasData ? (
        <>
          <Typography color='text.secondary' sx={{ mt: 1, maxWidth: '62ch' }}>
            {`How ${consumers.length} journey planners and apps consume ${features.length} GTFS features.`}
          </Typography>
          <Tabs
            value={tab}
            onChange={(_event: SyntheticEvent, value: TrackerTab) => {
              setTab(value);
            }}
            aria-label='Tracker sections'
            sx={{ mt: 2, borderBottom: 1, borderColor: 'divider' }}
          >
            <Tab
              value='features'
              label='Features'
              id='tracker-tab-features'
              aria-controls='tracker-panel-features'
              sx={{ textTransform: 'none', fontWeight: 700 }}
            />
            <Tab
              value='about'
              label='About'
              id='tracker-tab-about'
              aria-controls='tracker-panel-about'
              sx={{ textTransform: 'none', fontWeight: 700 }}
            />
          </Tabs>
          <Box
            role='tabpanel'
            id='tracker-panel-features'
            aria-labelledby='tracker-tab-features'
            hidden={tab !== 'features'}
          >
            <ConsumerPicker
              groups={groups}
              total={consumers.length}
              selectedIds={visibleIds}
              maxColumns={maxColumns}
              onToggle={toggleConsumer}
            />
            <ComparisonTable
              categories={categories}
              featuresByCategory={featuresByCategory}
              consumers={compared}
              totalConsumers={consumers.length}
              groups={groups}
              maxColumns={maxColumns}
              fieldMeta={fieldMeta}
              recentAdoptionDates={recentAdoptionDates}
              collapsedCategories={collapsed}
              onToggleCategory={toggleCategory}
              highlightedAnchor={highlightedAnchor}
              onReplace={replaceConsumer}
              onRemove={removeConsumer}
            />
          </Box>
          <Box
            role='tabpanel'
            id='tracker-panel-about'
            aria-labelledby='tracker-tab-about'
            hidden={tab !== 'about'}
          >
            <AboutPanel
              updates={updates}
              consumersById={consumersById}
              onShowFeature={showFeature}
            />
          </Box>
        </>
      ) : (
        <Typography color='text.secondary' sx={{ mt: 2 }}>
          The tracker data could not be loaded right now. Please try again
          later.
        </Typography>
      )}
    </Box>
  );
}
