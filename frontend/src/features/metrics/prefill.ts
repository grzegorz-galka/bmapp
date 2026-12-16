/**
 * What a derived metric being created takes from its sources (design decision
 * 3 of guided-metric-creation): a type, or the unit, decimals and direction
 * where every source agrees. Never a threshold.
 */
import type { DerivationKind, Direction, LinkedMetricType } from '../../api/metrics';

/** A source metric as the derivation editor reads it. */
export interface PrefillSource {
  metric_type: Pick<LinkedMetricType, 'id'> | null;
  unit: string;
  decimals: number;
  /** Null only for a RAG metric, which is never a source. */
  direction: Direction | null;
}

export interface Prefill {
  typeId?: string;
  unit?: string;
  decimals?: number;
  direction?: Direction;
}

/** The value every source has, if they all have the same one. */
function shared<T>(values: T[]): T | undefined {
  const [first] = values;
  return values.length > 0 && values.every((value) => value === first) ? first : undefined;
}

/**
 * Only a mean, plain or weighted, is of the same kind as its sources, so only
 * it takes their type. A delta of a band metric has no direction of its own:
 * a change towards the band's middle is not better in one direction.
 */
export function prefillFromSources(kind: DerivationKind, sources: PrefillSource[]): Prefill {
  const prefill: Prefill = {};
  const typeId = shared(sources.map((source) => source.metric_type?.id ?? null));
  if ((kind === 'mean' || kind === 'weighted_mean') && typeId) prefill.typeId = typeId;
  const unit = shared(sources.map((source) => source.unit));
  if (unit !== undefined) prefill.unit = unit;
  const decimals = shared(sources.map((source) => source.decimals));
  if (decimals !== undefined) prefill.decimals = decimals;
  const direction = shared(sources.map((source) => source.direction));
  if (direction && (kind !== 'delta' || direction !== 'within_band')) {
    prefill.direction = direction;
  }
  return prefill;
}
