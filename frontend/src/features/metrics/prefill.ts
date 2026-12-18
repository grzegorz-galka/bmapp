/**
 * What a derived metric being created takes from its sources (design decision
 * 3 of guided-metric-creation): a type, or the unit, decimals and direction
 * where every source agrees. An aggregate, whose sources are not known yet,
 * takes them from its type or its colour. Never a threshold.
 */
import {
  isColourKind,
  type Colour,
  type DerivationKind,
  type Direction,
  type LinkedMetricType,
} from '../../api/metrics';
import type { MetricType } from '../../api/metricTypes';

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

/** Fewer reds and more greens are better; amber could be meant either way, so it is asked. */
const DIRECTION_OF: Partial<Record<Colour, Direction>> = {
  red: 'lower_is_better',
  green: 'higher_is_better',
};

/**
 * An aggregate's defaults. Every source has its type, so a mean and a sum take
 * what that type gives, the mean following it. A colour kind counts statuses,
 * so its own unit and decimals come from the kind. `type` is undefined while
 * the catalogue does not hold it.
 */
export function prefillFromAggregate(
  kind: DerivationKind,
  colour: Colour | null,
  type: Pick<MetricType, 'id' | 'unit' | 'decimals' | 'direction'> | undefined,
): Prefill {
  if (isColourKind(kind)) {
    const direction = colour ? DIRECTION_OF[colour] : undefined;
    return {
      unit: kind === 'colour_percentage' ? '%' : '',
      decimals: 0,
      ...(direction ? { direction } : {}),
    };
  }
  if (!type) return {};
  return {
    ...(kind === 'mean' ? { typeId: type.id } : {}),
    unit: type.unit,
    decimals: type.decimals,
    ...(type.direction ? { direction: type.direction } : {}),
  };
}
