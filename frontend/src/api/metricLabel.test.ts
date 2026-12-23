import { describe, expect, it } from 'vitest';
import { metricLabel, metricSource } from './metricLabel';

const PROJECT = { id: 'p1', code: 'PRJ-042', name: 'Billing rewrite', active: true };
const PRODUCT = { id: 'd1', name: 'Customer portal', active: true };
const MEAN = { kind: 'mean' as const, sources: [], aggregate: null };

describe('metricSource', () => {
  it("a project's metric", () => {
    expect(metricSource({ project: PROJECT, product: null, derivation: null })).toBe('project');
  });

  it("a product's metric", () => {
    expect(metricSource({ project: null, product: PRODUCT, derivation: null })).toBe('product');
  });

  it('a derived metric', () => {
    expect(metricSource({ project: null, product: null, derivation: MEAN })).toBe('derivation');
  });

  it('a custom metric', () => {
    expect(metricSource({ project: null, product: null, derivation: null })).toBe('custom');
  });

  it('An inherited metric', () => {
    expect(metricSource({ project: null, product: null, derivation: null, inherited: true })).toBe(
      'inherited',
    );
  });

  it("An inherited project's metric", () => {
    expect(
      metricSource({ project: PROJECT, product: null, derivation: MEAN, inherited: true }),
    ).toBe('inherited');
  });
});

describe('metricLabel', () => {
  it('the label for a project', () => {
    expect(
      metricLabel({
        name: 'Budget consumed',
        project: { id: 'p1', code: 'PRJ-042', name: 'Billing rewrite', active: true },
        product: null,
      }),
    ).toBe('PRJ-042 · Budget consumed');
  });

  it('the label for a product', () => {
    expect(
      metricLabel({
        name: 'NPS',
        project: null,
        product: { id: 'd1', name: 'Customer portal', active: true },
      }),
    ).toBe('Customer portal · NPS');
  });

  it('the label for neither', () => {
    expect(metricLabel({ name: 'Open bugs', project: null, product: null })).toBe('Open bugs');
  });
});
