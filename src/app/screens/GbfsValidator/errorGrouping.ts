import type { components } from '../../services/feeds/gbfs-validator-types';

export type GbfsFile = components['schemas']['GbfsFile'];
export type FileError = components['schemas']['FileError'];
export type SystemError = components['schemas']['SystemError'];

export interface GroupedError {
  key: string;
  normalizedPath: string;
  message: string;
  occurrences: Array<{ error: FileError }>;
}

export interface FileGroupedErrors {
  fileName: string;
  fileUrl?: string;
  groups: GroupedError[];
  total: number;
  systemErrors: SystemError[];
}

// Normalize an instancePath by replacing numeric indexes with '*', e.g. /stations/8/items/2 -> /stations/*/items/*
export const normalizeInstancePath = (path: string): string =>
  path.replace(/\/(?:\d+)(?=\/|$)/g, '/*');

// Remove the instancePath substring from the message so identical errors differing only by index are grouped together
export const removePathFromMessage = (message: string, path: string): string =>
  message
    .split(path)
    .join('')
    .replace(/\s{2,}/g, ' ')
    .trim();

/**
 * The files of a result without exact repeats. Some feeds list a file twice
 * (gbfs.json inside its own feeds list), and the validator then reports it
 * twice; counting it once keeps the file and error counts honest.
 */
export function distinctFiles(files: GbfsFile[]): GbfsFile[] {
  const seen = new Set<string>();
  return files.filter((f) => {
    const key = `${f.name ?? ''}|${f.language ?? ''}|${f.url ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The files with each error counted once across languages. Multilingual
 * feeds publish a copy of each file per language, and the validator reports
 * an error in every copy; for totals and the map an error is the same
 * problem whichever copy it was found in. (The results list shows one
 * language at a time, so it keeps every copy's errors.)
 */
export function withoutLanguageRepeats(files: GbfsFile[]): GbfsFile[] {
  const seen = new Set<string>();
  const firstTime = (key: string): boolean => {
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  return distinctFiles(files).map((f) => ({
    ...f,
    errors: (f.errors ?? []).filter((e) =>
      firstTime(`e|${f.name ?? ''}|${e.instancePath ?? ''}|${e.message ?? ''}`),
    ),
    systemErrors: (f.systemErrors ?? []).filter((e) =>
      firstTime(`s|${f.name ?? ''}|${e.error ?? ''}|${e.message ?? ''}`),
    ),
  }));
}

// "123 is not a valid enum value": the rejected value leads the message.
const ENUM_MESSAGE = /^(.*?) is not a valid enum value$/;

export function groupErrorsByFile(files: GbfsFile[]): FileGroupedErrors[] {
  return files.map((file) => {
    const errs = file.errors ?? [];
    const map = new Map<string, GroupedError>();
    for (const err of errs) {
      const path = err.instancePath ?? '';
      const normalizedPath = normalizeInstancePath(path);
      const msgNoPath = removePathFromMessage(err.message ?? '', path);
      // Enum errors that differ only in the rejected value are one problem
      // (each row then shows its own value).
      const groupMessage = ENUM_MESSAGE.test(msgNoPath)
        ? 'is not a valid enum value'
        : msgNoPath;
      const key = `${normalizedPath}::${groupMessage}`;
      let group = map.get(key);
      if (group == undefined) {
        group = {
          key,
          normalizedPath,
          message: msgNoPath,
          occurrences: [],
        };
        map.set(key, group);
      }
      // A group of different rejected values reads "is not a valid enum
      // value"; one shared value keeps it ("KEY is not a valid enum value").
      if (group.message !== msgNoPath) group.message = groupMessage;
      group.occurrences.push({ error: err });
    }
    const groups = Array.from(map.values()).sort(
      (a, b) => b.occurrences.length - a.occurrences.length,
    );
    return {
      fileName: file.name ?? 'unknown',
      fileUrl: file.url,
      groups,
      total: groups.reduce((acc, g) => acc + g.occurrences.length, 0),
      systemErrors: file.systemErrors ?? [],
    };
  });
}
