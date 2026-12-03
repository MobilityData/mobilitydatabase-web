'use client';

import { useEffect, useState } from 'react';
import {
  useGbfsCacheScope,
  useGbfsFetchJson,
} from '../../hooks/useGbfsFetchJson';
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

// Same lifetime as the localStorage cache, so a fixed feed shows up again.
const MEMORY_TTL_MS = 10 * 60 * 1000;
const memory = new Map<string, { json: JSONValue; at: number }>();

const memoryKey = (url: string, scope: string): string => `${scope}|${url}`;

function fromMemory(url: string | undefined, scope: string): JSONValue | null {
  if (url == null) return null;
  const key = memoryKey(url, scope);
  const hit = memory.get(key);
  if (hit == null) return null;
  if (Date.now() - hit.at < MEMORY_TTL_MS) return hit.json;
  memory.delete(key);
  return null;
}

/**
 * The GBFS file an error lives in, fetched like the map's data (directly, or
 * through the proxy for feeds that block browsers or need credentials), plus
 * an in-memory cache so moving between errors of the same file is instant.
 * Public files are also cached in localStorage; files fetched with
 * credentials never are, and their memory entries are keyed by credentials.
 */
export function useFileJson(fileUrl: string | undefined): FileJsonState {
  const fetchJson = useGbfsFetchJson();
  const scope = useGbfsCacheScope();
  const [state, setState] = useState<FileJsonState>(() => {
    const hit = fromMemory(fileUrl, scope);
    return hit != null ? { status: 'ready', json: hit } : { status: 'loading' };
  });

  useEffect(() => {
    if (fileUrl == null || fileUrl === '') {
      setState({ status: 'error', message: 'This file has no URL' });
      return;
    }
    const hit = fromMemory(fileUrl, scope);
    if (hit != null) {
      setState({ status: 'ready', json: hit });
      return;
    }
    const persist = scope === 'public';
    let cancelled = false;
    const controller = new AbortController();
    setState({ status: 'loading' });
    const load = async (): Promise<void> => {
      clearExpiredCaches();
      let json = persist ? getCachedJson(fileUrl) : null;
      if (json == null) {
        json = (await fetchJson(fileUrl, controller.signal)) as JSONValue;
        if (persist) setCachedJson(fileUrl, json);
      }
      memory.set(memoryKey(fileUrl, scope), { json, at: Date.now() });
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
  }, [fileUrl, fetchJson, scope]);

  return state;
}
