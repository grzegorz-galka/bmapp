/**
 * The metric settings page: adding, editing, retiring and deleting metrics,
 * recording a threshold version, and what a member who may not configure the
 * board sees. "The settings page shows an inherited metric" in specs/inherited-metrics
 * of the add-inherited-metrics change is the last block.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { MetricSettingsPage } from './MetricSettingsPage';
import { renderWithLanguage } from '../../test/render';
import { AddressProbe } from '../../test/AddressProbe';
import { en } from '../../i18n/en';
import { pl } from '../../i18n/pl';
import type { Language } from '../../i18n/languages';
import type {
  Aggregate,
  Derivation,
  Metric,
  MetricGroup,
  MetricLayout,
  Threshold,
} from '../../api/metrics';
import type { MetricType } from '../../api/metricTypes';
import type { Team, TeamDetail } from '../../api/teams';
import { ragDefinition } from '../board/boardFixture';
import controls from '../../styles/controls.module.css';

const TEAM_ID = 'team-1';
const LEADER = 'anna@example.com';
const MEMBER = 'bartek@example.com';
const DEPUTY = 'dora@example.com';

const TEAM: TeamDetail = {
  id: TEAM_ID,
  name: 'Platform',
  board: { id: 'board-1', name: 'Platform', schedule: null },
  members: [
    {
      employee_id: 'emp-anna',
      email: LEADER,
      display_name: 'Anna Nowak',
      is_leader: true,
      is_deputy: false,
    },
    {
      employee_id: 'emp-bartek',
      email: MEMBER,
      display_name: 'Bartek Wiśniewski',
      is_leader: false,
      is_deputy: false,
    },
    {
      employee_id: 'emp-dora',
      email: DEPUTY,
      display_name: 'Dora',
      is_leader: false,
      is_deputy: true,
    },
  ],
};

const THRESHOLD: Threshold = {
  id: 'th-1',
  metric_id: 'metric-revenue',
  effective_from: '2026-10-01',
  target_value: null,
  green_pct: null,
  amber_pct: null,
  green_lo: '95',
  green_hi: null,
  amber_lo: '85',
  amber_hi: null,
  reason: 'Plan for Q4',
  recorded_by_email: LEADER,
  recorded_by_display_name: 'Anna Nowak',
  recorded_at: '2026-10-01T08:00:00Z',
};

const FINANCE: MetricGroup = { id: 'g-finance', name: 'Finance', position: 0 };
const OPERATIONS: MetricGroup = { id: 'g-operations', name: 'Operations', position: 1 };

function metric(overrides: Partial<Metric> = {}): Metric {
  return {
    id: 'metric-revenue',
    team_id: TEAM_ID,
    team: { id: TEAM_ID, name: 'Platform' },
    inherited: false,
    metric_type: null,
    name: 'Revenue',
    unit: 'mln zł',
    decimals: 1,
    value_domain: 'number',
    direction: 'higher_is_better',
    group: FINANCE,
    position: 0,
    owner: null,
    retired: false,
    hidden: false,
    derivation: null,
    project: null,
    product: null,
    threshold: THRESHOLD,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

function errorResponse(status: number, field: string | null, code: string) {
  return jsonResponse({ errors: [{ field, code, message: 'developer text' }] }, status);
}

/** A type that says nothing of its colours, as every number type does. */
const NO_MEANINGS = { green_meaning: null, amber_meaning: null, red_meaning: null };

/** The catalogue of metric types: Availability and Uptime active, Security findings retired. */
function metricType(overrides: Partial<MetricType> = {}): MetricType {
  return {
    id: 'type-availability',
    name: 'Availability',
    unit: '%',
    decimals: 2,
    value_domain: 'number',
    direction: 'higher_is_better',
    retired: false,
    threshold: {
      ...THRESHOLD,
      id: 'th-type',
      metric_id: 'type-availability',
      target_value: '100',
      green_pct: '5',
      amber_pct: '10',
      green_lo: '95',
      amber_lo: '90',
      reason: 'Company SLA',
    },
    linked_metrics: 1,
    ...NO_MEANINGS,
    ...overrides,
  };
}

const TYPES: MetricType[] = [
  metricType(),
  metricType({ id: 'type-security', name: 'Security findings', retired: true }),
  metricType({ id: 'type-uptime', name: 'Uptime', threshold: null, linked_metrics: 0 }),
];

const fetchMock = vi.fn();
let metrics: Metric[];
let groups: MetricGroup[];
let types: MetricType[];

/** Reads answer from the fixtures; writes answer with `write`, or succeed. */
function serve(write: (url: string, init: RequestInit) => Response | undefined = () => undefined) {
  fetchMock.mockImplementation((url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    if (method !== 'GET') {
      return Promise.resolve(write(url, init) ?? jsonResponse(metrics[0], 200));
    }
    if (url.endsWith('/thresholds')) return Promise.resolve(jsonResponse([THRESHOLD]));
    if (url.endsWith('/metric-groups')) return Promise.resolve(jsonResponse(groups));
    if (url.endsWith('/metric-types')) return Promise.resolve(jsonResponse(types));
    if (url.endsWith('/metrics')) return Promise.resolve(jsonResponse(metrics));
    return Promise.resolve(jsonResponse(TEAM));
  });
}

function writes(): [string, RequestInit][] {
  const calls = fetchMock.mock.calls as [string, RequestInit | undefined][];
  return calls.filter(
    (call): call is [string, RequestInit] =>
      call[1]?.method !== undefined && call[1].method !== 'GET',
  );
}

function lastBody(): unknown {
  const [, init] = writes().at(-1) ?? [];
  return JSON.parse(String(init?.body));
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  metrics = [metric()];
  groups = [FINANCE, OPERATIONS];
  types = TYPES;
  serve();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderSettings(
  language: Language = 'en',
  auth: { email?: string; isAdmin?: boolean } = { email: LEADER },
) {
  await renderWithLanguage(
    <Routes>
      <Route path="/teams/:teamId/metrics" element={<MetricSettingsPage />} />
    </Routes>,
    language,
    { route: `/teams/${TEAM_ID}/metrics`, auth },
  );
  const catalogue = language === 'en' ? en : pl;
  await screen.findByRole('heading', {
    name: catalogue.metrics.heading.replace('{{name}}', 'Platform'),
  });
}

/**
 * Opens "Create new metric" and goes through the guided dialog to its details
 * step: a custom metric with no type. `CreateMetricDialog.test.tsx` covers the steps.
 */
async function openDetails(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: en.metrics.create }));
  const dialog = within(screen.getByRole('dialog', { name: en.metrics.create }));
  await user.click(dialog.getByRole('button', { name: en.createMetric.next }));
  await dialog.findByRole('radio', { name: en.createMetric.noType });
  await user.click(dialog.getByRole('button', { name: en.createMetric.next }));
  return dialog;
}

