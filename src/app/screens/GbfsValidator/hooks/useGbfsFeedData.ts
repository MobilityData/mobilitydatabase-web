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

/**
 * Fetches and parses GBFS feed data from an auto-discovery URL.
 * Files load through useGbfsFetchJson (direct, or the proxy for CORS-blocked
 * or authenticated feeds).
 */
export function useGbfsFeedData(
  autoDiscoveryUrl: string | null,
): UseGbfsFeedDataResult {
  const [feedData, setFeedData] = useState<GbfsFeedData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchJson = useGbfsFetchJson();

  const fetchFeedData = useCallback(async () => {
    if (autoDiscoveryUrl == null || autoDiscoveryUrl.trim() === '') return;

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
      const feedPromises: Record<string, Promise<Record<string, unknown>>> = {};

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
        (responses as unknown as Record<string, unknown>)[keys[i]] = values[i];
      }

      // 4. Build unified data
      const data = buildGbfsFeedData(responses);
      setFeedData(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Failed to load GBFS data');
    } finally {
      setLoading(false);
    }
  }, [autoDiscoveryUrl, fetchJson]);

  useEffect(() => {
    void fetchFeedData();
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchFeedData]);

  const handleRefresh = useCallback(() => {
    void fetchFeedData();
  }, [fetchFeedData]);

  return { feedData, loading, error, refresh: handleRefresh };
}
