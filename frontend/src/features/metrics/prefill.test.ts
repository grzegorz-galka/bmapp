/**
 * Pre-filling a derived metric from its sources: one test per scenario of "A
 * mean of one type takes that type" and "A derived metric's definition is
 * pre-filled from its sources" in specs/derived-metrics/spec.md that is about
 * what is pre-filled; the dialog's own part is in CreateMetricDialog.test.tsx.
 */
import { describe, expect, it } from 'vitest';
import { prefillFromAggregate, prefillFromSources, type PrefillSource } from './prefill';

function source(overrides: Partial<PrefillSource> = {}): PrefillSource {
  return {
    metric_type: null,
    unit: '%',
    decimals: 1,
    direction: 'higher_is_better',
    ...overrides,
  };
}

const AVAILABILITY = { id: 'type-availability' };

describe('pre-filling a derived metric from its sources', () => {
  it('a mean of three availability metrics', () => {
    const sources = [1, 2, 3].map(() => source({ metric_type: AVAILABILITY }));

    expect(prefillFromSources('mean', sources)).toEqual({
      typeId: AVAILABILITY.id,
      unit: '%',
      decimals: 1,
      direction: 'higher_is_better',
    });
    expect(prefillFromSources('weighted_mean', sources).typeId).toBe(AVAILABILITY.id);
  });

  it('sources that agree', () => {
    const both = source({ unit: 'pcs', decimals: 0, direction: 'lower_is_better' });

    expect(prefillFromSources('sum', [both, { ...both }])).toEqual({
      unit: 'pcs',
      decimals: 0,
      direction: 'lower_is_better',
    });
  });

  it('sources that disagree', () => {
    const prefill = prefillFromSources('mean', [
      source({ unit: '%' }),
      source({ unit: 'pct', metric_type: AVAILABILITY }),
    ]);

    expect(prefill).toEqual({ decimals: 1, direction: 'higher_is_better' });
  });

  it('a sum of one type takes no type', () => {
    const bugs = source({ metric_type: { id: 'type-open-bugs' }, unit: 'pcs' });

    expect(prefillFromSources('sum', [bugs, { ...bugs }])).not.toHaveProperty('typeId');
    expect(prefillFromSources('delta', [bugs])).not.toHaveProperty('typeId');
  });

  it('a delta of a band metric', () => {
    expect(prefillFromSources('delta', [source({ direction: 'within_band' })])).toEqual({
      unit: '%',
      decimals: 1,
    });
    // A delta of a metric that is better one way takes that way.
    expect(prefillFromSources('delta', [source({ direction: 'lower_is_better' })])).toMatchObject({
      direction: 'lower_is_better',
    });
  });
});

describe('pre-filling an aggregate', () => {
  it('takes green as better when higher, and leaves amber open', () => {
    expect(prefillFromAggregate('colour_count', 'green', undefined)).toEqual({
      unit: '',
      decimals: 0,
      direction: 'higher_is_better',
    });
    expect(prefillFromAggregate('colour_percentage', 'amber', undefined)).toEqual({
      unit: '%',
      decimals: 0,
    });
  });
});
