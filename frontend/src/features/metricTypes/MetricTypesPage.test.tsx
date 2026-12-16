/**
 * The metric types page: the catalogue for everyone, and adding, changing,
 * retiring, deleting and recording thresholds for an administrator. Scenarios
 * from specs/metric-types ("The metric types page") and specs/authorization
 * ("A leader sees the metric types without controls").
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MetricTypesPage } from './MetricTypesPage';
import { renderWithLanguage } from '../../test/render';
import { en } from '../../i18n/en';
import { pl } from '../../i18n/pl';
import type { Language } from '../../i18n/languages';
import type { MetricType } from '../../api/metricTypes';
import type { Threshold } from '../../api/metrics';

const ADMIN = 'admin@example.com';
const LEADER = 'anna@example.com';

const THRESHOLD: Threshold = {
  id: 'th-1',
  metric_id: 'type-availability',
  effective_from: '2026-10-01',
  target_value: null,
  green_pct: null,
  amber_pct: null,
  green_lo: '99.5',
  green_hi: null,
  amber_lo: '99',
  amber_hi: null,
  reason: 'Company SLA',
  recorded_by_email: ADMIN,
  recorded_by_display_name: 'Admin',
  recorded_at: '2026-10-01T08:00:00Z',
};

/** A type that says nothing of its colours, as every number type does. */
const NO_MEANINGS = { green_meaning: null, amber_meaning: null, red_meaning: null };

function metricType(overrides: Partial<MetricType> = {}): MetricType {
  return {
    id: 'type-availability',
    name: 'Availability',
    unit: '%',
    decimals: 2,
    value_domain: 'number',
    direction: 'higher_is_better',
    retired: false,
    threshold: THRESHOLD,
    linked_metrics: 2,
    ...NO_MEANINGS,
    ...overrides,
  };
}

/** The standard RAG type, saying only what red means. */
const RAG = metricType({
  id: 'type-rag',
  name: 'RAG Status',
  unit: '',
  decimals: 0,
  value_domain: 'rag',
  direction: null,
  threshold: null,
  linked_metrics: 3,
  red_meaning: 'The deadline or budget will be missed',
});