describe('the metric settings page', () => {
  it('lists each metric under its group with its direction, unit and the threshold in force', async () => {
    await renderSettings();

    const finance = screen.getByRole('region', { name: 'Finance' });
    const row = within(within(finance).getByRole('list', { name: 'Finance' })).getByRole(
      'listitem',
    );
    expect(row).toHaveTextContent('Revenue');
    expect(row).toHaveTextContent(en.direction.higher_is_better);
    expect(row).toHaveTextContent('Green from 95.0 mln zł, amber from 85.0 mln zł');
  });

  it('reads in Polish, numbers included', async () => {
    await renderSettings('pl');

    expect(screen.getByRole('listitem')).toHaveTextContent(
      'Zielony od 95,0 mln zł, żółty od 85,0 mln zł',
    );
    expect(screen.getByRole('button', { name: pl.metrics.create })).toBeInTheDocument();
  });

  it('the way to add a metric is offered at the top', async () => {
    // Scenario: The way to add a metric is offered at the top.
    await renderSettings();

    const create = screen.getByRole('button', { name: en.metrics.create });
    const addGroup = screen.getByRole('button', { name: en.metrics.addGroup });
    // One row above the metrics: creating a metric, then a new group. Nothing is
    // copied or included any more.
    expect([...create.parentElement!.children]).toEqual([create, addGroup]);
    expect(screen.queryByRole('button', { name: /copy|include/i })).not.toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Finance' });
    expect(create.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByLabelText(en.metrics.nameLabel)).not.toBeInTheDocument();
    for (const name of [en.teams.boardLink, en.board.meetingsLink]) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    }
  });

  it('Opened from Team metrics, the page leads back there', async () => {
    await renderWithLanguage(
      <>
        <Routes>
          <Route path="/teams/:teamId/metrics" element={<MetricSettingsPage />} />
          <Route path="*" element={null} />
        </Routes>
        <AddressProbe />
      </>,
      'en',
      {
        route: {
          pathname: `/teams/${TEAM_ID}/metrics`,
          state: { from: { screen: 'teamMetrics', path: '/team-metrics' } },
        },
        auth: { email: LEADER },
      },
    );
    await screen.findByRole('heading', {
      name: en.metrics.heading.replace('{{name}}', 'Platform'),
    });
    expect(screen.queryByRole('link', { name: en.metrics.back })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: en.back.teamMetrics }));

    expect(screen.getByTestId('address')).toHaveTextContent(/^\/team-metrics$/);
  });

  it('A metric is created from the dialog', async () => {
    const user = userEvent.setup();
    await renderSettings();

    const dialog = await openDetails(user);
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'Open bugs');
    await user.type(dialog.getByLabelText(en.metrics.unitLabel), 'pcs');
    await user.selectOptions(dialog.getByLabelText(en.metrics.directionLabel), 'lower_is_better');
    expect(dialog.queryByLabelText(/position/i)).not.toBeInTheDocument();
    await user.selectOptions(dialog.getByLabelText(en.metrics.groupLabel), 'Operations');
    await user.selectOptions(dialog.getByLabelText(en.metrics.ownerLabel), 'emp-bartek');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes()[0]?.[0]).toBe(`/api/teams/${TEAM_ID}/metrics`);
    expect(lastBody()).toEqual({
      name: 'Open bugs',
      unit: 'pcs',
      decimals: 0,
      direction: 'lower_is_better',
      group_id: OPERATIONS.id,
      owner_employee_id: 'emp-bartek',
      hidden: false,
    });
  });

  it('a metric is hidden in the create dialog', async () => {
    // Scenario: A metric is hidden in the create dialog.
    serve((url, init) => {
      const created = metric({
        id: 'metric-headcount',
        name: 'Zatrudnienie',
        group: null,
        threshold: null,
        hidden: true,
      });
      if (url.endsWith('/metrics') && init.method === 'POST') metrics = [...metrics, created];
      return jsonResponse(created, 201);
    });
    const user = userEvent.setup();
    await renderSettings();

    const dialog = await openDetails(user);
    const hidden = dialog.getByRole('switch', { name: en.metrics.hidden });
    expect(hidden).not.toBeChecked();
    expect(hidden).toHaveAccessibleDescription(en.metrics.hiddenHint);
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'Zatrudnienie');
    await user.click(hidden);
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(lastBody()).toMatchObject({ name: 'Zatrudnienie', hidden: true });
    const row = (await screen.findByText('Zatrudnienie')).closest('li')!;
    expect(within(row).getByText(en.metrics.hiddenMark)).toBeInTheDocument();
    const revenue = screen.getByText('Revenue').closest('li')!;
    expect(within(revenue).queryByText(en.metrics.hiddenMark)).not.toBeInTheDocument();
  });

  it('a metric is hidden from the settings page', async () => {
    // Scenario: A metric is hidden from the settings page.
    serve((_url, init) => {
      const change = JSON.parse(String(init.body)) as { hidden?: boolean };
      metrics = [metric({ hidden: change.hidden ?? false })];
      return jsonResponse(metrics[0]);
    });
    const user = userEvent.setup();
    await renderSettings();

    const toggle = screen.getByRole('switch', { name: 'Hidden on board: Revenue' });
    expect(toggle).not.toBeChecked();
    expect(screen.queryByText(en.metrics.hiddenMark)).not.toBeInTheDocument();
    await user.click(toggle);

    const [url, init] = writes()[0] ?? [];
    expect([url, init?.method]).toEqual([`/api/teams/${TEAM_ID}/metrics/metric-revenue`, 'PATCH']);
    expect(lastBody()).toEqual({ hidden: true });
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Hidden on board: Revenue' })).toBeChecked(),
    );
    // Hidden, not retired: it is still offered for retirement.
    const row = screen.getByRole('listitem');
    expect(within(row).getByText(en.metrics.hiddenMark)).toBeInTheDocument();
    expect(within(row).queryByText(en.metrics.retired)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retire: Revenue' })).toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Hidden on board: Revenue' }));
    expect(lastBody()).toEqual({ hidden: false });
  });

  it('A rejection keeps the dialog open', async () => {
    serve(() => errorResponse(409, 'name', 'metric_name.duplicate'));
    const user = userEvent.setup();
    await renderSettings();

    const dialog = await openDetails(user);
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'revenue');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    expect(await dialog.findByRole('alert')).toHaveTextContent(en.errors['metric_name.duplicate']);
    expect(dialog.getByLabelText(en.metrics.nameLabel)).toHaveValue('revenue');
  });

  it('Cancelling leaves the board unchanged', async () => {
    const user = userEvent.setup();
    await renderSettings();

    const dialog = await openDetails(user);
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'Open bugs');
    await user.click(dialog.getByRole('button', { name: en.metrics.cancel }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it('edits a metric without sending its direction, which it shows as fixed', async () => {
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Edit: Revenue' }));
    const form = screen.getByRole('listitem');
    const direction = within(form).getByLabelText(en.metrics.directionLabel);
    expect(direction).toBeDisabled();
    expect(direction).toHaveAccessibleDescription(en.metrics.directionFixed);
    const name = within(form).getByLabelText(en.metrics.nameLabel);
    await user.clear(name);
    await user.type(name, 'Sales');
    await user.click(within(form).getByRole('button', { name: en.metrics.save }));

    const [url, init] = writes()[0] ?? [];
    expect([url, init?.method]).toEqual([`/api/teams/${TEAM_ID}/metrics/metric-revenue`, 'PATCH']);
    expect(lastBody()).toMatchObject({ name: 'Sales', owner_employee_id: null });
    expect(lastBody()).not.toHaveProperty('direction');
    // The group changes on the layout, not in the form.
    expect(within(form).queryByLabelText(en.metrics.groupLabel)).not.toBeInTheDocument();
    expect(lastBody()).not.toHaveProperty('group_id');
  });

  it('shows the refusal if a direction change reaches the API anyway', async () => {
    serve(() => errorResponse(409, 'direction', 'metric_direction.immutable'));
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Edit: Revenue' }));
    await user.click(screen.getByRole('button', { name: en.metrics.save }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      en.errors['metric_direction.immutable'],
    );
  });

  it('retires a metric and brings a retired one back', async () => {
    metrics = [metric(), metric({ id: 'metric-old', name: 'Old', retired: true })];
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Retire: Revenue' }));
    expect(lastBody()).toEqual({ retired: true });
    await user.click(screen.getByRole('button', { name: 'Bring back: Old' }));
    expect(lastBody()).toEqual({ retired: false });
    expect(screen.getAllByRole('listitem')[1]).toHaveTextContent(en.metrics.retired);
  });

  it('deletes a metric, and says why one with values cannot be', async () => {
    serve(() => errorResponse(409, null, 'metric.has_values'));
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Delete: Revenue' }));

    const [url, init] = writes()[0] ?? [];
    expect([url, init?.method]).toEqual([`/api/teams/${TEAM_ID}/metrics/metric-revenue`, 'DELETE']);
    expect(await screen.findByRole('alert')).toHaveTextContent(en.errors['metric.has_values']);
  });

  it('records a threshold version from numbers typed in Polish', async () => {
    const user = userEvent.setup();
    await renderSettings('pl');

    await user.click(screen.getByRole('button', { name: 'Zmień próg: Revenue' }));
    const dialog = screen.getByRole('dialog', { name: 'Nowy próg wskaźnika Revenue' });
    const from = within(dialog).getByLabelText(pl.metrics.effectiveFromLabel);
    expect(from).toHaveFocus();
    await user.clear(from);
    await user.type(from, '2026-09-01');
    await user.type(within(dialog).getByLabelText(pl.metrics.targetValueLabel), '0,0');
    await user.type(within(dialog).getByLabelText(pl.metrics.greenFrom), '95,5');
    await user.type(within(dialog).getByLabelText(pl.metrics.amberFrom), '1 085');
    await user.type(within(dialog).getByLabelText(pl.metrics.reasonLabel), 'Plan na Q4');
    await user.click(within(dialog).getByRole('button', { name: pl.metrics.recordThreshold }));

    expect(writes()[0]?.[0]).toBe(`/api/teams/${TEAM_ID}/metrics/metric-revenue/thresholds`);
    expect(lastBody()).toEqual({
      effective_from: '2026-09-01',
      reason: 'Plan na Q4',
      target_value: '0.0',
      green: '95.5',
      amber: '1085',
    });
  });

  it('a version is recorded on the settings page', async () => {
    // Scenario: A version is recorded on the settings page.
    const recorded: Threshold = {
      ...THRESHOLD,
      id: 'th-2027',
      effective_from: '2026-11-01',
      reason: 'Plan for 2027',
      target_value: '72.3',
      green_pct: '5',
      amber_pct: '10',
      green_lo: '68.685',
      green_hi: '75.915',
      amber_lo: '65.07',
      amber_hi: '79.53',
    };
    metrics = [metric({ direction: 'within_band', threshold: null })];
    serve(() => {
      metrics = [metric({ direction: 'within_band', threshold: recorded })];
      return jsonResponse(recorded, 201);
    });
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Change threshold: Revenue' }));
    const dialog = screen.getByRole('dialog', { name: 'New threshold for Revenue' });
    const from = within(dialog).getByLabelText(en.metrics.effectiveFromLabel);
    await user.clear(from);
    await user.type(from, '2026-11-01');
    // Tolerances by default; a band's boundaries are not asked for.
    expect(within(dialog).queryByLabelText(en.metrics.greenTo)).not.toBeInTheDocument();
    expect(within(dialog).getByText(en.metrics.toleranceHint_within_band)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(en.metrics.targetValueLabel), '72.3');
    await user.type(within(dialog).getByLabelText(en.metrics.greenPctLabel), '5');
    await user.type(within(dialog).getByLabelText(en.metrics.amberPctLabel), '10');
    // The boundaries they amount to, for information, exactly.
    expect(
      within(dialog)
        .getByText(/^Amounts to:/)
        .textContent?.replace(/\u00a0/g, ' '),
    ).toBe('Amounts to: Green 68.685 mln zł to 75.915 mln zł, amber 65.07 mln zł to 79.53 mln zł');
    await user.type(within(dialog).getByLabelText(en.metrics.reasonLabel), 'Plan for 2027');
    await user.click(within(dialog).getByRole('button', { name: en.metrics.recordThreshold }));

    expect(writes()[0]?.[0]).toBe(`/api/teams/${TEAM_ID}/metrics/metric-revenue/thresholds`);
    expect(lastBody()).toEqual({
      effective_from: '2026-11-01',
      reason: 'Plan for 2027',
      target_value: '72.3',
      green_pct: '5',
      amber_pct: '10',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(screen.getByRole('listitem').textContent?.replace(/\u00a0/g, ' ')).toContain(
        'Target value 72.3 mln zł · green ±5% · amber ±10%',
      ),
    );
  });

  it('target value 0 asks for boundaries', async () => {
    // Scenario: Target value 0 asks for boundaries.
    metrics = [metric({ direction: 'lower_is_better', threshold: null })];
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Change threshold: Revenue' }));
    const dialog = within(screen.getByRole('dialog'));
    const target = dialog.getByLabelText(en.metrics.targetValueLabel);
    await user.type(target, '20');
    await user.type(dialog.getByLabelText(en.metrics.greenPctLabel), '10');
    await user.type(dialog.getByLabelText(en.metrics.amberPctLabel), '25');
    expect(dialog.queryByLabelText(en.metrics.greenUpTo)).not.toBeInTheDocument();
    expect(dialog.getByText(/^Amounts to:/).textContent?.replace(/\u00a0/g, ' ')).toBe(
      'Amounts to: Green up to 22.0 mln zł, amber up to 25.0 mln zł',
    );

    await user.clear(target);
    await user.type(target, '0');
    expect(dialog.queryByLabelText(en.metrics.greenPctLabel)).not.toBeInTheDocument();
    expect(dialog.queryByLabelText(en.metrics.amberPctLabel)).not.toBeInTheDocument();
    expect(dialog.queryByText(/^Amounts to:/)).not.toBeInTheDocument();
    expect(dialog.getByText(en.metrics.boundsHint)).toBeInTheDocument();
    await user.type(dialog.getByLabelText(en.metrics.greenUpTo), '5');
    await user.type(dialog.getByLabelText(en.metrics.amberUpTo), '10');

    // Switching back and forth keeps what was typed in each.
    await user.clear(target);
    await user.type(target, '20');
    expect(dialog.getByLabelText(en.metrics.greenPctLabel)).toHaveValue('10');
    await user.clear(target);
    await user.type(target, '0');
    expect(dialog.getByLabelText(en.metrics.greenUpTo)).toHaveValue('5');

    await user.type(dialog.getByLabelText(en.metrics.reasonLabel), 'Aneksy');
    await user.click(dialog.getByRole('button', { name: en.metrics.recordThreshold }));

    expect(lastBody()).toEqual({
      effective_from: expect.any(String),
      reason: 'Aneksy',
      target_value: '0',
      green: '5',
      amber: '10',
    });
  });

  it('shows a negative tolerance against its field', async () => {
    serve(() => errorResponse(422, 'green_pct', 'threshold_tolerance.negative'));
    const user = userEvent.setup();
    await renderSettings('pl');

    await user.click(screen.getByRole('button', { name: 'Zmień próg: Revenue' }));
    const dialog = within(screen.getByRole('dialog'));
    await user.type(dialog.getByLabelText(pl.metrics.targetValueLabel), '95');
    await user.type(dialog.getByLabelText(pl.metrics.greenPctLabel), '-1');
    await user.type(dialog.getByLabelText(pl.metrics.amberPctLabel), '5');
    await user.type(dialog.getByLabelText(pl.metrics.reasonLabel), 'Plan');
    await user.click(dialog.getByRole('button', { name: pl.metrics.recordThreshold }));

    expect(await dialog.findByRole('alert')).toHaveTextContent(
      pl.errors['threshold_tolerance.negative'],
    );
    expect(dialog.getByLabelText(pl.metrics.greenPctLabel)).toHaveAttribute('aria-invalid', 'true');
  });

  it('asks a band for both ends of each zone', async () => {
    metrics = [metric({ direction: 'within_band', threshold: null })];
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Change threshold: Revenue' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(en.metrics.targetValueLabel), '0');

    for (const label of [
      en.metrics.greenFrom,
      en.metrics.greenTo,
      en.metrics.amberFrom,
      en.metrics.amberTo,
    ]) {
      expect(within(dialog).getByLabelText(label)).toBeInTheDocument();
    }
  });

  it('refuses a boundary that is not a number before sending anything', async () => {
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Change threshold: Revenue' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(en.metrics.targetValueLabel), '0');
    await user.type(within(dialog).getByLabelText(en.metrics.greenFrom), '95,5');
    await user.type(within(dialog).getByLabelText(en.metrics.amberFrom), '85');
    await user.click(within(dialog).getByRole('button', { name: en.metrics.recordThreshold }));

    expect(writes()).toEqual([]);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Enter a number, such as 95.3.');
  });

  it('shows the threshold order error the API reports', async () => {
    serve(() => errorResponse(422, null, 'threshold.order_invalid'));
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Change threshold: Revenue' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(en.metrics.targetValueLabel), '0');
    await user.type(within(dialog).getByLabelText(en.metrics.greenFrom), '85');
    await user.type(within(dialog).getByLabelText(en.metrics.amberFrom), '95');
    await user.type(within(dialog).getByLabelText(en.metrics.reasonLabel), 'Plan');
    await user.click(within(dialog).getByRole('button', { name: en.metrics.recordThreshold }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      en.errors['threshold.order_invalid'],
    );
  });

  it('shows the threshold history to anyone, with its reason and author', async () => {
    const user = userEvent.setup();
    await renderSettings('en', { email: MEMBER });

    await user.click(screen.getByRole('button', { name: 'Threshold history: Revenue' }));

    const history = await screen.findByRole('heading', { name: 'Threshold history: Revenue' });
    const entry = await within(history.parentElement as HTMLElement).findByText(/Plan for Q4/);
    expect(entry).toHaveTextContent('Anna Nowak');
    expect(entry).not.toHaveTextContent(LEADER);
  });

  it('a member records values but does not configure metrics', async () => {
    // Scenario: A member records values but does not configure metrics - the settings half.
    metrics = [metric(), LINKED];
    await renderSettings('en', { email: MEMBER });

    const [revenue, availability] = screen.getAllByRole('listitem');
    expect(revenue).toHaveTextContent('Green from 95.0');
    expect(availability).toHaveTextContent('Metric type: Availability');
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    for (const name of [
      en.metrics.create,
      /^Edit:/,
      /^Retire:/,
      /^Delete:/,
      /^Change threshold:/,
      /^Detach from type:/,
    ]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('A deputy sees the controls they may use', async () => {
    await renderSettings('en', { email: DEPUTY });

    expect(screen.getByRole('button', { name: en.metrics.create })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit: Revenue' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change threshold: Revenue' })).toBeInTheDocument();
  });

  it('offers every control to an administrator outside the team', async () => {
    await renderSettings('en', { email: 'admin@example.com', isAdmin: true });

    expect(screen.getByRole('button', { name: en.metrics.create })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change threshold: Revenue' })).toBeInTheDocument();
  });
});

/*
 * Metrics linked to a metric type: creating one from a type, how a linked
 * metric reads, and detaching it. Scenarios from specs/metric-types ("The
 * settings page shows and detaches a linked metric", "The create dialog offers
 * a type") and specs/authorization.
 */

const OTHER_TEAM = 'team-2';

const TEAMS: Team[] = [
  {
    id: TEAM_ID,
    name: 'Platform',
    board: TEAM.board,
    leader: { id: 'emp-anna', email: LEADER, display_name: 'Anna Nowak' },
    member_count: 2,
  },
  {
    id: OTHER_TEAM,
    name: 'Sales',
    board: { id: 'board-2', name: 'Sales', schedule: null },
    leader: { id: 'emp-celina', email: 'celina@example.com', display_name: 'Celina' },
    member_count: 1,
  },
];

/** This board's metric linked to the type Availability, judged by the type's threshold. */
const LINKED = metric({
  id: 'metric-availability',
  name: 'Availability',
  unit: '%',
  decimals: 2,
  metric_type: { id: 'type-availability', name: 'Availability', ...NO_MEANINGS },
  group: OPERATIONS,
  position: 0,
  threshold: metricType().threshold,
});

function optionNames(select: HTMLElement): string[] {
  return within(select)
    .getAllByRole('option')
    .map((option) => option.textContent ?? '');
}

/** Opens "Create new metric" at its type step, for a custom metric. */
async function openCreate(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: en.metrics.create }));
  const dialog = within(screen.getByRole('dialog', { name: en.metrics.create }));
  await user.click(dialog.getByRole('button', { name: en.createMetric.next }));
  await dialog.findByRole('radio', { name: 'Availability' });
  return dialog;
}

/*
 * The type step's own scenarios are in CreateMetricDialog.test.tsx; these are
 * the settings page's half of creating a metric linked to a type.
 */
describe('creating a metric from a metric type', () => {
  it('creates a linked metric under its own name', async () => {
    // Scenario: A linked metric under its own name.
    serve((url) => {
      if (url !== `/api/teams/${TEAM_ID}/metrics`) return undefined;
      metrics = [...metrics, LINKED];
      return jsonResponse(LINKED, 201);
    });
    const user = userEvent.setup();
    await renderSettings();

    const dialog = await openCreate(user);
    await user.click(dialog.getByRole('radio', { name: 'Availability' }));
    await user.click(dialog.getByRole('button', { name: en.createMetric.next }));
    const name = dialog.getByLabelText(en.metrics.nameLabel);
    await user.clear(name);
    await user.type(name, 'Availability (prod)');
    await user.selectOptions(dialog.getByLabelText(en.metrics.groupLabel), 'Operations');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(lastBody()).toEqual({
      metric_type_id: 'type-availability',
      name: 'Availability (prod)',
      group_id: OPERATIONS.id,
      owner_employee_id: null,
      hidden: false,
    });
  });

  it('defines the metric itself again when the type is cleared', async () => {
    const user = userEvent.setup();
    await renderSettings();

    const dialog = await openCreate(user);
    await user.click(dialog.getByRole('radio', { name: 'Availability' }));
    await user.click(dialog.getByRole('button', { name: en.createMetric.next }));
    expect(dialog.queryByLabelText(en.metrics.unitLabel)).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: en.createMetric.back }));
    await user.click(dialog.getByRole('radio', { name: en.createMetric.noType }));
    await user.click(dialog.getByRole('button', { name: en.createMetric.next }));
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'Availability');
    await user.type(dialog.getByLabelText(en.metrics.unitLabel), '%');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    expect(lastBody()).toEqual({
      name: 'Availability',
      unit: '%',
      decimals: 0,
      direction: 'higher_is_better',
      group_id: null,
      owner_employee_id: null,
      hidden: false,
    });
  });

  it('shows a refused type against the type choice, keeping the dialog open', async () => {
    serve(() => errorResponse(409, 'metric_type_id', 'metric_type.retired'));
    const user = userEvent.setup();
    await renderSettings();

    const dialog = await openCreate(user);
    await user.click(dialog.getByRole('radio', { name: 'Availability' }));
    await user.click(dialog.getByRole('button', { name: en.createMetric.next }));
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    // Back on the type step, which holds the field the refusal names.
    expect(await dialog.findByRole('alert')).toHaveTextContent(en.errors['metric_type.retired']);
    const types = dialog.getByRole('radiogroup', { name: en.createMetric.typeLegend });
    expect(types).toHaveAttribute('aria-invalid', 'true');
    expect(dialog.getByRole('radio', { name: 'Availability' })).toBeChecked();
    expect(screen.getByRole('dialog', { name: en.metrics.create })).toBeInTheDocument();
  });
});

