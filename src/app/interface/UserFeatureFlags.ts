import type { components } from '../services/user-service-api-types';

/** Raw feature flag shape returned by the user service API. */
export type FeatureFlag = components['schemas']['FeatureFlag'];

/** The value types the user service can declare for a flag. */
export type FeatureFlagValueType = FeatureFlag['value_type'];

/**
 * Typed map of all known user feature flags.
 * Add new flags here, then to defaultUserFeatureFlags and
 * userFeatureFlagValueTypes; TypeScript flags any you miss.
 */
export interface UserFeatureFlags {
  /** Enable feed subscription / notifications UI */
  isNotificationsEnabled: boolean;
  /** Enable the Seal of Reliability filter in the feeds search */
  isSealFilterEnabled: boolean;
  /** Enable all of the Seal of Reliability UI elements to display on the app */
  isSealEnabled: boolean;
  /** Enable the Garage: upload GTFS datasets and convert them to Parquet */
  isGarageEnabled: boolean;
  /** Show the validation report and its tours for catalog datasets in the Garage viewer */
  isGarageQualityEnabled: boolean;
  /** Point validator links at the in-app GBFS validator instead of the legacy one */
  isGbfsValidatorEnabled: boolean;
}

/**
 * In-code fallback, used when the API omits a flag (e.g. it is disabled) or
 * cannot be reached. Keep every flag off here: rollout happens by changing the
 * flag's default in the user service, served by `GET /v1/feature_flags`.
 */
export const defaultUserFeatureFlags: UserFeatureFlags = {
  isNotificationsEnabled: false,
  isSealFilterEnabled: false,
  isSealEnabled: false,
  isGarageEnabled: false,
  isGarageQualityEnabled: false,
  isGbfsValidatorEnabled: false,
};

/** Union of all known feature flag IDs — derived from UserFeatureFlags. */
export type UserFeatureFlagId = keyof UserFeatureFlags;

/**
 * The `value_type` each flag must be configured with in the user service. A
 * flag configured with any other type keeps its in-code fallback.
 */
export const userFeatureFlagValueTypes: Record<
  UserFeatureFlagId,
  FeatureFlagValueType
> = {
  isNotificationsEnabled: 'boolean',
  isSealFilterEnabled: 'boolean',
  isSealEnabled: 'boolean',
  isGarageEnabled: 'boolean',
  isGarageQualityEnabled: 'boolean',
  isGbfsValidatorEnabled: 'boolean',
};

/**
 * Which values each `value_type` accepts. The schema types `value` as unknown,
 * so a value that doesn't fit its declared type (a string 'false' on a boolean,
 * numeric, array or json flag, say) is rejected rather than trusted.
 */
const isValidValueFor: Record<
  FeatureFlagValueType,
  (value: unknown) => boolean
> = {
  boolean: (value) => typeof value === 'boolean',
  string: (value) => typeof value === 'string',
  numeric: (value) => typeof value === 'number' && Number.isFinite(value),
  array: (value) => Array.isArray(value),
  json: (value) =>
    typeof value === 'object' && value !== null && !Array.isArray(value),
};

/** Whether `value` is a valid value for a flag of type `valueType`. */
export function isValidFeatureFlagValue(
  valueType: FeatureFlagValueType,
  value: unknown,
): boolean {
  return Object.hasOwn(isValidValueFor, valueType)
    ? isValidValueFor[valueType](value)
    : false;
}

/**
 * Merges a FeatureFlag[] array from the API into the typed UserFeatureFlags map.
 * Unknown flag IDs (not in defaultUserFeatureFlags) are ignored.
 * Missing flags fall back to their default value, and so do flags configured
 * with a different `value_type` than userFeatureFlagValueTypes expects, or with
 * a value that isn't valid for that type.
 */
export function toUserFeatureFlags(apiFlags: FeatureFlag[]): UserFeatureFlags {
  const result: UserFeatureFlags = { ...defaultUserFeatureFlags };
  for (const flag of apiFlags) {
    // Own keys only: `in` would also match inherited names like `toString`.
    if (!Object.hasOwn(result, flag.id)) continue;
    const id = flag.id as UserFeatureFlagId;
    const expectedType = userFeatureFlagValueTypes[id];
    if (
      flag.value_type === expectedType &&
      isValidFeatureFlagValue(expectedType, flag.value)
    ) {
      // Writing through a union key requires widening to unknown — TypeScript
      // computes the required type as the intersection of all property types,
      // which collapses to never for mixed-type interfaces. value is unknown
      // in the schema; consumers receive the fully-typed UserFeatureFlags object.
      (result as Record<UserFeatureFlagId, unknown>)[id] = flag.value;
    }
  }
  return result;
}
