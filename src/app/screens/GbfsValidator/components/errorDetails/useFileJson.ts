'use client';

import { useEffect, useState } from 'react';
import { useGbfsFetchJson } from '../../hooks/useGbfsFetchJson';
import {
  clearExpiredCaches,
  getCachedJson,
  setCachedJson,
} from '../gbfsContextCache';
import type { JSONValue } from './jsonLines';

export type FileJsonState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; json: JSONValue };

const memory = new Map<string, JSONValue>();

/**
 * The GBFS file an error lives in, fetched like the map's data (directly, or
 * through the proxy for feeds that block browsers or need credentials) and
 * cached in localStorage, plus an in-memory cache so moving between errors
 * of the same file is instant.
 */
export function useFileJson(fileUrl: string | undefined): FileJsonState {
  const fetchJson = useGbfsFetchJson();
  const [state, setState] = useState<FileJsonState>(() => {
    const hit = fileUrl != null ? memory.get(fileUrl) : undefined;
    return hit != null ? { status: 'ready', json: hit } : { status: 'loading' };
  });

  useEffect(() => {
    if (fileUrl == null || fileUrl === '') {
      setState({ status: 'error', message: 'This file has no URL' });
      return;
    }
    const hit = memory.get(fileUrl);
    if (hit != null) {
      setState({ status: 'ready', json: hit });
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setState({ status: 'loading' });
    const load = async (): Promise<void> => {
      clearExpiredCaches();
      let json = getCachedJson(fileUrl);
      if (json == null) {
        json = (await fetchJson(fileUrl, controller.signal)) as JSONValue;
        setCachedJson(fileUrl, json);
      }
      memory.set(fileUrl, json);
      if (!cancelled) setState({ status: 'ready', json });
    };
    load().catch((e: unknown) => {
      if (!cancelled && !controller.signal.aborted) {
        setState({
          status: 'error',
          message: e instanceof Error ? e.message : 'Could not load the file',
        });
      }
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [fileUrl, fetchJson]);

  return state;
}
