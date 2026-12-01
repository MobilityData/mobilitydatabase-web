'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useGbfsFetchJson } from './useGbfsFetchJson';
import {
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
// shows the map at once instead of downloading the feed again.
const CACHE_TTL_MS = 2 * 60 * 1000;
const feedCache = new Map<string, { data: GbfsFeedData; at: number }>();

function cachedFeed(url: string | null): GbfsFeedData | null {
  if (url == null) return null;
  const hit = feedCache.get(url);
  return hit != null && Date.now() - hit.at < CACHE_TTL_MS ? hit.data : null;
}

/**
 * Fetches and parses GBFS feed data from an auto-discovery URL.
 * Files load through useGbfsFetchJson (direct, or the proxy for CORS-blocked
 * or authenticated feeds).
 */
export function useGbfsFeedData(
  autoDiscoveryUrl: string | null,
): UseGbfsFeedDataResult {
  const [feedData, setFeedData] = useState<GbfsFeedData | null>(() =>
    cachedFeed(autoDiscoveryUrl),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchJson = useGbfsFetchJson();

  const fetchFeedData = useCallback(
    async (force = false) => {
      if (autoDiscoveryUrl == null || autoDiscoveryUrl.trim() === '') return;
      const cached = force ? null : cachedFeed(autoDiscoveryUrl);
      if (cached != null) {
        setFeedData(cached);
        return;
      }

      // Abort previous request
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);

      try {
        // 1. Fetch auto-discovery
        const autoDiscovery = await fetchJson(
          autoDiscoveryUrl,
          controller.signal,
        );

        // 2. Parse feed URLs
        const feedUrls: GbfsFeedUrls = parseAutoDiscovery(autoDiscovery);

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
            feedPromises[key] = fetchJson(url, controller.signal).catch(
              () => ({}),
            );
          }
        }

        const keys = Object.keys(feedPromises);
        const values = await Promise.all(Object.values(feedPromises));

        const responses: ParsedFeedResponses = {
          autoDiscovery,
        };
        for (let i = 0; i < keys.length; i++) {
          (responses as unknown as Record<string, unknown>)[keys[i]] =
            values[i];
        }

        // 4. Build unified data
        const data = buildGbfsFeedData(responses);
        feedCache.set(autoDiscoveryUrl, { data, at: Date.now() });
        setFeedData(data);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(
          err instanceof Error ? err.message : 'Failed to load GBFS data',
        );
      } finally {
        setLoading(false);
      }
    },
    [autoDiscoveryUrl, fetchJson],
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
