import { initialOccurrenceCount, nextOccurrenceCount } from './occurrenceBatch';

describe('occurrenceBatch', () => {
  it('starts with one batch, or all of a short list', () => {
    expect(initialOccurrenceCount(286, -1)).toBe(50);
    expect(initialOccurrenceCount(12, -1)).toBe(12);
  });

  it('starts with enough batches to show a linked occurrence', () => {
    expect(initialOccurrenceCount(286, 49)).toBe(50);
    expect(initialOccurrenceCount(286, 50)).toBe(100);
    expect(initialOccurrenceCount(286, 285)).toBe(286);
  });

  it('loads one more batch at a time, up to the total', () => {
    expect(nextOccurrenceCount(50, 286)).toBe(100);
    expect(nextOccurrenceCount(250, 286)).toBe(286);
  });
});
