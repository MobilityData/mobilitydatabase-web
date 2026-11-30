'use client';

import { useMemo } from 'react';
import {
  errorFacts,
  formatJsonLines,
  lineRange,
  recordInfo,
  recordPointer,
  targetRange,
  type ErrorFacts,
  type JSONValue,
  type JsonLine,
  type LineRange,
  type RecordInfo,
} from './jsonLines';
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
  /** The whole file, formatted (long arrays off the error's path collapsed). */
  lines: JsonLine[];
  target: LineRange | null;
  record: LineRange | null;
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
  const missingKey = facts?.missingKey ?? null;

  const lines = useMemo(
    () =>
      json != null && pointer != null
        ? formatJsonLines(json, {
            focus: pointer,
            collapseOver: 50,
            missingKey,
          })
        : [],
    [json, pointer, missingKey],
  );

  const range = useMemo(
    () => (pointer != null ? targetRange(lines, pointer, missingKey) : null),
    [lines, pointer, missingKey],
  );
  const record = useMemo(
    () => (pointer != null ? lineRange(lines, recordPointer(pointer)) : null),
    [lines, pointer],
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
    lines,
    target: range,
    record,
    recordInfo: info,
  };
}
