/** How many occurrences an opened row renders at a time. */
export const OCCURRENCE_BATCH = 50;

/**
 * How many occurrences to render when a row opens: one batch, or enough
 * whole batches to include the occurrence a shared link points at.
 */
export function initialOccurrenceCount(
  total: number,
  activeIndex: number,
  batch = OCCURRENCE_BATCH,
): number {
  const needed = activeIndex >= 0 ? activeIndex + 1 : 1;
  return Math.min(total, Math.ceil(needed / batch) * batch);
}

/** The count after loading one more batch, capped at the total. */
export function nextOccurrenceCount(
  shown: number,
  total: number,
  batch = OCCURRENCE_BATCH,
): number {
  return Math.min(total, shown + batch);
}