function jsonResponse(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

function errorResponse(status: number, field: string | null, code: string) {
  return jsonResponse({ errors: [{ field, code, message: 'developer text' }] }, status);
}

const fetchMock = vi.fn();
let catalogue: MetricType[];

function serve(write: (url: string, init: RequestInit) => Response | undefined = () => undefined) {
  fetchMock.mockImplementation((url: string, init: RequestInit = {}) => {
    if ((init.method ?? 'GET') !== 'GET') {
      return Promise.resolve(write(url, init) ?? jsonResponse(catalogue[0], 200));
    }
    if (url.endsWith('/thresholds')) return Promise.resolve(jsonResponse([THRESHOLD]));
    return Promise.resolve(jsonResponse(catalogue));
  });
}

function writes(): [string, RequestInit][] {
  const calls = fetchMock.mock.calls as [string, RequestInit | undefined][];
  return calls.filter(
    (call): call is [string, RequestInit] =>
      call[1]?.method !== undefined && call[1].method !== 'GET',
  );
}

function lastWrite(): [string, string, unknown] {
  const [url, init] = writes().at(-1) ?? ['', {}];
  return [url, init.method ?? '', init.body ? JSON.parse(String(init.body)) : undefined];
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  catalogue = [
    metricType(),
    metricType({
      id: 'type-security',
      name: 'Security findings',
      unit: '',
      decimals: 0,
      direction: 'lower_is_better',
      retired: true,
      threshold: null,
      linked_metrics: 0,
    }),
  ];
  serve();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderPage(
  language: Language = 'en',
  auth: { email?: string; isAdmin?: boolean } = { email: ADMIN, isAdmin: true },
) {
  await renderWithLanguage(<MetricTypesPage />, language, { route: '/metric-types', auth });
  const catalogueText = language === 'en' ? en : pl;
  return screen.findByRole('list', { name: catalogueText.metricTypes.listLabel });
}

const controls = [
  en.metricTypes.add,
  /^Edit:/,
  /^Change threshold:/,
  /^Retire:/,
  /^Bring back:/,
  /^Delete:/,
];

describe('the metric types page', () => {
  it('the catalogue is shown', async () => {
    const list = await renderPage('en', { email: LEADER });

    const [availability, security] = within(list).getAllByRole('listitem');
    expect(availability).toHaveTextContent('Availability');
    expect(availability).toHaveTextContent(
      `${en.direction.higher_is_better} · % · Decimals: 2 · Linked metrics: 2`,
    );
    expect(availability).toHaveTextContent('Green from 99.50 %, amber from 99.00 %');
    expect(availability).not.toHaveTextContent(en.metrics.retired);
    expect(security).toHaveTextContent(en.metrics.retired);
    expect(security).toHaveTextContent('Linked metrics: 0');
    expect(security).toHaveTextContent(en.threshold.none);
  });

  it("a type's threshold reads as a target value", async () => {
    // Scenario: A type's threshold reads as a target value.
    catalogue = [
      metricType({
        threshold: {
          ...THRESHOLD,
          target_value: '100',
          green_pct: '5',
          amber_pct: '10',
          green_lo: '95',
          amber_lo: '90',
        },
      }),
    ];
    const list = await renderPage('en', { email: LEADER });

    const [availability] = within(list).getAllByRole('listitem');
    expect(availability!.textContent?.replace(/\u00a0/g, ' ')).toContain(
      'Target value 100.00 % · green −5% · amber −10%',
    );
    expect(availability).not.toHaveTextContent('Green from');
  });

  it('The add form is hidden until asked for', async () => {
    await renderPage();

    expect(screen.getByRole('button', { name: en.metricTypes.add })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(en.metrics.nameLabel)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(en.metrics.unitLabel)).not.toBeInTheDocument();
  });

  it('a type is added from the dialog', async () => {
    serve((url) => {
      if (url !== '/api/metric-types') return undefined;
      const added = metricType({
        id: 'type-uptime',
        name: 'Service availability',
        linked_metrics: 0,
      });
      catalogue = [...catalogue, added];
      return jsonResponse(added, 201);
    });
    const user = userEvent.setup();
    const list = await renderPage();

    await user.click(screen.getByRole('button', { name: en.metricTypes.add }));
    const dialog = within(screen.getByRole('dialog', { name: en.metricTypes.add }));
    // A definition only: a type has no placement on any board.
    expect(dialog.queryByLabelText(en.metrics.groupLabel)).not.toBeInTheDocument();
    expect(dialog.queryByLabelText(en.metrics.ownerLabel)).not.toBeInTheDocument();
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'Service availability');
    await user.type(dialog.getByLabelText(en.metrics.unitLabel), '%');
    const decimals = dialog.getByLabelText(en.metrics.decimalsLabel);
    await user.clear(decimals);
    await user.type(decimals, '2');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    expect(lastWrite()).toEqual([
      '/api/metric-types',
      'POST',
      { name: 'Service availability', unit: '%', decimals: 2, direction: 'higher_is_better' },
    ]);
    expect(await within(list).findByText('Service availability')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a rejection keeps the dialog open', async () => {
    serve(() => errorResponse(409, 'name', 'metric_type_name.duplicate'));
    const user = userEvent.setup();
    await renderPage();

    await user.click(screen.getByRole('button', { name: en.metricTypes.add }));
    const dialog = within(screen.getByRole('dialog', { name: en.metricTypes.add }));
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'availability');
    await user.type(dialog.getByLabelText(en.metrics.unitLabel), '%');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    expect(await dialog.findByRole('alert')).toHaveTextContent(
      en.errors['metric_type_name.duplicate'],
    );
    const name = dialog.getByLabelText(en.metrics.nameLabel);
    expect(name).toHaveValue('availability');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(dialog.getByLabelText(en.metrics.unitLabel)).toHaveValue('%');
  });

  it('changes a metric type without sending its direction, which it shows as fixed', async () => {
    const user = userEvent.setup();
    const list = await renderPage();

    await user.click(within(list).getByRole('button', { name: 'Edit: Availability' }));
    const row = within(list).getAllByRole('listitem')[0]!;
    expect(within(row).getByLabelText(en.metrics.directionLabel)).toBeDisabled();
    expect(within(row).queryByLabelText(en.metrics.groupLabel)).not.toBeInTheDocument();
    const name = within(row).getByLabelText(en.metrics.nameLabel);
    await user.clear(name);
    await user.type(name, 'Uptime');
    await user.click(within(row).getByRole('button', { name: en.metrics.save }));

    expect(lastWrite()).toEqual([
      '/api/metric-types/type-availability',
      'PATCH',
      { name: 'Uptime', unit: '%', decimals: 2 },
    ]);
  });

  it('shows a rename that another type already uses', async () => {
    serve(() => errorResponse(409, 'name', 'metric_type_name.duplicate'));
    const user = userEvent.setup();
    const list = await renderPage();

    await user.click(within(list).getByRole('button', { name: 'Edit: Availability' }));
    await user.click(within(list).getByRole('button', { name: en.metrics.save }));

    expect(await within(list).findByRole('alert')).toHaveTextContent(
      en.errors['metric_type_name.duplicate'],
    );
  });

  it('retires a metric type and brings a retired one back', async () => {
    const user = userEvent.setup();
    const list = await renderPage();

    await user.click(within(list).getByRole('button', { name: 'Retire: Availability' }));
    expect(lastWrite()).toEqual([
      '/api/metric-types/type-availability',
      'PATCH',
      { retired: true },
    ]);
    await user.click(within(list).getByRole('button', { name: 'Bring back: Security findings' }));
    expect(lastWrite()).toEqual(['/api/metric-types/type-security', 'PATCH', { retired: false }]);
  });

  it('deletes a metric type, and says why a linked one cannot be', async () => {
    // Scenario: Deleting a linked type is refused.
    serve(() => errorResponse(409, null, 'metric_type.in_use'));
    const user = userEvent.setup();
    const list = await renderPage();

    await user.click(within(list).getByRole('button', { name: 'Delete: Availability' }));

    expect(lastWrite()).toEqual(['/api/metric-types/type-availability', 'DELETE', undefined]);
    expect(await within(list).findByRole('alert')).toHaveTextContent(
      en.errors['metric_type.in_use'],
    );
  });

  it('records a threshold version for a type', async () => {
    const user = userEvent.setup();
    const list = await renderPage();

    await user.click(within(list).getByRole('button', { name: 'Change threshold: Availability' }));
    const dialog = screen.getByRole('dialog', { name: 'New threshold for Availability' });
    const from = within(dialog).getByLabelText(en.metrics.effectiveFromLabel);
    await user.clear(from);
    await user.type(from, '2026-10-01');
    await user.type(within(dialog).getByLabelText(en.metrics.targetValueLabel), '100');
    await user.type(within(dialog).getByLabelText(en.metrics.greenPctLabel), '0.5');
    await user.type(within(dialog).getByLabelText(en.metrics.amberPctLabel), '1');
    expect(
      within(dialog)
        .getByText(/^Amounts to:/)
        .textContent?.replace(/\u00a0/g, ' '),
    ).toBe('Amounts to: Green from 99.50 %, amber from 99.00 %');
    await user.type(within(dialog).getByLabelText(en.metrics.reasonLabel), 'Company SLA');
    await user.click(within(dialog).getByRole('button', { name: en.metrics.recordThreshold }));

    expect(lastWrite()).toEqual([
      '/api/metric-types/type-availability/thresholds',
      'POST',
      {
        effective_from: '2026-10-01',
        reason: 'Company SLA',
        target_value: '100',
        green_pct: '0.5',
        amber_pct: '1',
      },
    ]);
  });

  it('records a range for a type with a target value of 0', async () => {
    const user = userEvent.setup();
    const list = await renderPage();

    await user.click(within(list).getByRole('button', { name: 'Change threshold: Availability' }));
    const dialog = screen.getByRole('dialog', { name: 'New threshold for Availability' });
    await user.type(within(dialog).getByLabelText(en.metrics.targetValueLabel), '0');
    await user.type(within(dialog).getByLabelText(en.metrics.greenFrom), '99.5');
    await user.type(within(dialog).getByLabelText(en.metrics.amberFrom), '99');
    await user.type(within(dialog).getByLabelText(en.metrics.reasonLabel), 'Company SLA');
    await user.click(within(dialog).getByRole('button', { name: en.metrics.recordThreshold }));

    expect(lastWrite()[2]).toEqual({
      effective_from: expect.any(String),
      reason: 'Company SLA',
      target_value: '0',
      green: '99.5',
      amber: '99',
    });
  });

  it('shows an invalid threshold version as the API reports it', async () => {
    // Scenario: Invalid versions are refused as for a board's metric.
    serve(() => errorResponse(422, null, 'threshold.order_invalid'));
    const user = userEvent.setup();
    const list = await renderPage();

    await user.click(within(list).getByRole('button', { name: 'Change threshold: Availability' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(en.metrics.targetValueLabel), '100');
    await user.type(within(dialog).getByLabelText(en.metrics.greenPctLabel), '10');
    await user.type(within(dialog).getByLabelText(en.metrics.amberPctLabel), '5');
    await user.type(within(dialog).getByLabelText(en.metrics.reasonLabel), 'SLA');
    await user.click(within(dialog).getByRole('button', { name: en.metrics.recordThreshold }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      en.errors['threshold.order_invalid'],
    );
  });

  it('shows a type’s threshold history to anyone', async () => {
    const user = userEvent.setup();
    const list = await renderPage('en', { email: LEADER });

    await user.click(within(list).getByRole('button', { name: 'Threshold history: Availability' }));

    expect(await within(list).findByText(/Company SLA/)).toHaveTextContent('Admin');
    expect(within(list).getByText(/Company SLA/)).not.toHaveTextContent(ADMIN);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/metric-types/type-availability/thresholds',
      expect.anything(),
    );
  });

  it('a leader sees the metric types without controls', async () => {
    // Scenario: A leader sees the metric types without controls.
    const leaderList = await renderPage('en', { email: LEADER });

    expect(within(leaderList).getAllByRole('listitem')).toHaveLength(2);
    for (const name of controls) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByLabelText(en.metrics.nameLabel)).not.toBeInTheDocument();

    cleanup();
    await renderPage('en', { email: ADMIN, isAdmin: true });

    for (const name of controls) {
      expect(screen.getAllByRole('button', { name }).length).toBeGreaterThan(0);
    }
  });

  it('reads in Polish, numbers included', async () => {
    const list = await renderPage('pl');

    expect(screen.getByRole('heading', { name: pl.metricTypes.heading })).toBeInTheDocument();
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent(
      'Zielony od 99,50 %, żółty od 99,00 %',
    );
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('Połączone wskaźniki: 2');
    expect(screen.getByRole('button', { name: pl.metricTypes.add })).toBeInTheDocument();
  });

  it('says when the catalogue is empty', async () => {
    catalogue = [];
    await renderWithLanguage(<MetricTypesPage />, 'en', { route: '/metric-types' });

    expect(await screen.findByText(en.metricTypes.empty)).toBeInTheDocument();
  });

  it('says when the catalogue could not be loaded', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(errorResponse(500, null, 'x')));
    await renderWithLanguage(<MetricTypesPage />, 'en', { route: '/metric-types' });

    expect(await screen.findByRole('alert')).toHaveTextContent(en.metricTypes.loadFailed);
  });
});