describe('a linked metric on the settings page', () => {
  beforeEach(() => {
    metrics = [metric(), LINKED];
  });

  function linkedRow() {
    return screen.getAllByRole('listitem')[1]!;
  }

  it('a linked metric is read-only where it inherits', async () => {
    // Scenario: A linked metric is read-only where it inherits.
    const user = userEvent.setup();
    await renderSettings();

    const row = linkedRow();
    expect(row).toHaveTextContent('Metric type: Availability');
    expect(row).toHaveTextContent(en.metrics.linkedNote);
    expect(within(row).getByRole('link', { name: en.nav.metricTypes })).toHaveAttribute(
      'href',
      '/metric-types',
    );
    expect(row).toHaveTextContent(`${en.direction.higher_is_better} · % · Decimals: 2`);
    expect(
      within(row).queryByRole('button', { name: 'Change threshold: Availability' }),
    ).not.toBeInTheDocument();
    expect(within(row).getByRole('switch', { name: /Availability/ })).toBeEnabled();

    await user.click(within(row).getByRole('button', { name: 'Edit: Availability' }));
    for (const label of [
      en.metrics.unitLabel,
      en.metrics.decimalsLabel,
      en.metrics.directionLabel,
    ]) {
      expect(within(row).queryByLabelText(label)).not.toBeInTheDocument();
    }
    expect(within(row).getByText(/^From the type:/)).toBeInTheDocument();
    const name = within(row).getByLabelText(en.metrics.nameLabel);
    await user.clear(name);
    await user.type(name, 'Availability (prod)');
    await user.selectOptions(within(row).getByLabelText(en.metrics.ownerLabel), 'emp-bartek');
    await user.click(within(row).getByRole('button', { name: en.metrics.save }));

    const [url, init] = writes()[0] ?? [];
    expect([url, init?.method]).toEqual([
      `/api/teams/${TEAM_ID}/metrics/metric-availability`,
      'PATCH',
    ]);
    // The unit and decimals are the type's: they are never sent.
    expect(lastBody()).toEqual({ name: 'Availability (prod)', owner_employee_id: 'emp-bartek' });
  });

  it('shows a linked metric’s threshold history, as the type keeps it', async () => {
    const user = userEvent.setup();
    await renderSettings();

    await user.click(
      within(linkedRow()).getByRole('button', { name: 'Threshold history: Availability' }),
    );

    expect(await within(linkedRow()).findByText(/Plan for Q4/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/teams/${TEAM_ID}/metrics/metric-availability/thresholds`,
      expect.anything(),
    );
  });

  it('detaching asks first', async () => {
    // Scenario: Detaching asks first.
    serve((_url, init) => {
      if (init.method !== 'DELETE') return undefined;
      const detached = { ...LINKED, metric_type: null };
      metrics = [metric(), detached];
      return jsonResponse(detached);
    });
    const user = userEvent.setup();
    await renderSettings();

    await user.click(
      within(linkedRow()).getByRole('button', { name: 'Detach from type: Availability' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Detach “Availability” from its type?' });
    expect(dialog).toHaveTextContent('will stop following the metric type “Availability”');
    expect(writes()).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: en.metrics.detach }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const [url, init] = writes()[0] ?? [];
    expect([url, init?.method]).toEqual([
      `/api/teams/${TEAM_ID}/metrics/metric-availability/type`,
      'DELETE',
    ]);
    expect(
      await within(linkedRow()).findByRole('button', { name: 'Change threshold: Availability' }),
    ).toBeInTheDocument();
    expect(linkedRow()).not.toHaveTextContent('Metric type:');
    await user.click(within(linkedRow()).getByRole('button', { name: 'Edit: Availability' }));
    expect(within(linkedRow()).getByLabelText(en.metrics.unitLabel)).toHaveValue('%');
    expect(within(linkedRow()).getByLabelText(en.metrics.decimalsLabel)).toHaveValue(2);
  });

  it('The confirmation mentions aggregates', async () => {
    const user = userEvent.setup();
    await renderSettings();

    await user.click(
      within(linkedRow()).getByRole('button', { name: 'Detach from type: Availability' }),
    );

    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Metrics worked out over all projects or products will no longer count it.',
    );
    expect(writes()).toEqual([]);
  });

  it('detaching can be cancelled', async () => {
    // Scenario: Detaching can be cancelled.
    const user = userEvent.setup();
    await renderSettings();

    await user.click(
      within(linkedRow()).getByRole('button', { name: 'Detach from type: Availability' }),
    );
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: en.metrics.cancel }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes()).toEqual([]);
    expect(linkedRow()).toHaveTextContent('Metric type: Availability');
  });

  it('says why a detach was refused, keeping the dialog open', async () => {
    serve(() => errorResponse(409, null, 'metric.not_type_linked'));
    const user = userEvent.setup();
    await renderSettings();

    await user.click(
      within(linkedRow()).getByRole('button', { name: 'Detach from type: Availability' }),
    );
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: en.metrics.detach }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      en.errors['metric.not_type_linked'],
    );
  });

  it("says why a change of the type's definition was refused, should one reach the API", async () => {
    serve(() => errorResponse(409, 'unit', 'metric.type_linked'));
    const user = userEvent.setup();
    await renderSettings();

    await user.click(within(linkedRow()).getByRole('button', { name: 'Edit: Availability' }));
    await user.click(within(linkedRow()).getByRole('button', { name: en.metrics.save }));

    expect(await within(linkedRow()).findByRole('alert')).toHaveTextContent(
      en.errors['metric.type_linked'],
    );
  });

  it('reads in Polish', async () => {
    await renderSettings('pl');

    expect(linkedRow()).toHaveTextContent('Typ wskaźnika: Availability');
    expect(
      within(linkedRow()).getByRole('button', { name: 'Odłącz od typu: Availability' }),
    ).toBeInTheDocument();
  });
});

/*
 * The board's groups and arranging its metrics in them. Scenarios from
 * specs/metrics: "The metric settings page arranges groups and metrics by
 * dragging", "Deleting a group that holds metrics asks first" and "Groups and
 * metrics can be arranged without dragging".
 */

const QUALITY: MetricGroup = { id: 'g-quality', name: 'Quality', position: 0 };
const FINANCE_SECOND: MetricGroup = { ...FINANCE, position: 1 };
const DELIVERY: MetricGroup = { id: 'g-delivery', name: 'Delivery', position: 2 };

/** Quality: Bugs, Defects. Finance: Revenue. Delivery: empty. Ungrouped: Morale. */
function arrangedBoard() {
  groups = [QUALITY, FINANCE_SECOND, DELIVERY];
  metrics = [
    metric({ id: 'metric-bugs', name: 'Bugs', group: QUALITY, position: 0 }),
    metric({ id: 'metric-defects', name: 'Defects', group: QUALITY, position: 1 }),
    metric({ group: FINANCE_SECOND }),
    metric({ id: 'metric-morale', name: 'Morale', group: null, position: 0 }),
  ];
}

function layoutWrites(): MetricLayout[] {
  return writes()
    .filter(([url, init]) => url.endsWith('/metric-layout') && init.method === 'PUT')
    .map(([, init]) => JSON.parse(String(init.body)) as MetricLayout);
}

function metricNamesIn(region: string): string[] {
  const section = screen.getByRole('region', { name: region });
  return within(section)
    .queryAllByRole('listitem')
    .map((item) => item.querySelector('span')?.firstChild?.textContent ?? '');
}

function groupNames(): string[] {
  return within(screen.getByRole('group', { name: en.metrics.groupsLabel }))
    .getAllByRole('heading', { level: 2 })
    .map((heading) => heading.textContent ?? '');
}

const MORALE_IN_QUALITY: MetricLayout = {
  groups: [
    { id: QUALITY.id, metric_ids: ['metric-bugs', 'metric-defects', 'metric-morale'] },
    { id: FINANCE.id, metric_ids: ['metric-revenue'] },
    { id: DELIVERY.id, metric_ids: [] },
  ],
  ungrouped: [],
};

describe('a board’s groups on the settings page', () => {
  beforeEach(arrangedBoard);

  it('shows the groups in order, each with its metrics, and the ungrouped last', async () => {
    await renderSettings();

    expect(groupNames()).toEqual(['Quality', 'Finance', 'Delivery', en.metrics.ungrouped]);
    expect(metricNamesIn('Quality')).toEqual(['Bugs', 'Defects']);
    expect(metricNamesIn(en.metrics.ungrouped)).toEqual(['Morale']);
  });

  it('An empty group is shown', async () => {
    await renderSettings();

    const delivery = screen.getByRole('region', { name: 'Delivery' });
    expect(delivery).toHaveTextContent(en.metrics.groupEmptyDrop);
    expect(within(delivery).queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('A group is added from the dialog', async () => {
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: en.metrics.addGroup }));
    const dialog = within(screen.getByRole('dialog', { name: en.metrics.addGroup }));
    await user.type(dialog.getByLabelText(en.metrics.groupNameLabel), 'Operations');
    await user.click(dialog.getByRole('button', { name: en.metrics.addGroup }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes()[0]?.[0]).toBe(`/api/teams/${TEAM_ID}/metric-groups`);
    expect(lastBody()).toEqual({ name: 'Operations' });
  });

  it('shows a taken group name against the name field, in Polish too', async () => {
    serve(() => errorResponse(409, 'name', 'metric_group_name.duplicate'));
    const user = userEvent.setup();
    await renderSettings('pl');

    await user.click(screen.getByRole('button', { name: pl.metrics.addGroup }));
    const dialog = within(screen.getByRole('dialog', { name: pl.metrics.addGroup }));
    await user.type(dialog.getByLabelText(pl.metrics.groupNameLabel), 'quality');
    await user.click(dialog.getByRole('button', { name: pl.metrics.addGroup }));

    expect(await dialog.findByRole('alert')).toHaveTextContent(
      pl.errors['metric_group_name.duplicate'],
    );
    expect(dialog.getByLabelText(pl.metrics.groupNameLabel)).toHaveValue('quality');
  });

  it('renames a group', async () => {
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Rename group: Quality' }));
    const dialog = within(screen.getByRole('dialog'));
    const name = dialog.getByLabelText(en.metrics.groupNameLabel);
    await user.clear(name);
    await user.type(name, 'Code quality');
    await user.click(dialog.getByRole('button', { name: en.metrics.save }));

    const [url, init] = writes()[0] ?? [];
    expect([url, init?.method]).toEqual([`/api/teams/${TEAM_ID}/metric-groups/g-quality`, 'PATCH']);
    expect(lastBody()).toEqual({ name: 'Code quality' });
  });

  it('Deleting a group asks first', async () => {
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Delete group: Quality' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete the group “Quality”?' });
    expect(dialog).toHaveTextContent('Metrics that will become ungrouped: 2.');
    expect(writes()).toEqual([]);

    await user.click(within(dialog).getByRole('button', { name: en.metrics.cancel }));
    expect(writes()).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Delete group: Quality' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: en.metrics.deleteGroup }),
    );
    const [url, init] = writes()[0] ?? [];
    expect([url, init?.method]).toEqual([
      `/api/teams/${TEAM_ID}/metric-groups/g-quality`,
      'DELETE',
    ]);
  });

  it('An empty group is deleted at once', async () => {
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Delete group: Delivery' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const [url, init] = writes()[0] ?? [];
    expect([url, init?.method]).toEqual([
      `/api/teams/${TEAM_ID}/metric-groups/g-delivery`,
      'DELETE',
    ]);
  });

  it('A viewer who may not configure the board cannot arrange it', async () => {
    await renderSettings('en', { email: MEMBER });

    expect(groupNames()).toEqual(['Quality', 'Finance', 'Delivery', en.metrics.ungrouped]);
    expect(metricNamesIn('Quality')).toEqual(['Bugs', 'Defects']);
    expect(screen.getByRole('region', { name: 'Delivery' })).toHaveTextContent(
      en.metrics.groupEmpty,
    );
    expect(document.querySelector('[draggable="true"]')).toBeNull();
    expect(screen.queryAllByTitle(en.metrics.dragHandle)).toEqual([]);
    for (const name of [
      en.metrics.addGroup,
      /^Rename group:/,
      /^Delete group:/,
      /^Move group (up|down):/,
      /^Move (up|down):/,
    ]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('combobox', { name: /^Move to group:/ })).not.toBeInTheDocument();
  });
});

describe('arranging a board’s metrics', () => {
  beforeEach(() => {
    arrangedBoard();
    // The server takes the layout, and reads back as it now is.
    serve((url, init) => {
      if (!url.endsWith('/metric-layout')) return undefined;
      const layout = JSON.parse(String(init.body)) as MetricLayout;
      const all = new Map(metrics.map((entry) => [entry.id, entry]));
      const before = new Map(groups.map((group) => [group.id, group]));
      groups = layout.groups.flatMap(({ id }, position) => {
        const group = before.get(id);
        return group ? [{ ...group, position }] : [];
      });
      const placed = (ids: string[], group: MetricGroup | null) =>
        ids.flatMap((id, position) => {
          const entry = all.get(id);
          return entry ? [{ ...entry, group, position }] : [];
        });
      metrics = [
        ...layout.groups.flatMap(({ id, metric_ids }) =>
          placed(metric_ids, groups.find((group) => group.id === id) ?? null),
        ),
        ...placed(layout.ungrouped, null),
      ];
      return jsonResponse(layout);
    });
  });

  it('A metric is dragged into a group', async () => {
    await renderSettings();

    const morale = within(screen.getByRole('region', { name: en.metrics.ungrouped })).getByRole(
      'listitem',
    );
    const quality = screen.getByRole('region', { name: 'Quality' });
    // A metric is dragged by its handle.
    const handle = within(morale).getByTitle(en.metrics.dragHandle);
    fireEvent.dragStart(handle);
    fireEvent.dragOver(quality);
    fireEvent.drop(quality);
    fireEvent.dragEnd(handle);

    await waitFor(() => expect(metricNamesIn('Quality')).toEqual(['Bugs', 'Defects', 'Morale']));
    expect(layoutWrites()).toEqual([MORALE_IN_QUALITY]);
    // Read back from the server afterwards, it stays there.
    const reads = () =>
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith(`/teams/${TEAM_ID}/metrics`));
    await waitFor(() => expect(reads().length).toBe(2));
    expect(metricNamesIn('Quality')).toEqual(['Bugs', 'Defects', 'Morale']);
    expect(metricNamesIn(en.metrics.ungrouped)).toEqual([]);
  });

  it('A metric is dragged by its handle only', async () => {
    await renderSettings();

    for (const row of screen
      .getAllByRole('listitem')
      .filter((item) => item.closest('section') !== null)) {
      const handle = within(row).getByTitle(en.metrics.dragHandle);
      expect(handle).toHaveAttribute('draggable', 'true');
      expect(handle.firstElementChild).toHaveAttribute('aria-hidden', 'true');
      expect(row).not.toHaveAttribute('draggable');
    }

    // Starting a drag on the box itself picks nothing up: nothing is saved.
    const morale = within(screen.getByRole('region', { name: en.metrics.ungrouped })).getByRole(
      'listitem',
    );
    const quality = screen.getByRole('region', { name: 'Quality' });
    fireEvent.dragStart(morale);
    fireEvent.dragOver(quality);
    fireEvent.drop(quality);
    expect(layoutWrites()).toEqual([]);
  });

  it('drops a dragged metric before the one it lands on', async () => {
    await renderSettings();

    const morale = within(screen.getByRole('region', { name: en.metrics.ungrouped })).getByRole(
      'listitem',
    );
    const bugs = within(screen.getByRole('region', { name: 'Quality' })).getAllByRole(
      'listitem',
    )[0]!;
    fireEvent.dragStart(within(morale).getByTitle(en.metrics.dragHandle));
    fireEvent.dragOver(bugs);
    fireEvent.drop(bugs);

    await waitFor(() =>
      expect(layoutWrites()[0]?.groups[0]?.metric_ids).toEqual([
        'metric-morale',
        'metric-bugs',
        'metric-defects',
      ]),
    );
  });

  it('drags a group to a new place', async () => {
    await renderSettings();

    const finance = screen.getByRole('region', { name: 'Finance' });
    const quality = screen.getByRole('region', { name: 'Quality' });
    fireEvent.dragStart(within(finance).getByRole('heading', { name: 'Finance' }).parentElement!);
    fireEvent.dragOver(quality);
    fireEvent.drop(quality);

    await waitFor(() =>
      expect(layoutWrites()[0]?.groups.map(({ id }) => id)).toEqual([
        FINANCE.id,
        QUALITY.id,
        DELIVERY.id,
      ]),
    );
  });

  it('A refused layout is reported and the page reloads', async () => {
    serve((url) => {
      if (!url.endsWith('/metric-layout')) return undefined;
      // Someone else moved Morale into Finance meanwhile.
      metrics = metrics.map((entry) =>
        entry.id === 'metric-morale' ? { ...entry, group: FINANCE_SECOND, position: 1 } : entry,
      );
      return errorResponse(409, null, 'metric_layout.stale');
    });
    const user = userEvent.setup();
    await renderSettings('pl');

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Przenieś do grupy: Morale' }),
      'Quality',
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(pl.errors['metric_layout.stale']);
    await waitFor(() => expect(metricNamesIn('Finance')).toEqual(['Revenue', 'Morale']));
    expect(metricNamesIn('Quality')).toEqual(['Bugs', 'Defects']);
  });

  it('A metric is moved to a group from the keyboard', async () => {
    const user = userEvent.setup();
    await renderSettings();

    // Tab to the control as a keyboard user would, then choose the group.
    const moveTo = screen.getByRole('combobox', { name: 'Move to group: Morale' });
    while (document.activeElement !== moveTo) await user.tab();
    await user.selectOptions(moveTo, 'Quality');

    expect(layoutWrites()).toEqual([MORALE_IN_QUALITY]);
    expect(metricNamesIn('Quality')).toEqual(['Bugs', 'Defects', 'Morale']);
    expect(screen.getByText('Morale moved to Quality, position 3 of 3.')).toHaveAttribute(
      'aria-live',
      'polite',
    );
  });

  it('moves a metric down within its group, and out of every group', async () => {
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Move down: Bugs' }));
    expect(layoutWrites()[0]?.groups[0]?.metric_ids).toEqual(['metric-defects', 'metric-bugs']);
    await waitFor(() => expect(metricNamesIn('Quality')).toEqual(['Defects', 'Bugs']));

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Move to group: Revenue' }),
      en.metrics.ungrouped,
    );
    expect(layoutWrites()[1]?.ungrouped).toEqual(['metric-morale', 'metric-revenue']);
  });

  it('A group is moved up from the keyboard', async () => {
    const user = userEvent.setup();
    await renderSettings();

    const up = screen.getByRole('button', { name: 'Move group up: Finance' });
    while (document.activeElement !== up) await user.tab();
    await user.keyboard('{Enter}');

    expect(layoutWrites()[0]?.groups.map(({ id }) => id)).toEqual([
      FINANCE.id,
      QUALITY.id,
      DELIVERY.id,
    ]);
    expect(groupNames()).toEqual(['Finance', 'Quality', 'Delivery', en.metrics.ungrouped]);
    expect(screen.getByText('Group Finance moved to position 1 of 3.')).toBeInTheDocument();
  });

  it('Moves that go nowhere are not offered', async () => {
    await renderSettings();

    expect(screen.queryByRole('button', { name: 'Move up: Bugs' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move down: Bugs' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move down: Defects' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Move group down: Delivery' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Move group up: Quality' }),
    ).not.toBeInTheDocument();
    // Nor a move into the group a metric is already in.
    expect(optionNames(screen.getByRole('combobox', { name: 'Move to group: Bugs' }))).toEqual([
      en.metrics.moveToGroupPrompt,
      'Finance',
      'Delivery',
      en.metrics.ungrouped,
    ]);
  });
});

describe('the settings page follows the one button scheme', () => {
  // specs/appearance/spec.md, by class: controls.test.ts pins what each draws.
  const BUTTON = controls.button!;
  const DEFAULT = controls.default!;

  it('Creating a metric is the default way to add one', async () => {
    await renderSettings();

    expect(screen.getByRole('button', { name: en.metrics.create })).toHaveClass(DEFAULT);
    const addGroup = screen.getByRole('button', { name: en.metrics.addGroup });
    expect(addGroup).toHaveClass(BUTTON);
    expect(addGroup).not.toHaveClass(DEFAULT);
  });

  it("A form's submit is the default", async () => {
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: en.metrics.create }));
    const dialog = within(screen.getByRole('dialog', { name: en.metrics.create }));
    // Moving on is each step's default; the last step's is creating the metric.
    expect(dialog.getByRole('button', { name: en.createMetric.next })).toHaveClass(DEFAULT);
    await user.click(dialog.getByRole('button', { name: en.createMetric.next }));
    await dialog.findByRole('radio', { name: en.createMetric.noType });
    await user.click(dialog.getByRole('button', { name: en.createMetric.next }));

    expect(dialog.getByRole('button', { name: en.metrics.add })).toHaveClass(DEFAULT);
    for (const name of [en.metrics.cancel, en.createMetric.back]) {
      const other = dialog.getByRole('button', { name });
      expect(other).toHaveClass(BUTTON);
      expect(other).not.toHaveClass(DEFAULT);
    }
  });

  it('Actions on different pages look alike', async () => {
    // controls.default composes controls.button, so every action carries it.
    await renderSettings();

    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button).toHaveClass(BUTTON);
    }
  });
});

/*
 * A board's own metric derived from others: specs/derived-metrics, "The
 * settings page edits a derivation".
 */
describe('a metric’s derivation on the settings page', () => {
  const CKIP = 'team-ckip';
  const DERIVATION_TEAMS: Team[] = [
    {
      id: CKIP,
      name: 'CKI-P',
      board: { id: 'board-ckip', name: 'CKI-P', schedule: null },
      leader: { id: 'emp-celina', email: 'celina@example.com', display_name: 'Celina' },
      member_count: 1,
    },
    TEAMS[0]!,
  ];
  const OTIF = metric({ id: 'metric-otif', name: 'OTIF E', unit: '%', group: null });
  const BPW = metric({ id: 'metric-bpw', name: 'OTIF E: BPW', unit: '%', group: null });
  const CKBIR = metric({ id: 'metric-ckbir', name: 'OTIF E: CKBiR', unit: '%', group: null });
  const OTIF_ETAP = metric({ id: 'metric-otif-etap', team_id: CKIP, name: 'OTIF-Etap' });
  const platform = { id: TEAM_ID, name: 'Platform' };
  const ckip = { id: CKIP, name: 'CKI-P' };

  /** The board's metrics from `metrics`, CKI-P's own, and every team; writes answer with `write`. */
  function serveDerivation(write: (url: string, init: RequestInit) => Response | undefined) {
    serve(write);
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url: string, init: RequestInit = {}) => {
      if ((init.method ?? 'GET') === 'GET') {
        if (url.endsWith('/api/teams')) return Promise.resolve(jsonResponse(DERIVATION_TEAMS));
        if (url.endsWith(`/teams/${CKIP}/metrics`)) {
          return Promise.resolve(jsonResponse([OTIF_ETAP]));
        }
      }
      return base(url, init) as Promise<Response>;
    });
  }

  /** The settings row of a metric, by its name. */
  function rowOf(name: string): HTMLElement {
    const row = screen
      .getAllByRole('listitem')
      .find((item) => item.querySelector('span')?.textContent?.startsWith(name));
    if (!row) throw new Error(`No row for ${name}`);
    return row;
  }

  it('offers a lone source no move controls, and two sources theirs', async () => {
    metrics = [OTIF, BPW, CKBIR];
    serveDerivation(() => undefined);
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Edit: OTIF E' }));
    const form = within(rowOf('OTIF E'));
    await user.selectOptions(form.getByLabelText(en.metrics.derivationKindLabel), 'mean');
    await user.click(form.getByRole('button', { name: en.metrics.addSource }));
    expect(form.queryByRole('button', { name: /^Move source \d+ (up|down)$/ })).toBeNull();

    await user.click(form.getByRole('button', { name: en.metrics.addSource }));
    expect(form.getByRole('button', { name: 'Move source 1 down' })).toBeInTheDocument();
    expect(form.getByRole('button', { name: 'Move source 2 up' })).toBeInTheDocument();
  });

  it('a derivation is set on the settings page', async () => {
    // Scenario: A derivation is set on the settings page.
    metrics = [OTIF, BPW, CKBIR];
    serveDerivation((url, init) => {
      if (url.endsWith('/metric-otif') && init.method === 'PATCH') {
        metrics = [
          {
            ...OTIF,
            derivation: {
              kind: 'mean',
              aggregate: null,
              sources: [
                {
                  team: platform,
                  metric: { id: BPW.id, name: BPW.name, project: null, product: null },
                  weight: null,
                },
                {
                  team: platform,
                  metric: { id: CKBIR.id, name: CKBIR.name, project: null, product: null },
                  weight: null,
                },
              ],
            },
          },
          BPW,
          CKBIR,
        ];
        return jsonResponse(metrics[0]);
      }
      return undefined;
    });
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Edit: OTIF E' }));
    const form = within(rowOf('OTIF E'));
    await user.selectOptions(form.getByLabelText(en.metrics.derivationKindLabel), 'mean');
    for (const [position, name] of [
      [1, 'OTIF E: BPW'],
      [2, 'OTIF E: CKBiR'],
    ] as const) {
      await user.click(form.getByRole('button', { name: en.metrics.addSource }));
      // A new source starts on the board's own team, its metrics loaded.
      expect(form.getByLabelText(`Source ${position}: team`)).toHaveValue(TEAM_ID);
      const source = form.getByLabelText(`Source ${position}: metric`);
      await within(source).findByRole('option', { name });
      // The metric being changed is never offered as its own source.
      expect(within(source).queryByRole('option', { name: 'OTIF E' })).not.toBeInTheDocument();
      await user.selectOptions(source, within(source).getByRole('option', { name }));
    }
    await user.click(form.getByRole('button', { name: en.metrics.save }));

    const [url, init] = writes()[0] ?? [];
    expect([url, init?.method]).toEqual([`/api/teams/${TEAM_ID}/metrics/metric-otif`, 'PATCH']);
    expect(lastBody()).toMatchObject({
      derivation: {
        kind: 'mean',
        sources: [
          { team_id: TEAM_ID, metric_id: BPW.id },
          { team_id: TEAM_ID, metric_id: CKBIR.id },
        ],
      },
    });
    await waitFor(() => expect(rowOf('OTIF E')).toHaveTextContent('Mean of 2 metrics'));
    await user.click(within(rowOf('OTIF E')).getByText('Mean of 2 metrics'));
    expect(
      within(within(rowOf('OTIF E')).getByRole('list'))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['OTIF E: BPW', 'OTIF E: CKBiR']);
  });

  it('a source from another team', async () => {
    // Scenario: A source from another team.
    const created: Metric = {
      ...metric({ id: 'metric-ckip', name: 'OTIF E: CKI-P', unit: '%', group: null }),
      derivation: {
        kind: 'mean',
        aggregate: null,
        sources: [
          {
            team: ckip,
            metric: { id: OTIF_ETAP.id, name: 'OTIF-Etap', project: null, product: null },
            weight: null,
          },
        ],
      },
    };
    serveDerivation((_url, init) => {
      if (init.method === 'POST') {
        metrics = [...metrics, created];
        return jsonResponse(created, 201);
      }
      return undefined;
    });
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: en.metrics.create }));
    const dialog = within(screen.getByRole('dialog', { name: en.metrics.create }));
    await user.click(dialog.getByRole('radio', { name: en.createMetric.source_derivation }));
    await user.selectOptions(dialog.getByLabelText(en.metrics.derivationKindLabel), 'mean');
    await user.click(dialog.getByRole('button', { name: en.metrics.addSource }));
    const team = dialog.getByLabelText('Source 1: team');
    // Every team, the board's own first.
    await within(team).findByRole('option', { name: 'CKI-P' });
    expect(optionNames(team)).toEqual([en.metrics.chooseTeam, 'Platform', 'CKI-P']);
    await user.selectOptions(team, CKIP);
    const source = dialog.getByLabelText('Source 1: metric');
    await within(source).findByRole('option', { name: 'OTIF-Etap' });
    expect(within(source).queryByRole('option', { name: 'Revenue' })).not.toBeInTheDocument();
    await user.selectOptions(source, OTIF_ETAP.id);
    await user.click(dialog.getByRole('button', { name: en.createMetric.next }));
    await dialog.findByRole('radio', { name: en.createMetric.noType });
    await user.click(dialog.getByRole('button', { name: en.createMetric.next }));
    await user.type(dialog.getByLabelText(en.metrics.nameLabel), 'OTIF E: CKI-P');
    await user.click(dialog.getByRole('button', { name: en.metrics.add }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // The unit and decimals are the lone source's, pre-filled.
    expect(lastBody()).toEqual({
      name: 'OTIF E: CKI-P',
      unit: 'mln zł',
      decimals: 1,
      direction: 'higher_is_better',
      group_id: null,
      owner_employee_id: null,
      hidden: false,
      derivation: { kind: 'mean', sources: [{ team_id: CKIP, metric_id: OTIF_ETAP.id }] },
    });
    await waitFor(() => expect(rowOf('OTIF E: CKI-P')).toHaveTextContent('Mean of 1 metric'));
    const row = within(rowOf('OTIF E: CKI-P'));
    await user.click(row.getByText('Mean of 1 metric'));
    expect(row.getByRole('list')).toHaveTextContent(/^OTIF-Etap \(CKI-P\)$/);
  });

  it('a viewer who may not configure the board', async () => {
    // Scenario: A viewer who may not configure the board.
    metrics = [
      {
        ...OTIF,
        derivation: {
          kind: 'mean',
          aggregate: null,
          sources: [
            {
              team: platform,
              metric: { id: BPW.id, name: BPW.name, project: null, product: null },
              weight: null,
            },
            {
              team: ckip,
              metric: { id: OTIF_ETAP.id, name: 'OTIF-Etap', project: null, product: null },
              weight: null,
            },
          ],
        },
      },
      BPW,
    ];
    serveDerivation(() => undefined);
    const user = userEvent.setup();
    await renderSettings('en', { email: MEMBER });

    const row = within(rowOf('OTIF E'));
    expect(rowOf('OTIF E')).toHaveTextContent('Mean of 2 metrics');
    await user.click(row.getByText('Mean of 2 metrics'));
    expect(
      within(row.getByRole('list'))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['OTIF E: BPW', 'OTIF-Etap (CKI-P)']);
    expect(screen.queryByRole('button', { name: /^Edit:/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(en.metrics.derivationKindLabel)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: en.metrics.addSource })).not.toBeInTheDocument();
  });

  it('reads a derivation in Polish, a change since the previous meeting by its source', async () => {
    metrics = [
      {
        ...OTIF,
        derivation: {
          kind: 'mean',
          aggregate: null,
          sources: [
            {
              team: platform,
              metric: { id: BPW.id, name: BPW.name, project: null, product: null },
              weight: null,
            },
            {
              team: platform,
              metric: { id: CKBIR.id, name: CKBIR.name, project: null, product: null },
              weight: null,
            },
          ],
        },
      },
      {
        ...metric({ id: 'metric-delta', name: 'Zatrudnienie delta', group: null }),
        derivation: {
          kind: 'delta',
          aggregate: null,
          sources: [
            {
              team: ckip,
              metric: { id: OTIF_ETAP.id, name: 'OTIF-Etap', project: null, product: null },
              weight: null,
            },
          ],
        },
      },
    ];
    serveDerivation(() => undefined);
    await renderSettings('pl', { email: MEMBER });

    expect(rowOf('OTIF E')).toHaveTextContent('Średnia z 2 wskaźników');
    expect(rowOf('Zatrudnienie delta')).toHaveTextContent(
      'Zmiana od poprzedniego spotkania: OTIF-Etap (CKI-P)',
    );
  });

  it('caps a change since the previous meeting at one source, and removes a derivation', async () => {
    metrics = [
      {
        ...OTIF,
        derivation: {
          kind: 'sum',
          aggregate: null,
          sources: [
            {
              team: platform,
              metric: { id: BPW.id, name: BPW.name, project: null, product: null },
              weight: null,
            },
            {
              team: platform,
              metric: { id: CKBIR.id, name: CKBIR.name, project: null, product: null },
              weight: null,
            },
          ],
        },
      },
      BPW,
      CKBIR,
    ];
    serveDerivation(() => undefined);
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Edit: OTIF E' }));
    let form = within(rowOf('OTIF E'));
    // The sources are reordered, and the order is what is sent.
    await user.click(form.getByRole('button', { name: 'Move source 2 up' }));
    expect(form.getByLabelText('Source 1: metric')).toHaveValue(CKBIR.id);
    await user.selectOptions(form.getByLabelText(en.metrics.derivationKindLabel), 'delta');
    expect(form.queryByLabelText('Source 2: metric')).not.toBeInTheDocument();
    expect(form.queryByRole('button', { name: en.metrics.addSource })).not.toBeInTheDocument();
    expect(form.getByText(en.metrics.deltaHint)).toBeInTheDocument();
    await user.click(form.getByRole('button', { name: en.metrics.save }));
    expect(lastBody()).toMatchObject({
      derivation: { kind: 'delta', sources: [{ team_id: TEAM_ID, metric_id: CKBIR.id }] },
    });

    await user.click(screen.getByRole('button', { name: 'Edit: OTIF E' }));
    form = within(rowOf('OTIF E'));
    await user.selectOptions(form.getByLabelText(en.metrics.derivationKindLabel), '');
    await user.click(form.getByRole('button', { name: en.metrics.save }));
    expect(lastBody()).toMatchObject({ derivation: null });
  });

  it('sends nothing for a source without its metric, and shows the API’s error against a source', async () => {
    metrics = [OTIF, BPW];
    serveDerivation(() => errorResponse(422, 'derivation.sources[0]', 'derivation_source.self'));
    const user = userEvent.setup();
    await renderSettings('pl');

    await user.click(screen.getByRole('button', { name: `${pl.metrics.edit}: OTIF E` }));
    const form = within(rowOf('OTIF E'));
    await user.selectOptions(form.getByLabelText(pl.metrics.derivationKindLabel), 'mean');
    await user.click(form.getByRole('button', { name: pl.metrics.addSource }));
    await user.click(form.getByRole('button', { name: pl.metrics.save }));
    expect(writes()).toEqual([]);
    expect(form.getByRole('alert')).toHaveTextContent(pl.metrics.derivationIncomplete);

    const source = form.getByLabelText('Źródło 1: wskaźnik');
    await within(source).findByRole('option', { name: 'OTIF E: BPW' });
    await user.selectOptions(source, BPW.id);
    await user.click(form.getByRole('button', { name: pl.metrics.save }));

    const alert = await form.findByRole('alert');
    expect(alert).toHaveTextContent(pl.errors['derivation_source.self']);
    expect(alert.closest('li')).toBe(source.closest('li'));
  });

  it('says why a source cannot be deleted', async () => {
    metrics = [BPW];
    serveDerivation(() => errorResponse(409, null, 'metric.derivation_source'));
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Delete: OTIF E: BPW' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      en.errors['metric.derivation_source'],
    );
  });

  it('offers a derivation for a metric linked to a type', async () => {
    // Scenario: A derived metric linked to a type (specs/derived-metrics).
    metrics = [LINKED];
    serveDerivation(() => undefined);
    const user = userEvent.setup();
    await renderSettings();

    await user.click(screen.getByRole('button', { name: 'Edit: Availability' }));
    expect(screen.getByLabelText(en.metrics.derivationKindLabel)).toBeInTheDocument();
  });

  /* A weighted mean's weights: the scenarios added by refine-derived-metric-recording. */
  describe('the settings page edits a derivation', () => {
    const bpw = {
      team: platform,
      metric: { id: BPW.id, name: BPW.name, project: null, product: null },
    };
    const ckbir = {
      team: platform,
      metric: { id: CKBIR.id, name: CKBIR.name, project: null, product: null },
    };

    /** "OTIF E" derived from BPW and CKBiR as `kind`, with `weights` when there are any. */
    function otifAs(kind: Derivation['kind'], weights: [string, string] | null = null): Metric {
      return {
        ...OTIF,
        derivation: {
          kind,
          aggregate: null,
          sources: [
            { ...bpw, weight: weights?.[0] ?? null },
            { ...ckbir, weight: weights?.[1] ?? null },
          ],
        },
      };
    }

    /** The listed sources of a metric's derivation, once its reading is expanded. */
    async function listedSources(user: ReturnType<typeof userEvent.setup>, reading: string) {
      await user.click(within(rowOf('OTIF E')).getByText(reading));
      return within(within(rowOf('OTIF E')).getByRole('list'))
        .getAllByRole('listitem')
        .map((item) => item.textContent);
    }

    it('A weighted mean is set on the settings page', async () => {
      // Scenario: A weighted mean is set on the settings page.
      metrics = [OTIF, BPW, CKBIR];
      serveDerivation((url, init) => {
        if (url.endsWith('/metric-otif') && init.method === 'PATCH') {
          metrics = [otifAs('weighted_mean', ['3', '1']), BPW, CKBIR];
          return jsonResponse(metrics[0]);
        }
        return undefined;
      });
      const user = userEvent.setup();
      await renderSettings();

      await user.click(screen.getByRole('button', { name: 'Edit: OTIF E' }));
      const form = within(rowOf('OTIF E'));
      await user.selectOptions(
        form.getByLabelText(en.metrics.derivationKindLabel),
        'weighted_mean',
      );
      for (const [position, name] of [
        [1, 'OTIF E: BPW'],
        [2, 'OTIF E: CKBiR'],
      ] as const) {
        await user.click(form.getByRole('button', { name: en.metrics.addSource }));
        const source = form.getByLabelText(`Source ${position}: metric`);
        await within(source).findByRole('option', { name });
        await user.selectOptions(source, within(source).getByRole('option', { name }));
      }
      const weight = form.getByLabelText('Source 1: weight');
      await user.clear(weight);
      await user.type(weight, '3');
      await user.click(form.getByRole('button', { name: en.metrics.save }));

      expect(lastBody()).toMatchObject({
        derivation: {
          kind: 'weighted_mean',
          sources: [
            { team_id: TEAM_ID, metric_id: BPW.id, weight: '3' },
            { team_id: TEAM_ID, metric_id: CKBIR.id, weight: '1' },
          ],
        },
      });
      await waitFor(() => expect(rowOf('OTIF E')).toHaveTextContent('Weighted mean of 2 metrics'));
      expect(await listedSources(user, 'Weighted mean of 2 metrics')).toEqual([
        'OTIF E: BPW · weight 3',
        'OTIF E: CKBiR · weight 1',
      ]);
    });

    it('A weight starts at one', async () => {
      // Scenario: A weight starts at one.
      metrics = [otifAs('mean'), BPW, CKBIR];
      serveDerivation(() => undefined);
      const user = userEvent.setup();
      await renderSettings();

      await user.click(screen.getByRole('button', { name: 'Edit: OTIF E' }));
      const form = within(rowOf('OTIF E'));
      expect(form.queryByLabelText('Source 1: weight')).not.toBeInTheDocument();
      await user.selectOptions(
        form.getByLabelText(en.metrics.derivationKindLabel),
        'weighted_mean',
      );
      expect(form.getByLabelText('Source 1: weight')).toHaveValue('1');
      expect(form.getByLabelText('Source 2: weight')).toHaveValue('1');

      await user.click(form.getByRole('button', { name: en.metrics.addSource }));
      expect(form.getByLabelText('Source 3: weight')).toHaveValue('1');
    });

    it('Weights are dropped with the kind', async () => {
      // Scenario: Weights are dropped with the kind.
      metrics = [otifAs('weighted_mean', ['0.25', '1']), BPW, CKBIR];
      serveDerivation((url, init) => {
        if (url.endsWith('/metric-otif') && init.method === 'PATCH') {
          metrics = [otifAs('mean'), BPW, CKBIR];
          return jsonResponse(metrics[0]);
        }
        return undefined;
      });
      const user = userEvent.setup();
      await renderSettings('pl');

      await user.click(screen.getByRole('button', { name: `${pl.metrics.edit}: OTIF E` }));
      const form = within(rowOf('OTIF E'));
      // A weight reads back in the active language's format.
      expect(form.getByLabelText('Źródło 1: waga')).toHaveValue('0,25');
      await user.selectOptions(form.getByLabelText(pl.metrics.derivationKindLabel), 'mean');

      expect(form.queryByLabelText('Źródło 1: waga')).not.toBeInTheDocument();
      expect(form.queryByLabelText('Źródło 2: waga')).not.toBeInTheDocument();
      expect(form.getByLabelText('Źródło 1: wskaźnik')).toHaveValue(BPW.id);
      expect(form.getByLabelText('Źródło 2: wskaźnik')).toHaveValue(CKBIR.id);
      await user.click(form.getByRole('button', { name: pl.metrics.save }));

      expect((lastBody() as { derivation: unknown }).derivation).toEqual({
        kind: 'mean',
        sources: [
          { team_id: TEAM_ID, metric_id: BPW.id },
          { team_id: TEAM_ID, metric_id: CKBIR.id },
        ],
      });
      await waitFor(() => expect(rowOf('OTIF E')).toHaveTextContent('Średnia z 2 wskaźników'));
      expect(await listedSources(user, 'Średnia z 2 wskaźników')).toEqual([
        'OTIF E: BPW',
        'OTIF E: CKBiR',
      ]);
    });

    it('A weight that is not a number greater than zero', async () => {
      // Scenario: A weight that is not a number greater than zero.
      metrics = [otifAs('weighted_mean', ['3', '1']), BPW, CKBIR];
      serveDerivation(() =>
        errorResponse(422, 'derivation.sources[0].weight', 'derivation_source.weight_invalid'),
      );
      const user = userEvent.setup();
      await renderSettings('pl');

      await user.click(screen.getByRole('button', { name: `${pl.metrics.edit}: OTIF E` }));
      const form = within(rowOf('OTIF E'));
      const weight = form.getByLabelText('Źródło 1: waga');

      // Text that is no number at all is not sent.
      await user.clear(weight);
      await user.type(weight, 'trzy');
      await user.click(form.getByRole('button', { name: pl.metrics.save }));
      expect(writes()).toEqual([]);
      expect(weight).toHaveAttribute('aria-invalid', 'true');
      expect(form.getByRole('alert')).toHaveTextContent(
        pl.metrics.weightUnreadable.replace('{{example}}', '0,5'),
      );

      await user.clear(weight);
      await user.type(weight, '0');
      await user.click(form.getByRole('button', { name: pl.metrics.save }));

      expect(lastBody()).toMatchObject({
        derivation: { sources: [{ weight: '0' }, { weight: '1' }] },
      });
      const alert = await form.findByRole('alert');
      expect(alert).toHaveTextContent(pl.errors['derivation_source.weight_invalid']);
      expect(alert.closest('li')).toBe(weight.closest('li'));
      expect(weight).toHaveAttribute('aria-invalid', 'true');
      // The metric is unchanged: the row still reads as the weighted mean it was.
      expect(rowOf('OTIF E')).toHaveTextContent('Średnia ważona z 2 wskaźników');
    });
  });

  it("no derivation is offered for a project's metric", async () => {
    // Scenario: No derivation is offered for a project's metric (derived-metrics).
    metrics = [
      metric({
        id: 'metric-budget',
        name: 'Budget consumed',
        hidden: true,
        project: { id: 'prj-1', code: 'PRJ-042', name: 'Billing rewrite', active: true },
      }),
    ];
    serveDerivation(() => undefined);
    const user = userEvent.setup();
    await renderSettings();

    // Labelled with its project among the board's metrics, and marked hidden.
    const row = rowOf('PRJ-042 · Budget consumed');
    expect(row).toHaveTextContent(en.metrics.hiddenMark);
    await user.click(screen.getByRole('button', { name: 'Edit: PRJ-042 · Budget consumed' }));
    expect(within(row).getByLabelText(en.metrics.nameLabel)).toHaveValue('Budget consumed');
    expect(screen.queryByLabelText(en.metrics.derivationKindLabel)).not.toBeInTheDocument();
  });

  it('the settings page offers no bring-back while the project is inactive', async () => {
    // Scenario: The settings page offers no bring-back while the project is inactive.
    metrics = [
      metric({
        id: 'metric-budget',
        name: 'Budget consumed',
        retired: true,
        project: { id: 'prj-1', code: 'PRJ-042', name: 'Billing rewrite', active: false },
      }),
      metric({
        id: 'metric-nps',
        name: 'NPS',
        retired: true,
        position: 1,
        product: { id: 'prd-1', name: 'Customer portal', active: false },
      }),
      metric({ id: 'metric-old', name: 'Old', retired: true, position: 2 }),
    ];
    await renderSettings();

    const project = rowOf('PRJ-042 · Budget consumed');
    expect(project).toHaveTextContent(en.metrics.retired);
    expect(project).toHaveTextContent(en.metrics.retiredWithProject);
    expect(
      within(project).queryByRole('button', { name: 'Bring back: PRJ-042 · Budget consumed' }),
    ).not.toBeInTheDocument();

    const product = rowOf('Customer portal · NPS');
    expect(product).toHaveTextContent(en.metrics.retiredWithProduct);
    expect(
      within(product).queryByRole('button', { name: 'Bring back: Customer portal · NPS' }),
    ).not.toBeInTheDocument();

    expect(within(rowOf('Old')).getByRole('button', { name: 'Bring back: Old' })).toBeEnabled();
  });
});

/**
 * "A metric's controls on the settings page come in a fixed order" in
 * specs/metrics: the row's buttons and the move-to select, in document order.
 */
describe("a metric's controls are in a fixed order", () => {
  function controlsOf(name: string): string[] {
    const row = screen
      .getAllByRole('listitem')
      .find((item) => item.querySelector('[class]')?.textContent?.startsWith(name));
    if (!row) throw new Error(`no row for ${name}`);
    return [...row.querySelectorAll('button, select')].map((control) =>
      control.tagName === 'SELECT'
        ? 'move to'
        : control.textContent || (control.getAttribute('title') ?? ''),
    );
  }

  beforeEach(() => {
    metrics = [
      metric({ id: 'm-revenue', name: 'Revenue', group: null, position: 0 }),
      metric({ id: 'm-bugs', name: 'Open bugs', group: null, position: 1 }),
      { ...LINKED, group: null, position: 2 },
    ];
  });

  it("A board's own metric offers its controls in order", async () => {
    await renderSettings();

    expect(controlsOf('Open bugs')).toEqual([
      en.metrics.edit,
      en.metrics.changeThreshold,
      en.metrics.history,
      en.metrics.retire,
      en.metrics.delete,
      en.metrics.moveUp,
      en.metrics.moveDown,
      'move to',
    ]);
  });

  it('A linked metric offers its controls in order', async () => {
    await renderSettings();

    expect(controlsOf('Availability')).toEqual([
      en.metrics.edit,
      en.metrics.history,
      en.metrics.detach,
      en.metrics.retire,
      en.metrics.delete,
      en.metrics.moveUp,
      'move to',
    ]);
  });

  it('A viewer who may not configure sees the history only', async () => {
    await renderSettings('en', { email: MEMBER });

    for (const name of ['Revenue', 'Open bugs', 'Availability']) {
      expect(controlsOf(name)).toEqual([en.metrics.history]);
    }
  });
});

describe('a RAG metric on the settings page', () => {
  beforeEach(() => {
    metrics = [
      metric({ group: null, position: 0 }),
      { ...ragDefinition({ group: null, position: 1 }), team_id: TEAM_ID, threshold: null },
    ];
  });

  function ragRow() {
    return screen.getAllByRole('listitem')[1]!;
  }

  function controlsOf(row: HTMLElement) {
    return [...row.querySelectorAll('button, select')].map((control) =>
      control.tagName === 'SELECT'
        ? 'move to'
        : control.textContent || control.getAttribute('title'),
    );
  }

  it('The settings page names a RAG metric', async () => {
    await renderSettings();

    const row = ragRow();
    expect(row).toHaveTextContent('Health');
    expect(within(row).getByText(en.rag.kind)).toBeInTheDocument();
    expect(row).not.toHaveTextContent(/unit|decimals|direction|threshold|better/i);
  });

  it('A RAG metric offers neither threshold controls nor detaching', async () => {
    await renderSettings();

    expect(controlsOf(ragRow())).toEqual([
      en.metrics.edit,
      en.metrics.retire,
      en.metrics.delete,
      en.metrics.moveUp,
      'move to',
    ]);
  });

  it('A RAG metric offers no detaching', async () => {
    await renderSettings();

    expect(ragRow()).toHaveTextContent('Metric type: RAG Status');
    expect(
      within(ragRow()).queryByRole('button', { name: 'Detach from type: Health' }),
    ).not.toBeInTheDocument();
  });

  it('offers a viewer who may not configure the board nothing for a RAG metric', async () => {
    await renderSettings('en', { email: MEMBER });

    expect(controlsOf(ragRow())).toEqual([]);
    expect(within(ragRow()).queryByRole('switch')).not.toBeInTheDocument();
  });

  it('edits a RAG metric’s name and owner only, with no derivation offered', async () => {
    const user = userEvent.setup();
    await renderSettings();

    await user.click(within(ragRow()).getByRole('button', { name: 'Edit: Health' }));
    expect(within(ragRow()).queryByLabelText(en.metrics.unitLabel)).not.toBeInTheDocument();
    expect(
      within(ragRow()).queryByLabelText(en.metrics.derivationKindLabel),
    ).not.toBeInTheDocument();
    await user.click(within(ragRow()).getByRole('button', { name: en.metrics.save }));

    expect(lastBody()).toEqual({ name: 'Health', owner_employee_id: null });
  });
});

// Requirement: A metric shows its source (metrics).
describe("a metric's source icon on the settings page", () => {
  const PLATFORM = { id: TEAM_ID, name: 'Platform' };
  const SOURCE_TEAMS = [
    {
      id: TEAM_ID,
      name: 'Platform',
      board: TEAM.board,
      leader: { id: 'emp-anna', email: LEADER, display_name: 'Anna Nowak' },
      member_count: 2,
    },
  ];
  const LEAD_TIME = metric({ id: 'metric-lead', name: 'Lead time', group: null });
  const BPW = metric({ id: 'metric-bpw', name: 'OTIF E: BPW', group: null });
  const CKBIR = metric({ id: 'metric-ckbir', name: 'OTIF E: CKBiR', group: null });

  function source(of: Metric) {
    return {
      team: PLATFORM,
      metric: { id: of.id, name: of.name, project: null, product: null },
      weight: null,
    };
  }

  /** Every team is served as Platform alone; writes answer with `write`. */
  function serveSources(write: (url: string, init: RequestInit) => Response | undefined) {
    serve(write);
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url: string, init: RequestInit = {}) => {
      if ((init.method ?? 'GET') === 'GET' && url.endsWith('/api/teams')) {
        return Promise.resolve(jsonResponse(SOURCE_TEAMS));
      }
      return base(url, init) as Promise<Response>;
    });
  }

  /** The settings frame of a metric, by the name it opens with. */
  function frameOf(name: string): HTMLElement {
    const frame = screen
      .getAllByRole('listitem')
      .find((item) => item.querySelector('span')?.textContent?.startsWith(name));
    if (!frame) throw new Error(`No frame for ${name}`);
    return frame;
  }

  it('a derived metric on the settings page', async () => {
    metrics = [
      {
        ...LEAD_TIME,
        derivation: { kind: 'mean', sources: [source(BPW), source(CKBIR)], aggregate: null },
      },
      BPW,
      CKBIR,
    ];
    serveSources(() => undefined);
    await renderSettings();

    const frame = frameOf('Lead time');
    const icon = within(frame).getByRole('img', { name: en.sourceIcon.derivation });
    expect(icon).toHaveAttribute('title', en.sourceIcon.derivation);
    // Drawn in the corner, last in the frame, so the frame is read first.
    expect(frame.lastElementChild).toBe(icon);
    expect(within(frameOf('OTIF E: BPW')).getByRole('img', { name: en.sourceIcon.custom })).toBe(
      frameOf('OTIF E: BPW').lastElementChild,
    );
  });

  it('the icon follows a derivation set later', async () => {
    metrics = [LEAD_TIME, BPW];
    serveSources((url, init) => {
      if (url.endsWith(`/metrics/${LEAD_TIME.id}`) && init.method === 'PATCH') {
        metrics = [
          { ...LEAD_TIME, derivation: { kind: 'mean', sources: [source(BPW)], aggregate: null } },
          BPW,
        ];
        return jsonResponse(metrics[0]);
      }
      return undefined;
    });
    const user = userEvent.setup();
    await renderSettings();
    expect(
      within(frameOf('Lead time')).getByRole('img', { name: en.sourceIcon.custom }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit: Lead time' }));
    const form = within(frameOf('Lead time'));
    await user.selectOptions(form.getByLabelText(en.metrics.derivationKindLabel), 'mean');
    await user.click(form.getByRole('button', { name: en.metrics.addSource }));
    const picked = form.getByLabelText('Source 1: metric');
    await user.selectOptions(picked, await within(picked).findByRole('option', { name: BPW.name }));
    await user.click(form.getByRole('button', { name: en.metrics.save }));

    expect(lastBody()).toMatchObject({
      derivation: { kind: 'mean', sources: [{ team_id: TEAM_ID, metric_id: BPW.id }] },
    });
    await waitFor(() =>
      expect(
        within(frameOf('Lead time')).getByRole('img', { name: en.sourceIcon.derivation }),
      ).toBeInTheDocument(),
    );
    expect(
      within(frameOf('Lead time')).queryByRole('img', { name: en.sourceIcon.custom }),
    ).not.toBeInTheDocument();
  });
});

/* An aggregate: the scenarios of add-aggregate-metrics in specs/derived-metrics. */
describe('an aggregate on the settings page', () => {
  const PLATFORM = { id: TEAM_ID, name: 'Platform' };
  const TOTAL = metric({ id: 'metric-total', name: 'Total budget', group: null });
  const CATALOGUE: MetricType[] = [
    metricType({ id: 'type-budget', name: 'Budget consumed' }),
    metricType({ id: 'type-old', name: 'Old budget', retired: true }),
    metricType({ id: 'type-rag', name: 'RAG Status', value_domain: 'rag', direction: null }),
  ];
  const BUDGET = { id: 'type-budget', name: 'Budget consumed', value_domain: 'number' } as const;
  const READING = 'Sum · All active projects · Budget consumed';

  function project(code: string) {
    return { id: `prj-${code}`, code, name: `Project ${code}`, active: true };
  }

  function found(code: string) {
    return {
      team: PLATFORM,
      metric: {
        id: `metric-${code}`,
        name: 'Budget consumed',
        project: project(code),
        product: null,
      },
      weight: null,
    };
  }

  function sumOver(
    overrides: Partial<Aggregate> = {},
    sources: Derivation['sources'] = [],
  ): Derivation {
    return {
      kind: 'sum',
      sources,
      aggregate: {
        scope: 'projects',
        metric_type: BUDGET,
        colour: null,
        without_metric: [],
        ...overrides,
      },
    };
  }

  beforeEach(() => {
    types = CATALOGUE;
    metrics = [TOTAL];
  });

  /** The metric's row, its own list item and not one of a list inside it. */
  function row(): HTMLElement {
    return screen.getByText('Total budget').closest('li')!;
  }

  async function openForm(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'Edit: Total budget' }));
    return within(row());
  }

  function radio(form: ReturnType<typeof within>, name: string) {
    return form.getByRole('radio', { name });
  }

  async function chooseKind(
    user: ReturnType<typeof userEvent.setup>,
    form: ReturnType<typeof within>,
    kind: Derivation['kind'],
  ) {
    await user.selectOptions(form.getByLabelText(en.metrics.derivationKindLabel), kind);
  }

  it('A sum over all projects is set', async () => {
    serve((_url, init) => {
      if (init.method !== 'PATCH') return undefined;
      metrics = [{ ...TOTAL, derivation: sumOver({}, [found('PRJ-042')]) }];
      return jsonResponse(metrics[0]);
    });
    const user = userEvent.setup();
    await renderSettings();

    const form = await openForm(user);
    await chooseKind(user, form, 'sum');
    expect(radio(form, en.aggregate.scope_named)).toBeChecked();
    expect(radio(form, en.aggregate.scope_products)).toBeInTheDocument();
    await user.click(radio(form, en.aggregate.scope_projects));
    expect(form.queryByRole('button', { name: en.metrics.addSource })).not.toBeInTheDocument();
    const type = form.getByLabelText(en.metrics.typeLabel);
    await within(type).findByRole('option', { name: 'Budget consumed' });
    // Neither the retired type nor the RAG one.
    expect(optionNames(type)).toEqual([en.aggregate.chooseType, 'Budget consumed']);
    await user.selectOptions(type, 'type-budget');
    await user.click(form.getByRole('button', { name: en.metrics.save }));

    expect((lastBody() as { derivation: unknown }).derivation).toEqual({
      kind: 'sum',
      aggregate: { scope: 'projects', metric_type_id: 'type-budget' },
    });
    await waitFor(() => expect(row()).toHaveTextContent(READING));
  });

  it('A colour kind asks for a RAG type and a colour', async () => {
    const user = userEvent.setup();
    await renderSettings();

    const form = await openForm(user);
    await chooseKind(user, form, 'colour_percentage');

    expect(form.queryByRole('radio', { name: en.aggregate.scope_named })).not.toBeInTheDocument();
    expect(radio(form, en.aggregate.scope_projects)).toBeChecked();
    expect(radio(form, en.aggregate.scope_products)).toBeInTheDocument();
    const type = form.getByLabelText(en.metrics.typeLabel);
    await within(type).findByRole('option', { name: 'RAG Status' });
    expect(optionNames(type)).toEqual([en.aggregate.chooseType, 'RAG Status']);
    await user.selectOptions(type, 'type-rag');
    await user.click(form.getByRole('button', { name: en.metrics.save }));
    const colour = form.getByLabelText(en.aggregate.colourLabel);
    expect(form.getByRole('alert')).toHaveTextContent(en.aggregate.colourRequired);
    expect(colour).toHaveAttribute('aria-invalid', 'true');
    expect(writes()).toEqual([]);

    await user.selectOptions(colour, 'red');
    await user.click(form.getByRole('button', { name: en.metrics.save }));
    expect((lastBody() as { derivation: unknown }).derivation).toEqual({
      kind: 'colour_percentage',
      aggregate: { scope: 'projects', metric_type_id: 'type-rag', colour: 'red' },
    });
  });

  it('A type is missing', async () => {
    const user = userEvent.setup();
    await renderSettings();

    const form = await openForm(user);
    await chooseKind(user, form, 'sum');
    await user.click(radio(form, en.aggregate.scope_projects));
    await user.click(form.getByRole('button', { name: en.metrics.save }));

    expect(form.getByRole('alert')).toHaveTextContent(en.aggregate.typeRequired);
    expect(form.getByLabelText(en.metrics.typeLabel)).toHaveAttribute('aria-invalid', 'true');
    expect(writes()).toEqual([]);
  });

  it('Changing the kind keeps what still fits', async () => {
    metrics = [{ ...TOTAL, derivation: sumOver({ scope: 'products' }) }];
    const user = userEvent.setup();
    await renderSettings();

    const form = await openForm(user);
    const type = () => form.getByLabelText(en.metrics.typeLabel);
    await within(type()).findByRole('option', { name: 'Budget consumed' });
    // From a sum to a mean nothing is lost.
    await chooseKind(user, form, 'mean');
    expect(type()).toHaveValue('type-budget');
    await user.click(radio(form, en.aggregate.scope_projects));
    expect(type()).toHaveValue('type-budget');

    await chooseKind(user, form, 'sum');
    await chooseKind(user, form, 'colour_count');
    expect(radio(form, en.aggregate.scope_projects)).toBeChecked();
    expect(type()).toHaveValue('');
    expect(form.getByLabelText(en.aggregate.colourLabel)).toHaveValue('');

    // Back to a number kind, the scope stays too, not only the one a colour kind starts at.
    await user.click(radio(form, en.aggregate.scope_products));
    await chooseKind(user, form, 'sum');
    expect(radio(form, en.aggregate.scope_products)).toBeChecked();

    // A weighted mean takes no aggregate at all.
    await chooseKind(user, form, 'weighted_mean');
    expect(form.queryByRole('radio')).not.toBeInTheDocument();
    expect(form.queryByLabelText(en.metrics.typeLabel)).not.toBeInTheDocument();
    expect(form.getByRole('button', { name: en.metrics.addSource })).toBeInTheDocument();
  });

  it('keeps a type retired since on offer, and sends an aggregate only when it changed', async () => {
    const old = { id: 'type-old', name: 'Old budget', value_domain: 'number' } as const;
    metrics = [{ ...TOTAL, derivation: sumOver({ metric_type: old }, [found('PRJ-042')]) }];
    const user = userEvent.setup();
    await renderSettings();

    let form = await openForm(user);
    const type = form.getByLabelText(en.metrics.typeLabel);
    await within(type).findByRole('option', { name: 'Old budget (retired)' });
    expect(type).toHaveValue('type-old');
    // It can be returned to after looking at another.
    await user.selectOptions(type, 'type-budget');
    await user.selectOptions(type, 'type-old');
    await user.click(form.getByRole('button', { name: en.metrics.save }));
    expect(lastBody()).not.toHaveProperty('derivation');

    await waitFor(() => expect(screen.queryByLabelText(en.metrics.typeLabel)).toBeNull());
    form = await openForm(user);
    await chooseKind(user, form, 'mean');
    await user.click(form.getByRole('button', { name: en.metrics.save }));
    expect((lastBody() as { derivation: unknown }).derivation).toEqual({
      kind: 'mean',
      aggregate: { scope: 'projects', metric_type_id: 'type-old' },
    });
  });

  it.each([
    ['derivation.kind', 'derivation_aggregate.kind', en.metrics.derivationKindLabel],
    ['derivation.aggregate', 'derivation_aggregate.with_sources', null],
    ['derivation.aggregate.metric_type_id', 'metric_type.retired', en.metrics.typeLabel],
    [
      'derivation.aggregate.colour',
      'derivation_aggregate.colour_required',
      en.aggregate.colourLabel,
    ],
  ] as const)('shows a refusal of %s at its field', async (field, code, label) => {
    metrics = [
      {
        ...TOTAL,
        derivation: {
          ...sumOver({
            metric_type: { id: 'type-rag', name: 'RAG Status', value_domain: 'rag' },
            colour: 'red',
          }),
          kind: 'colour_count',
        },
      },
    ];
    serve(() => errorResponse(422, field, code));
    const user = userEvent.setup();
    await renderSettings();

    const form = await openForm(user);
    await chooseKind(user, form, 'colour_percentage');
    await user.click(form.getByRole('button', { name: en.metrics.save }));

    expect(await form.findByRole('alert')).toHaveTextContent(en.errors[code]);
    const at = label
      ? form.getByLabelText(label)
      : form.getByRole('radiogroup', { name: en.aggregate.scopeLegend });
    expect(at).toHaveAttribute('aria-invalid', 'true');
  });

  it('The sources and the gap are listed', async () => {
    metrics = [
      {
        ...TOTAL,
        derivation: sumOver(
          {
            without_metric: [
              {
                project: project('PRJ-050'),
                product: null,
                team: { id: TEAM_ID, name: 'Platform' },
              },
            ],
          },
          [found('PRJ-042'), found('PRJ-051')],
        ),
      },
    ];
    const user = userEvent.setup();
    await renderSettings('en', { email: MEMBER });

    await user.click(within(row()).getByText(READING));

    const list = within(row()).getByRole('list', { name: en.aggregate.found });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['PRJ-042 · Budget consumed', 'PRJ-051 · Budget consumed']);
    expect(within(row()).getByText('No metric of this type: PRJ-050.')).toBeVisible();
    expect(within(row()).queryByText(en.aggregate.foundNone)).not.toBeInTheDocument();
  });

  it('Nothing is found', async () => {
    metrics = [{ ...TOTAL, derivation: sumOver() }];
    await renderSettings();

    expect(row()).toHaveTextContent(READING);
    expect(within(row()).getByText(en.aggregate.foundNone)).toBeVisible();
  });

  it('reads an aggregate with its colour in Polish', async () => {
    metrics = [
      {
        ...TOTAL,
        derivation: {
          ...sumOver({
            metric_type: { id: 'type-rag', name: 'RAG Status', value_domain: 'rag' },
            colour: 'red',
          }),
          kind: 'colour_count',
        },
      },
    ];
    await renderSettings('pl');

    expect(row()).toHaveTextContent(
      'Liczba statusów w kolorze: Czerwony · Wszystkie aktywne projekty · RAG Status',
    );
  });
});

describe('an inherited metric on the settings page', () => {
  const CKI_P = { id: 'team-ckip', name: 'CKI-P' };
  const OTIF = metric({
    id: 'metric-otif',
    team_id: CKI_P.id,
    team: CKI_P,
    inherited: true,
    name: 'OTIF-Etap',
    unit: '%',
    group: OPERATIONS,
    position: 0,
  });

  beforeEach(() => {
    metrics = [metric(), OTIF];
  });

  function otifRow(): HTMLElement {
    return screen.getByText('OTIF-Etap').closest('li')!;
  }

  it('An inherited metric’s controls', async () => {
    serve((_url, init) => {
      if (init.method !== 'PATCH') return undefined;
      const change = JSON.parse(String(init.body)) as { owner_employee_id?: string };
      const owner = TEAM.members.find((member) => member.employee_id === change.owner_employee_id);
      metrics = [
        metric(),
        {
          ...OTIF,
          owner: owner
            ? { id: owner.employee_id, email: owner.email, display_name: owner.display_name }
            : null,
        },
      ];
      return jsonResponse(metrics[1]);
    });
    const user = userEvent.setup();
    await renderSettings();

    // Listed in the board's order, among the board's own metrics.
    expect(within(screen.getByRole('list', { name: 'Operations' })).getByRole('listitem')).toBe(
      otifRow(),
    );
    const row = within(otifRow());
    expect(otifRow()).toHaveTextContent('Inherited from CKI-P');
    // Moving and hiding it, as any metric of the board.
    expect(row.getByRole('combobox', { name: 'Move to group: OTIF-Etap' })).toBeInTheDocument();
    expect(row.getByTitle(en.metrics.dragHandle)).toBeInTheDocument();
    expect(row.getByRole('switch', { name: 'Hidden on board: OTIF-Etap' })).not.toBeChecked();
    // Its owner is one of this board's team.
    const owner = row.getByLabelText(en.metrics.ownerLabel);
    expect(
      within(owner)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([en.metrics.noOwner, 'Anna Nowak', 'Bartek Wiśniewski', 'Dora']);
    expect(row.getByRole('button', { name: 'Stop inheriting: OTIF-Etap' })).toBeInTheDocument();
    // Nothing of its definition, thresholds or derivation, and no ending but stopping.
    for (const name of [
      /^Edit:/,
      /^Change threshold:/,
      /^Threshold history:/,
      /^Retire:/,
      /^Delete:/,
      /^Detach from type:/,
    ]) {
      expect(row.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    for (const label of [
      en.metrics.nameLabel,
      en.metrics.unitLabel,
      en.metrics.derivationKindLabel,
    ]) {
      expect(row.queryByLabelText(label)).not.toBeInTheDocument();
    }

    await user.selectOptions(owner, 'emp-bartek');
    const [url, init] = writes()[0] ?? [];
    expect([url, init?.method]).toEqual([`/api/teams/${TEAM_ID}/metrics/metric-otif`, 'PATCH']);
    expect(lastBody()).toEqual({ owner_employee_id: 'emp-bartek' });
    await waitFor(() =>
      expect(within(otifRow()).getByLabelText(en.metrics.ownerLabel)).toHaveValue('emp-bartek'),
    );
  });

  it('Stopping inheriting asks first', async () => {
    serve((_url, init) => {
      if (init.method !== 'DELETE') return undefined;
      metrics = [metric()];
      return { ok: true, status: 204, json: async () => undefined } as Response;
    });
    const user = userEvent.setup();
    await renderSettings();

    // Cancelling leaves it listed.
    await user.click(within(otifRow()).getByRole('button', { name: 'Stop inheriting: OTIF-Etap' }));
    let dialog = screen.getByRole('dialog', { name: 'Stop inheriting “OTIF-Etap”?' });
    expect(dialog).toHaveTextContent('It stays on the board of CKI-P');
    await user.click(within(dialog).getByRole('button', { name: en.inherited.cancel }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes()).toEqual([]);
    expect(screen.getByText('OTIF-Etap')).toBeInTheDocument();

    // Confirming removes it.
    await user.click(within(otifRow()).getByRole('button', { name: 'Stop inheriting: OTIF-Etap' }));
    dialog = screen.getByRole('dialog', { name: 'Stop inheriting “OTIF-Etap”?' });
    await user.click(within(dialog).getByRole('button', { name: en.inherited.stopConfirm }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const [url, init] = writes()[0] ?? [];
    expect([url, init?.method]).toEqual([`/api/teams/${TEAM_ID}/metrics/metric-otif`, 'DELETE']);
    await waitFor(() => expect(screen.queryByText('OTIF-Etap')).not.toBeInTheDocument());
    expect(screen.getByText('Revenue')).toBeInTheDocument();
  });

  it('reads in Polish, and a member sees no controls', async () => {
    await renderSettings('pl', { email: MEMBER });

    expect(otifRow()).toHaveTextContent('Dziedziczony z CKI-P');
    expect(within(otifRow()).queryByRole('button')).not.toBeInTheDocument();
    expect(within(otifRow()).queryByRole('switch')).not.toBeInTheDocument();
    expect(within(otifRow()).queryByRole('combobox')).not.toBeInTheDocument();
  });
});
