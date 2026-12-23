/**
 * How a metric is named among a board's other metrics: a project's metric
 * after the project's code, a product's after the product's name, as
 * "PRJ-042 · Budget consumed"; any other metric by its name alone. A
 * project's or product's own page shows the bare name instead.
 */
import type { Derivation, MetricParent } from './metrics';

/** A project by its code, a product by its name; nothing for neither. */
export function parentLabel({ project, product }: MetricParent): string | undefined {
  return project?.code ?? product?.name;
}

export function metricLabel(metric: MetricParent & { name: string }): string {
  const parent = parentLabel(metric);
  return parent ? `${parent} · ${metric.name}` : metric.name;
}

/** Where a metric's number comes from. */
export type MetricSource = 'inherited' | 'project' | 'product' | 'derivation' | 'custom';

/**
 * A metric's source, read from what every metric read already carries and
 * never stored. An inherited metric is that whatever its own source: what
 * matters on this board is that another team records it. The database never
 * derives a project's or product's metric, so at most one of the other three
 * is set.
 */
export function metricSource(
  metric: MetricParent & { derivation: Derivation | null; inherited?: boolean },
): MetricSource {
  if (metric.inherited) return 'inherited';
  if (metric.project) return 'project';
  if (metric.product) return 'product';
  return metric.derivation ? 'derivation' : 'custom';
}
