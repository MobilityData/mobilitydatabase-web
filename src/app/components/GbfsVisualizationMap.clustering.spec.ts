import { knownFormFactor } from './GbfsVisualizationMap.clustering';

describe('knownFormFactor', () => {
  it('keeps form factors the map can draw', () => {
    expect(knownFormFactor('bicycle')).toBe('bicycle');
  });

  it('falls back to other for unknown and inherited names', () => {
    expect(knownFormFactor('hoverboard')).toBe('other');
    expect(knownFormFactor('constructor')).toBe('other');
    expect(knownFormFactor('__proto__')).toBe('other');
    expect(knownFormFactor('toString')).toBe('other');
  });
});
