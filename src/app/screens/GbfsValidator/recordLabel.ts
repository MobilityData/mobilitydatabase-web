import type { GbfsFeedData } from '../../services/gbfs/gbfs-feed-types';
import {
  errorFacts,
  recordInfo,
  toPointer,
} from './components/errorDetails/jsonLines';
import type { FileError } from './errorGrouping';
import { stationAtFileIndex, vehicleAtFileIndex } from './mapErrorOverlay';

export interface RecordLabel {
  /** e.g. `Station #12`, or the file name for file-level errors. */
  title: string;
  /** e.g. `Berri / Ontario`, when the parsed feed has one. */
  name: string | null;
}

/**
 * Which record an error is about, in words. Names come from the parsed feed,
 * by the same lookup the map uses, so they appear once it has loaded.
 */
export function recordLabel(
  fileName: string,
  instancePath: string | undefined,
  feedData: GbfsFeedData | null,
): RecordLabel {
  const pointer = toPointer(instancePath);
  const { title } = recordInfo({}, pointer, fileName);
  let name: string | null = null;
  const station = pointer.match(/^\/data\/stations\/(\d+)/);
  const vehicle = pointer.match(/^\/data\/(?:bikes|vehicles)\/(\d+)/);
  const type = pointer.match(/^\/data\/vehicle_types\/(\d+)/);
  if (feedData != null) {
    if (station != null) {
      name =
        stationAtFileIndex(fileName, Number(station[1]), feedData)?.station
          .name ?? null;
    } else if (vehicle != null) {
      name =
        vehicleAtFileIndex(fileName, Number(vehicle[1]), feedData)
          ?.vehicle_id ?? null;
    } else if (type != null) {
      const t = feedData.vehicleTypes[Number(type[1])];
      name = t?.name ?? t?.vehicle_type_id ?? null;
    }
  }
  return { title, name: name === '' ? null : name };
}

/** The value the validator rejected, when its message names one. */
export function reportedValue(error: FileError): string | null {
  const kw = error.keyword ?? '';
  if (kw !== 'enum' && kw !== 'minimum' && kw !== 'maximum') return null;
  const { found } = errorFacts(error, null);
  if (found == null) return null;
  try {
    const v: unknown = JSON.parse(found);
    return typeof v === 'string' ? v : found;
  } catch {
    return found;
  }
}
