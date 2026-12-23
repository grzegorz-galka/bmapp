import type { TFunction } from 'i18next';
import { ApiError } from '../../api/client';
import { metricLabel, parentLabel } from '../../api/metricLabel';
import type { Aggregate, DerivationSource, MetricDefinition } from '../../api/metrics';
import { describeFailure, translateErrorCode } from '../../i18n/apiErrors';
import { sourceName } from '../metrics/DerivationEditor';

/**
 * Why deriving was refused, one sentence per missing piece, each source named
 * from the metric's own derivation. A named source is found by its place in the
 * list, an aggregate's by its metric's identifier: that list is found anew on
 * each read, so a place in the server's may be another project in this page's.
 * Shared by the recording view and the metric detail, so a refusal reads the
 * same in both.
 */
export function notDerivedMessage(
  t: TFunction,
  { metric }: { metric: MetricDefinition },
  error: Error | null,
): string {
  if (!(error instanceof ApiError) || error.errors.length === 0) {
    return describeFailure(t, error) ?? t('errors.generic');
  }
  const sources = metric.derivation?.sources ?? [];
  const aggregate = metric.derivation?.aggregate;
  const nameAt = (field: string | null) => {
    const index = Number(/^sources\[(\d+)\]$/.exec(field ?? '')?.[1] ?? 0);
    const source = sources[index];
    return source ? sourceName(t, source, metric.team_id) : '';
  };
  const found = (field: string | null): DerivationSource | undefined => {
    const id = /^sources\[(.+)\]$/.exec(field ?? '')?.[1];
    return sources.find((source) => source.metric.id === id);
  };
  const messages = error.errors.map((failure) => {
    if (aggregate) {
      if (failure.code === 'derivation.no_sources') {
        return t(`aggregate.noSources_${aggregate.scope}`);
      }
      // Unknown here when it was added after the page loaded: then the code's own text.
      const source = failure.code === 'derivation.source_missing' && found(failure.field);
      if (!source) return translateErrorCode(t, failure);
      const name = metricLabel(source.metric);
      return aggregate.metric_type.value_domain === 'rag'
        ? t('aggregate.statusMissing', { name })
        : t('recording.sourceMissing', { name });
    }
    if (failure.code === 'derivation.source_missing') {
      return t('recording.sourceMissing', { name: nameAt(failure.field) });
    }
    if (failure.code === 'derivation.previous_missing') {
      return t('recording.previousMissing', { name: nameAt(failure.field) });
    }
    return translateErrorCode(t, failure);
  });
  // Two sources this page does not know read the same; saying it once is enough.
  return [...new Set(messages)].join(' ');
}

/**
 * The active projects or products an aggregate found no metric in, or nothing
 * to say. One of another team than `teamId`, the board's, is named with it.
 */
export function withoutMetricMessage(
  t: TFunction,
  aggregate: Aggregate | null,
  teamId: string,
): string | null {
  if (!aggregate || aggregate.without_metric.length === 0) return null;
  return t('aggregate.without', {
    names: aggregate.without_metric
      .map((gap) => {
        const name = parentLabel(gap) ?? '';
        return gap.team.id === teamId
          ? name
          : t('inherited.gapOfTeam', { name, team: gap.team.name });
      })
      .join(', '),
  });
}

/** A canonical decimal string with no sign on zero, no leading or trailing zeros. */
function canonical(value: string): string {
  const negative = value.trim().startsWith('-');
  const [whole = '', fraction = ''] = value.trim().replace(/^[-+]/, '').split('.');
  const digits = whole.replace(/^0+/, '') || '0';
  const places = fraction.replace(/0+$/, '');
  const magnitude = places ? `${digits}.${places}` : digits;
  return negative && magnitude !== '0' ? `-${magnitude}` : magnitude;
}

/**
 * Whether two decimal strings are the same number, exactly: "19.500000", as a
 * recorded NUMERIC(21, 6) travels, equals "19.5". Never through `Number`,
 * which could not hold 15 digits and 6 places.
 */
export function sameDecimal(a: string, b: string): boolean {
  return canonical(a) === canonical(b);
}