describe('RAG types on the metric types page', () => {
  it('A RAG type is listed', async () => {
    catalogue = [RAG];
    const list = await renderPage();

    const row = within(list).getByText('RAG Status').closest('li')!;
    expect(row).toHaveTextContent(`${en.rag.kind} · Linked metrics: 3`);
    expect(within(row).getByRole('list', { name: en.rag.meaningsLegend })).toHaveTextContent(
      'Red: The deadline or budget will be missed',
    );
    expect(row).not.toHaveTextContent(/threshold|decimals/i);
    expect(
      within(row)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([en.metrics.edit, en.metrics.retire, en.metrics.delete]);
  });

  it('says when a RAG type describes none of its colours', async () => {
    catalogue = [{ ...RAG, ...NO_MEANINGS }];
    const list = await renderPage('pl');

    expect(within(list).getByRole('listitem')).toHaveTextContent(pl.rag.noMeanings);
  });

  it('A RAG type is added from the dialog', async () => {
    serve(() => {
      const added = { ...RAG, ...NO_MEANINGS, id: 'type-schedule', name: 'Schedule status' };
      catalogue = [...catalogue, added];
      return jsonResponse(added, 201);
    });
    const user = userEvent.setup();
    const list = await renderPage();

    await user.click(screen.getByRole('button', { name: en.metricTypes.add }));
    const dialog = within(screen.getByRole('dialog', { name: en.metricTypes.add }));
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'Schedule status');
    const kinds = within(dialog.getByRole('radiogroup', { name: en.rag.kindLegend }));
    expect(kinds.getByRole('radio', { name: en.rag.kindNumber })).toBeChecked();
    await user.click(kinds.getByRole('radio', { name: en.rag.kindRag }));
    for (const label of [
      en.metrics.unitLabel,
      en.metrics.decimalsLabel,
      en.metrics.directionLabel,
    ]) {
      expect(dialog.queryByLabelText(label)).not.toBeInTheDocument();
    }
    await user.type(dialog.getByLabelText(en.rag.green_meaning), 'On plan');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    expect(lastWrite()).toEqual([
      '/api/metric-types',
      'POST',
      {
        value_domain: 'rag',
        name: 'Schedule status',
        ...NO_MEANINGS,
        green_meaning: 'On plan',
      },
    ]);
    expect(await within(list).findByText('Schedule status')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('The meanings are changed on the page', async () => {
    catalogue = [RAG];
    const amber = 'At risk, the team can recover it';
    serve(() => {
      catalogue = [{ ...RAG, amber_meaning: amber }];
      return jsonResponse(catalogue[0]);
    });
    const user = userEvent.setup();
    const list = await renderPage();

    await user.click(within(list).getByRole('button', { name: 'Edit: RAG Status' }));
    expect(within(list).queryByLabelText(en.metrics.unitLabel)).not.toBeInTheDocument();
    expect(within(list).getByLabelText(en.rag.red_meaning)).toHaveValue(RAG.red_meaning);
    await user.type(within(list).getByLabelText(en.rag.amber_meaning), amber);
    await user.click(within(list).getByRole('button', { name: en.metrics.save }));

    expect(lastWrite()).toEqual([
      '/api/metric-types/type-rag',
      'PATCH',
      {
        name: 'RAG Status',
        green_meaning: null,
        amber_meaning: amber,
        red_meaning: RAG.red_meaning,
      },
    ]);
    expect(await within(list).findByText(`Amber: ${amber}`)).toBeInTheDocument();
    expect(within(list).queryByLabelText(en.rag.amber_meaning)).not.toBeInTheDocument();
  });

  it('shows a meaning that is too long against its own field', async () => {
    catalogue = [RAG];
    serve(() => errorResponse(422, 'amber_meaning', 'metric_type_meaning.too_long'));
    const user = userEvent.setup();
    const list = await renderPage();

    await user.click(within(list).getByRole('button', { name: 'Edit: RAG Status' }));
    await user.click(within(list).getByRole('button', { name: en.metrics.save }));

    const text = en.errors['metric_type_meaning.too_long'];
    expect(await within(list).findByRole('alert')).toHaveTextContent(text);
    const amber = within(list).getByLabelText(en.rag.amber_meaning);
    expect(amber).toHaveAttribute('aria-invalid', 'true');
    expect(amber).toHaveAccessibleDescription(text);
    expect(within(list).getByLabelText(en.rag.red_meaning)).toHaveAttribute(
      'aria-invalid',
      'false',
    );
  });
});
