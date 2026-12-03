'use client';

import { useMemo } from 'react';
import {
  errorFacts,
  recordInfo,
  type ErrorFacts,
  type JSONValue,
  type RecordInfo,
} from './jsonLines';
import { resolveJsonPointer } from '../../errorDetailsUtils';
import type { FileError } from '../../errorGrouping';
import { useFileJson, type FileJsonState } from './useFileJson';

export interface ErrorTarget {
  fileName: string;
  fileUrl?: string;
  error: FileError;
  /** The file's JSON schema from the validation result, when it has one. */
  schema?: unknown;
}

export interface ErrorView {
  file: FileJsonState;
  json: JSONValue | null;
  facts: ErrorFacts | null;
  /**
   * Whether the error's location is still in the file (for a missing key,
   * the object that lacks it).
   */
  targetFound: boolean;
  recordInfo: RecordInfo | null;
}

export function useErrorView(target: ErrorTarget | null): ErrorView {
  const file = useFileJson(target?.fileUrl);
  const json = file.status === 'ready' ? file.json : null;
  const error = target?.error ?? null;

  const schema = target?.schema;
  const fileName = target?.fileName;
  const facts = useMemo(
    () => (error != null ? errorFacts(error, json, schema, fileName) : null),
    [error, json, schema, fileName],
  );
  const pointer = facts?.pointer ?? null;

  // Checked by pointer, not by formatting the file: the dialog formats only
  // the part it shows.
  const targetFound = useMemo(
    () =>
      json != null &&
      pointer != null &&
      resolveJsonPointer(json, pointer) !== undefined,
    [json, pointer],
  );
  const info = useMemo(
    () =>
      json != null && pointer != null && target != null
        ? recordInfo(json, pointer, target.fileName)
        : null,
    [json, pointer, target],
  );

  return {
    file,
    json,
    facts,
    targetFound,
    recordInfo: info,
  };
}
