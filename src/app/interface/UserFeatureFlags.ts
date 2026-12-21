import type { components } from '../services/user-service-api-types';

/** Raw feature flag shape returned by the user service API. */
export type FeatureFlag = components['schemas']['FeatureFlag'];

/**
 * Typed map of all known user feature flags.
 * Add new flags here — defaultUserFeatureFlags and UserFeatureFlagId update automatically.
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
 * Merges a FeatureFlag[] array from the API into the typed UserFeatureFlags map.
 * Unknown flag IDs (not in defaultUserFeatureFlags) are ignored.
 * Missing flags fall back to their default value, and so do values whose type
 * doesn't match the flag's declared type.
 */
export function toUserFeatureFlags(apiFlags: FeatureFlag[]): UserFeatureFlags {
  const result: UserFeatureFlags = { ...defaultUserFeatureFlags };
  for (const flag of apiFlags) {
    // Own keys only: `in` would also match inherited names like `toString`.
    if (!Object.hasOwn(result, flag.id)) continue;
    const id = flag.id as UserFeatureFlagId;
    // The schema allows any value type, and a string 'false' would read as
    // enabled, so a value of the wrong type keeps the in-code fallback.
    if (typeof flag.value === typeof defaultUserFeatureFlags[id]) {
      // Writing through a union key requires widening to unknown — TypeScript
      // computes the required type as the intersection of all property types,
      // which collapses to never for mixed-type interfaces. value is unknown
      // in the schema; consumers receive the fully-typed UserFeatureFlags object.
      (result as Record<UserFeatureFlagId, unknown>)[id] = flag.value;
    }
  }
  return result;
}
