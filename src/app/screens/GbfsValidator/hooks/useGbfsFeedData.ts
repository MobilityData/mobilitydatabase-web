'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useGbfsCacheScope, useGbfsFetchJson } from './useGbfsFetchJson';
import {
  autoDiscoveryLanguage,
  parseAutoDiscovery,
  buildGbfsFeedData,
  type ParsedFeedResponses,
} from '../../../services/gbfs/gbfs-feed-parser';
import type {
  GbfsFeedData,
  GbfsFeedUrls,
} from '../../../services/gbfs/gbfs-feed-types';

interface UseGbfsFeedDataResult {
  feedData: GbfsFeedData | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

// Recently loaded feeds, so moving between the report and its expanded map
// shows the map at once instead of downloading the feed again. In memory
// only, and keyed by credentials scope so a feed loaded with credentials is
// never shown after they change.
const CACHE_TTL_MS = 2 * 60 * 1000;
const feedCache = new Map<string, { data: GbfsFeedData; at: number }>();

const cacheKey = (url: string, scope: string, language: string): string =>
  `${scope}|${language}|${url}`;

function cachedFeed(
  url: string | null,
  scope: string,
  language: string,
): GbfsFeedData | null {
  if (url == null) return null;
  const key = cacheKey(url, scope, language);
  const hit = feedCache.get(key);
  if (hit == null) return null;
  if (Date.now() - hit.at < CACHE_TTL_MS) return hit.data;
  feedCache.delete(key);
  return null;
}

/**
 * Fetches and parses GBFS feed data from an auto-discovery URL.
 * Files load through useGbfsFetchJson (direct, or the proxy for CORS-blocked
 * or authenticated feeds). `language` picks which copy of per-language files
 * (GBFS v1.x–2.x) to load; the feed's first language otherwise.
 */
export function useGbfsFeedData(
  autoDiscoveryUrl: string | null,
  language = '',
): UseGbfsFeedDataResult {
  const scope = useGbfsCacheScope();
  const [feedData, setFeedData] = useState<GbfsFeedData | null>(() =>
    cachedFeed(autoDiscoveryUrl, scope, language),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchJson = useGbfsFetchJson();

  const fetchFeedData = useCallback(
    async (force = false) => {
      // Abort previous request: only the latest load may commit.
      abortRef.current?.abort();
      abortRef.current = null;

      if (autoDiscoveryUrl == null || autoDiscoveryUrl.trim() === '') return;
      const cached = force
        ? null
        : cachedFeed(autoDiscoveryUrl, scope, language);
      if (cached != null) {
        setFeedData(cached);
        setError(null);
        setLoading(false);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      // A refresh keeps the current feed on screen while it reloads; another
      // feed (or credentials) must not show the previous one, nor fall back
      // to it if this load fails.
      if (!force) setFeedData(null);
      setLoading(true);
      setError(null);

      try {
        // 1. Fetch auto-discovery
        const autoDiscovery = await fetchJson(
          autoDiscoveryUrl,
          controller.signal,
        );

        // 2. Parse feed URLs
        const preferred = language === '' ? undefined : language;
        const feedUrls: GbfsFeedUrls = parseAutoDiscovery(
          autoDiscovery,
          preferred,
        );

        // 3. Fetch all available feeds in parallel
        const feedPromises: Record<
          string,
          Promise<Record<string, unknown>>
        > = {};

        const urlEntries: Array<[string, string | undefined]> = [
          ['stationInfo', feedUrls.station_information],
          ['stationStatus', feedUrls.station_status],
          ['vehicles', feedUrls.vehicle_status ?? feedUrls.free_bike_status],
          ['vehicleTypes', feedUrls.vehicle_types],
          ['pricingPlans', feedUrls.system_pricing_plans],
          ['geofencingZones', feedUrls.geofencing_zones],
          ['systemInfo', feedUrls.system_information],
        ];

        for (const [key, url] of urlEntries) {
          if (url != null) {
            // A missing or broken optional file leaves its part of the map
            // empty, but cancellation must not pass for an empty file.
            feedPromises[key] = fetchJson(url, controller.signal).catch(
              (err: unknown) => {
                if (controller.signal.aborted) throw err;
                return {};
              },
            );
          }
        }

        const keys = Object.keys(feedPromises);
        const values = await Promise.all(Object.values(feedPromises));
        if (controller.signal.aborted) return;

        const responses: ParsedFeedResponses = {
          autoDiscovery,
          language: autoDiscoveryLanguage(autoDiscovery, preferred),
        };
        for (let i = 0; i < keys.length; i++) {
          (responses as unknown as Record<string, unknown>)[keys[i]] =
            values[i];
        }

        // 4. Build unified data
        const data = buildGbfsFeedData(responses);
        const entry = { data, at: Date.now() };
        feedCache.set(cacheKey(autoDiscoveryUrl, scope, language), entry);
        // Also under the language it turned out to be, so asking for it by
        // name (once the report has picked it) does not load it again.
        if (data.language != null && data.language !== language) {
          feedCache.set(
            cacheKey(autoDiscoveryUrl, scope, data.language),
            entry,
          );
        }
        setFeedData(data);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error ? err.message : 'Failed to load GBFS data',
        );
      } finally {
        // A newer load owns the loading state once this one is superseded.
        if (abortRef.current === controller) {
          abortRef.current = null;
          setLoading(false);
        }
      }
    },
    [autoDiscoveryUrl, fetchJson, scope, language],
  );

  useEffect(() => {
    void fetchFeedData();
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchFeedData]);

  // Refresh always downloads again.
  const handleRefresh = useCallback(() => {
    void fetchFeedData(true);
  }, [fetchFeedData]);

  return { feedData, loading, error, refresh: handleRefresh };
}
