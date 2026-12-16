// What the map popup says about a clicked station, vehicle or zone, and the
// validation errors at its spot. Pure, so it can be tested without a map.

import type { GbfsVehicleType } from '../../services/gbfs/gbfs-feed-types';
import {
  normalizeInstancePath,
  removePathFromMessage,
} from '../../screens/GbfsValidator/errorGrouping';
import { errorRowLabel } from '../../screens/GbfsValidator/errorLabel';
import { vehicleTypeLabels } from './vehicleTypeLabel';

export interface PopupError {
  keyword: string;
  message: string;
  instancePath: string;
  fileName: string;
  fileUrl: string;
}

/** The errors an error-overlay feature carries (as a JSON string). */
export function parseErrors(
  props: Record<string, unknown> | undefined,
): PopupError[] {
  const raw = props?._errors;
  if (typeof raw !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PopupError[]) : [];
  } catch {
    return [];
  }
}

export interface PopupErrorGroup {
  /** The field the problem is about; null for the feed itself. */
  field: string | null;
  message: string;
  count: number;
  /** The occurrence "view" opens. */
  first: PopupError;
}

/** One row per field and problem, most frequent first. */
export function groupErrors(errors: PopupError[]): PopupErrorGroup[] {
  const groups = new Map<string, PopupErrorGroup>();
  for (const e of errors) {
    const label = errorRowLabel({
      normalizedPath: normalizeInstancePath(e.instancePath),
      message: removePathFromMessage(e.message, e.instancePath),
    });
    const key = `${label.field ?? ''}|${label.message}`;
    const group = groups.get(key);
    if (group != null) group.count += 1;
    else
      groups.set(key, {
        field: label.field,
        message: label.message,
        count: 1,
        first: e,
      });
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

const count = (v: unknown): number | null =>
  v == null || v === '' || Number.isNaN(Number(v)) || Number(v) < 0
    ? null
    : Number(v);

export interface StationFacts {
  name: string | null;
  isVirtual: boolean;
  address: string;
  bikes: number | null;
  docks: number | null;
  capacity: number | null;
  renting: boolean;
  returning: boolean;
  installed: boolean;
  /** Vehicles available by type, named from vehicle_types.json. */
  types: Array<{ label: string; count: number }>;
}

export function stationFacts(
  p: Record<string, unknown>,
  vehicleTypes: GbfsVehicleType[],
): StationFacts {
  let available: Array<{ vehicle_type_id: string; count: number }> = [];
  if (
    typeof p.vehicle_types_available === 'string' &&
    p.vehicle_types_available !== 'null'
  ) {
    try {
      const parsed: unknown = JSON.parse(p.vehicle_types_available);
      if (Array.isArray(parsed)) available = parsed as typeof available;
    } catch {
      available = [];
    }
  }
  const labels = vehicleTypeLabels(
    available.map((t) => String(t.vehicle_type_id)),
    vehicleTypes,
  );
  return {
    name: typeof p.name === 'string' && p.name !== '' ? p.name : null,
    isVirtual: p.is_virtual === true,
    address: typeof p.address === 'string' ? p.address : '',
    bikes: count(p.bikes_available),
    docks: count(p.docks_available),
    capacity: count(p.capacity),
    renting: p.is_renting === true,
    returning: p.is_returning === true,
    installed: p.is_installed === true,
    types: available.map((t, i) => ({
      label: labels[i],
      count: Number(t.count) || 0,
    })),
  };
}

export interface VehicleFacts {
  /** "Electric assist bicycle", from vehicle_types.json. */
  label: string | null;
  id: string;
  formFactor: string;
  /** 0 to 100. */
  battery: number | null;
  rangeKm: number | null;
  reserved: boolean;
  disabled: boolean;
  pricingPlanId: string;
}

export function vehicleFacts(
  p: Record<string, unknown>,
  vehicleTypes: GbfsVehicleType[],
): VehicleFacts {
  const typeId = typeof p.vehicle_type_id === 'string' ? p.vehicle_type_id : '';
  const battery = count(p.battery);
  const range = count(p.range_meters);
  return {
    label: typeId !== '' ? vehicleTypeLabels([typeId], vehicleTypes)[0] : null,
    id: typeof p.id === 'string' ? p.id : '',
    formFactor: typeof p.form_factor === 'string' ? p.form_factor : 'other',
    // current_fuel_percent is 0 to 1 in the spec; some feeds send 0 to 100.
    battery: battery == null ? null : battery <= 1 ? battery * 100 : battery,
    rangeKm: range == null ? null : range / 1000,
    reserved: p.is_reserved === true,
    disabled: p.is_disabled === true,
    pricingPlanId:
      typeof p.pricing_plan_id === 'string' ? p.pricing_plan_id : '',
  };
}

export interface ZoneRule {
  ride_start_allowed: boolean;
  ride_end_allowed: boolean;
  ride_through_allowed: boolean;
  station_parking?: boolean;
}

export function zoneRules(p: Record<string, unknown>): ZoneRule[] {
  if (typeof p._rules === 'string') {
    try {
      const parsed: unknown = JSON.parse(p._rules);
      if (Array.isArray(parsed)) return parsed as ZoneRule[];
    } catch {
      return [];
    }
  }
  return [
    {
      ride_start_allowed: p.ride_start_allowed !== false,
      ride_end_allowed: p.ride_end_allowed !== false,
      ride_through_allowed: p.ride_through_allowed !== false,
      station_parking: p.station_parking === true ? true : undefined,
    },
  ];
}

/** The zone's first rule in one word, matching its colour on the map. */
export function zoneVerdict(
  rule: ZoneRule | undefined,
): 'allowed' | 'restricted' | 'forbidden' | 'parking' {
  if (rule == null) return 'allowed';
  const blocked = [
    rule.ride_start_allowed,
    rule.ride_end_allowed,
    rule.ride_through_allowed,
  ].filter((ok) => !ok).length;
  if (blocked === 3) return 'forbidden';
  if (blocked > 0) return 'restricted';
  if (rule.station_parking === true) return 'parking';
  return 'allowed';
}

/** A feature's raw GBFS record(s), pretty-printed for "View raw data". */
export function rawData(p: Record<string, unknown>): string {
  const parse = (v: unknown): unknown => {
    if (typeof v !== 'string') return undefined;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  };
  const raw = parse(p._raw);
  const status = parse(p._raw_status);
  const hasStatus =
    status != null &&
    typeof status === 'object' &&
    Object.keys(status).length > 0;
  return JSON.stringify(
    hasStatus
      ? { station_information: raw, station_status: status }
      : (raw ?? {}),
    null,
    2,
  );
}

const BIKE_FORM_FACTORS = new Set(['bicycle', 'cargo_bicycle']);

/**
 * What a station's available count is counting: "bike" for bike share (or
 * when the feed doesn't say), "vehicle" when the feed has scooters, cars,
 * mopeds… GBFS calls them all `num_bikes_available` before v3.0.
 */
export function vehicleNoun(
  vehicleTypes: GbfsVehicleType[],
): 'bike' | 'vehicle' {
  return vehicleTypes.every((t) => BIKE_FORM_FACTORS.has(t.form_factor))
    ? 'bike'
    : 'vehicle';
}
