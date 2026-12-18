import type { Consumer, Feature } from '../components/types';
import { isAdoptedStatus } from './trackerSheet';
import { getStatusText } from './status';

/**
 * Pure view logic for the comparison layout: which consumers are compared by
 * default, how the consumer picker is grouped, and how rows are filtered.
 */

/** Most consumers shown side by side (fewer on narrow screens). */
export const MAX_COMPARED = 4;
/** Consumers compared when the page opens. */
export const DEFAULT_COMPARED = 2;
/** Group label for consumers whose `type` is blank in the sheet. */
export const OTHER_TYPE = 'Other';

const NO_DATE = '9999-12-31';

/** First date the consumer contributed to the tracker. */
export function firstContribution(consumer: Consumer): string {
  if (consumer.updates.length > 0) return consumer.updates[0];
  return consumer.lastUpdate !== '' ? consumer.lastUpdate : NO_DATE;
}

/** Consumers by date of first contribution; ties keep sheet order. */
export function orderByFirstContribution(consumers: Consumer[]): Consumer[] {
  return consumers
    .map((consumer, index) => ({ consumer, index }))
    .sort(
      (a, b) =>
        firstContribution(a.consumer).localeCompare(
          firstContribution(b.consumer),
        ) || a.index - b.index,
    )
    .map(({ consumer }) => consumer);
}

export interface ConsumerGroup {
  type: string;
  consumers: Consumer[];
}

/**
 * Consumers grouped by their sheet category. Larger categories come first,
 * and within a category consumers are ordered by first contribution.
 */
export function groupConsumersByType(consumers: Consumer[]): ConsumerGroup[] {
  const groups = new Map<string, Consumer[]>();
  for (const consumer of orderByFirstContribution(consumers)) {
    const type = consumer.type !== '' ? consumer.type : OTHER_TYPE;
    const list = groups.get(type);
    if (list === undefined) groups.set(type, [consumer]);
    else list.push(consumer);
  }
  return [...groups.entries()]
    .map(([type, list]) => ({ type, consumers: list }))
    .sort(
      (a, b) =>
        b.consumers.length - a.consumers.length || a.type.localeCompare(b.type),
    );
}

/** Ids compared when the page opens: the first ones of the largest group. */
export function defaultComparison(
  consumers: Consumer[],
  count: number = DEFAULT_COMPARED,
): string[] {
  return groupConsumersByType(consumers)
    .flatMap((group) => group.consumers)
    .slice(0, count)
    .map((consumer) => consumer.id);
}

/** How many of these features the consumer has adopted, partially or fully. */
export function countAdopted(features: Feature[], consumerId: string): number {
  return features.filter((feature) =>
    isAdoptedStatus(feature.support[consumerId]?.rawStatus ?? ''),
  ).length;
}

/** Search across the feature name, description and compared consumers' notes. */
export function featureMatchesQuery(
  feature: Feature,
  query: string,
  consumerIds: string[],
): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === '') return true;
  if (feature.name.toLowerCase().includes(needle)) return true;
  if (feature.description.toLowerCase().includes(needle)) return true;
  return consumerIds.some((id) =>
    (feature.support[id]?.details ?? '').toLowerCase().includes(needle),
  );
}

/** True when the compared consumers do not all show the same status. */
export function hasDifferences(
  feature: Feature,
  consumerIds: string[],
): boolean {
  if (consumerIds.length < 2) return true;
  const statuses = consumerIds.map((id) =>
    getStatusText(feature.support[id]?.rawStatus ?? ''),
  );
  return statuses.some((status) => status !== statuses[0]);
}
