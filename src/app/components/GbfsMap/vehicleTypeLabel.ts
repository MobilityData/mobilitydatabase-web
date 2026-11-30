import type { GbfsVehicleType } from '../../services/gbfs/gbfs-feed-types';

const words = (s: string): string => s.replace(/_/g, ' ');

/**
 * A readable name for a `vehicle_type_id`, from vehicle_types.json: its
 * `name`, else its propulsion and form factor ("Electric assist bicycle"),
 * else the ID itself when the type isn't defined.
 */
export function vehicleTypeLabel(
  vehicleTypeId: string,
  vehicleTypes: GbfsVehicleType[],
): string {
  const vt = vehicleTypes.find((v) => v.vehicle_type_id === vehicleTypeId);
  if (vt == null) return vehicleTypeId;
  if (vt.name != null && vt.name.trim() !== '') return vt.name.trim();
  const kind = [vt.propulsion_type, vt.form_factor]
    .filter((p): p is string => p != null && p !== '' && p !== 'human')
    .map(words)
    .join(' ');
  if (kind === '') return vehicleTypeId;
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

/**
 * Labels for several vehicle types shown together. Types that would read the
 * same ("Electric assist bicycle" twice) get their ID added to tell them apart.
 */
export function vehicleTypeLabels(
  vehicleTypeIds: string[],
  vehicleTypes: GbfsVehicleType[],
): string[] {
  const labels = vehicleTypeIds.map((id) => vehicleTypeLabel(id, vehicleTypes));
  return labels.map((label, i) =>
    labels.indexOf(label) !== labels.lastIndexOf(label) &&
    label !== vehicleTypeIds[i]
      ? `${label} (${vehicleTypeIds[i]})`
      : label,
  );
}
