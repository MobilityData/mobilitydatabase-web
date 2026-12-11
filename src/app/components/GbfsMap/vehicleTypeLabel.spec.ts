import type { GbfsVehicleType } from '../../services/gbfs/gbfs-feed-types';
import { vehicleTypeLabel, vehicleTypeLabels } from './vehicleTypeLabel';

const type = (t: Partial<GbfsVehicleType>): GbfsVehicleType => ({
  vehicle_type_id: '1',
  form_factor: 'bicycle',
  _raw: {},
  ...t,
});

describe('vehicleTypeLabel', () => {
  it('uses the name from vehicle_types.json', () => {
    expect(
      vehicleTypeLabel('2', [type({ vehicle_type_id: '2', name: 'E-Fit' })]),
    ).toBe('E-Fit');
  });

  it('describes a type without a name', () => {
    expect(
      vehicleTypeLabel('2', [
        type({ vehicle_type_id: '2', propulsion_type: 'electric_assist' }),
      ]),
    ).toBe('Electric assist bicycle');
    expect(vehicleTypeLabel('1', [type({ propulsion_type: 'human' })])).toBe(
      'Bicycle',
    );
  });

  it('falls back to the ID for an undefined type', () => {
    expect(vehicleTypeLabel('9', [type({})])).toBe('9');
  });

  it('adds the ID when two types would read the same', () => {
    const types = [
      type({ vehicle_type_id: '2', propulsion_type: 'electric_assist' }),
      type({ vehicle_type_id: '5', propulsion_type: 'electric_assist' }),
      type({ vehicle_type_id: '1', name: 'Classic' }),
    ];
    expect(vehicleTypeLabels(['2', '5', '1'], types)).toEqual([
      'Electric assist bicycle (2)',
      'Electric assist bicycle (5)',
      'Classic',
    ]);
  });
});
