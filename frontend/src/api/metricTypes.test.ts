/**
 * The client for metric types: the catalogue's own resource, and the two
 * board calls that use a type - creating a metric linked to one and detaching
 * a metric from its type. Paths and bodies as design.md decision 9 fixes them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addMetricType,
  addMetricTypeThreshold,
  changeMetricType,
  deleteMetricType,
  getMetricTypes,
  getMetricTypeThresholds,
} from './metricTypes';
import { addMetric, detachMetric } from './metrics';
import { ApiError } from './client';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  // A fresh response per call: a body can be read only once.
  fetchMock.mockImplementation(() =>
    Promise.resolve(new Response(JSON.stringify({}), { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The one request made, as [path, method, parsed body]. */
function sent(): [string, string, unknown] {
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
  return [url, init.method ?? 'GET', init.body ? JSON.parse(String(init.body)) : undefined];
}

describe('the metric types client', () => {
  it('reads the catalogue', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }));

    await expect(getMetricTypes()).resolves.toEqual([]);
    expect(sent()).toEqual(['/api/metric-types', 'GET', undefined]);
  });

  it('adds a metric type with its definition only', async () => {
    await addMetricType({
      name: 'Service availability',
      unit: '%',
      decimals: 2,
      direction: 'higher_is_better',
    });

    expect(sent()).toEqual([
      '/api/metric-types',
      'POST',
      { name: 'Service availability', unit: '%', decimals: 2, direction: 'higher_is_better' },
    ]);
  });

  it('changes and retires a metric type by its identifier', async () => {
    await changeMetricType('type 1', { name: 'Uptime', retired: true });

    expect(sent()).toEqual([
      '/api/metric-types/type%201',
      'PATCH',
      { name: 'Uptime', retired: true },
    ]);
  });

  it('deletes a metric type', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await expect(deleteMetricType('type-1')).resolves.toBeUndefined();
    expect(sent()).toEqual(['/api/metric-types/type-1', 'DELETE', undefined]);
  });

  it('reads and records threshold versions of a type', async () => {
    await getMetricTypeThresholds('type-1');
    expect(sent()).toEqual(['/api/metric-types/type-1/thresholds', 'GET', undefined]);

    const version = {
      effective_from: '2026-10-01',
      reason: 'SLA',
      target_value: '100',
      green_pct: '0.5',
      amber_pct: '1',
    };
    await addMetricTypeThreshold('type-1', version);
    expect(sent()).toEqual(['/api/metric-types/type-1/thresholds', 'POST', version]);
  });

  it('raises the refusal as an ApiError carrying its code', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ errors: [{ field: null, code: 'auth.forbidden', message: 'no' }] }),
        { status: 403 },
      ),
    );

    const failure = await addMetricType({
      name: 'X',
      unit: '',
      decimals: 0,
      direction: 'lower_is_better',
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).errors[0]?.code).toBe('auth.forbidden');
  });
});

describe('a board’s metric and its type', () => {
  it('creates a metric linked to a type without its definition', async () => {
    const create = {
      metric_type_id: 'type-1',
      name: 'Availability (prod)',
      group_id: null,
      owner_employee_id: null,
    };
    await addMetric('team-1', create);

    expect(sent()).toEqual(['/api/teams/team-1/metrics', 'POST', create]);
  });

  it('detaches a metric from its type', async () => {
    await detachMetric('team 1', 'metric-9');

    expect(sent()).toEqual(['/api/teams/team%201/metrics/metric-9/type', 'DELETE', undefined]);
  });
});
